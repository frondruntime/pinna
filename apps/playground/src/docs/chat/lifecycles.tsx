// A room preview's realm, made and disposed in one React effect; backs the StrictMode rule in docs/public/state/lifecycles.md.
import { Box, Realm, Source } from "@frondruntime/sorus";
import { useValue } from "@frondruntime/sorus-react";
import { useEffect, useState } from "react";

const typingUrl = "wss://example.com/typing";

// A room's preview has a realm of its own: who is typing in that room.
const makePreview = (roomId: string) => {
  const preview = Realm.make({ name: "preview" });
  const $typing = Box.make<ReadonlyArray<string>>(preview, [], { name: "typing" });
  // Opens while something observes $typing. Realm.dispose closes it even then.
  Source.onObserved($typing, () => {
    const socket = new WebSocket(`${typingUrl}/${encodeURIComponent(roomId)}`);
    socket.onmessage = (event: MessageEvent) => {
      const names = String(event.data)
        .split(",")
        .filter((name) => name !== "");
      Realm.update(preview, (_read, write) => write($typing, names));
    };
    return () => socket.close();
  });
  return { preview, $typing };
};

type Preview = ReturnType<typeof makePreview>;

// The realm is made in the effect that disposes it: React may discard a
// render without running any cleanup, so a realm made during render may
// never be disposed.
function RoomPreview({ roomId }: { readonly roomId: string }) {
  const [room, setRoom] = useState<Preview | undefined>(undefined);
  useEffect(() => {
    const next = makePreview(roomId);
    setRoom(next);
    // Runs each begun hook's cleanup once: the socket closes.
    return () => Realm.dispose(next.preview);
  }, [roomId]);
  return room === undefined ? null : <Typing room={room} />;
}

function Typing({ room }: { readonly room: Preview }) {
  const names = useValue(room.$typing);
  return names.length === 0 ? null : <p>{names.join(", ")} typing</p>;
}

export { makePreview, RoomPreview };
