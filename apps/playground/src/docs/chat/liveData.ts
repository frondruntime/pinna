// The chat's socket and its members request (docs/public/guides/live-data.md).
import { Atom, Box, Collection, Computed, Realm, Source } from "@frondruntime/pinna";
import { $messages, type Message } from "./messages.ts";
import { app } from "./realm.ts";
import { $connection } from "./state.ts";

type ChatEvent =
  | { readonly type: "history"; readonly messages: ReadonlyArray<Message> }
  | { readonly type: "message"; readonly message: Message }
  | { readonly type: "deleted"; readonly id: string };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

// A new object with a message's fields alone, or undefined.
const toMessage = (value: unknown): Message | undefined => {
  if (!isRecord(value)) {
    return undefined;
  }
  const { id, roomId, author, text, sentAt } = value;
  return typeof id === "string" &&
    typeof roomId === "string" &&
    typeof author === "string" &&
    typeof text === "string" &&
    typeof sentAt === "number" &&
    Number.isFinite(sentAt)
    ? { id, roomId, author, text, sentAt }
    : undefined;
};

// The event in `data`, or undefined. A history that repeats an id is no
// event: `write.replaceAll` would throw on it.
const parseEvent = (data: unknown): ChatEvent | undefined => {
  let value: unknown;
  try {
    value = JSON.parse(String(data));
  } catch {
    return undefined;
  }
  if (!isRecord(value)) {
    return undefined;
  }
  const { type, messages, message, id } = value;
  if (type === "history" && Array.isArray(messages)) {
    const parsed: Array<Message> = [];
    const seen = new Set<string>();
    for (const item of messages) {
      const next = toMessage(item);
      if (next === undefined || seen.has(next.id)) {
        return undefined;
      }
      seen.add(next.id);
      parsed.push(next);
    }
    return { type, messages: parsed };
  }
  if (type === "message") {
    const next = toMessage(message);
    return next === undefined ? undefined : { type, message: next };
  }
  if (type === "deleted" && typeof id === "string") {
    return { type, id };
  }
  return undefined;
};

// #region feed
const chatUrl = "wss://example.com/chat";

// Stands for the socket: observing a value below that reads it opens it.
const $socket = Atom.make(app);

// The socket's state, read through the atom.
const $status = Computed.make(
  app,
  (read) => {
    read($socket);
    return read($connection);
  },
  { name: "status" },
);

// One room's messages, read through the atom.
const messagesIn = Computed.fn(
  app,
  (read, roomId: string) => {
    read($socket);
    return read($messages.rows).filter((message) => message.roomId === roomId);
  },
  { name: "messagesIn" },
);

const setConnection = (state: "connecting" | "open" | "closed") => {
  Realm.update(app, (_read, write) => write($connection, state));
};

const receive = (data: unknown) => {
  const event = parseEvent(data);
  if (event === undefined) {
    // The host's error sink, which a realm made without onError uses too.
    reportError(new TypeError("chat: dropped an event that is not one"));
    return;
  }
  // One update per event: a reader sees all of it or none of it.
  Realm.update(app, (_read, write) => {
    switch (event.type) {
      case "history":
        // A message equal to the one held keeps its row and notifies nobody.
        return write.replaceAll($messages, event.messages);
      case "message":
        return write.upsert($messages, event.message, { at: "end" });
      case "deleted":
        return write.remove($messages, event.id);
    }
  });
};
// #endregion

// #region connect
// Opens the socket, and reopens it after each drop: 0.5 s after the first,
// doubling up to 30 s, back to 0.5 s once an event arrives. Returns what
// closes it. The state lives in this call, so a socket from an earlier
// observation never schedules a reconnect.
const connect = () => {
  let socket: WebSocket | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  const open = () => {
    setConnection("connecting");
    const next = new WebSocket(chatUrl);
    next.onopen = () => {
      setConnection("open");
    };
    next.onmessage = (event: MessageEvent) => {
      attempt = 0;
      receive(event.data);
    };
    next.onclose = () => {
      setConnection("closed");
      timer = setTimeout(open, Math.min(30_000, 500 * 2 ** attempt));
      attempt++;
    };
    socket = next;
  };
  open();
  return () => {
    clearTimeout(timer);
    if (socket !== undefined) {
      socket.onclose = null;
      socket.close();
    }
    // $canSend reads $connection without observing the feed: it must not
    // stay "open" once the socket is closed.
    setConnection("closed");
  };
};

Source.onObserved($socket, connect);
// #endregion

// #region fetch
type Load =
  | { readonly state: "loading" }
  | { readonly state: "loaded" }
  | { readonly state: "failed"; readonly error: unknown };

const membersUrl = "https://example.com/members";

interface Member {
  readonly id: string;
  readonly name: string;
}

const $members = Box.make<ReadonlyArray<Member>>(app, [], { name: "members" });

const $membersLoad = Box.make<Load>(app, { state: "loading" }, { name: "membersLoad" });

const toMember = (value: unknown): Member => {
  if (isRecord(value)) {
    const { id, name } = value;
    if (typeof id === "string" && typeof name === "string") {
      return { id, name };
    }
  }
  throw new TypeError("members: a row is not a member");
};

let controller: AbortController | undefined;

// Loads a room's members. A newer call aborts this one, and an aborted call
// writes nothing, so the last call wins. The members stay on screen while
// the next ones load.
const refreshMembers = async (roomId: string): Promise<void> => {
  controller?.abort();
  const current = new AbortController();
  controller = current;
  Realm.update(app, (_read, write) => write($membersLoad, { state: "loading" }));
  try {
    const response = await fetch(`${membersUrl}/${encodeURIComponent(roomId)}`, {
      signal: current.signal,
    });
    if (!response.ok) {
      throw new Error(`members: the server answered ${response.status}`);
    }
    const body: unknown = await response.json();
    if (!Array.isArray(body)) {
      throw new TypeError("members: the body is not a list");
    }
    const next = body.map(toMember);
    if (current.signal.aborted) {
      return;
    }
    Realm.update(app, (read, write) => {
      // Unchanged members keep their object; nothing changed keeps the array.
      write(
        $members,
        Collection.reconcile(read($members), next, {
          keyOf: (member) => member.id,
          equals: (previous, latest) => previous.name === latest.name,
        }),
      );
      write($membersLoad, { state: "loaded" });
    });
  } catch (error) {
    // An aborted fetch rejects too; the newer call owns the status.
    if (current.signal.aborted) {
      return;
    }
    Realm.update(app, (_read, write) => write($membersLoad, { state: "failed", error }));
  }
};

// #endregion

export { $members, $membersLoad, $status, messagesIn, parseEvent, refreshMembers };
