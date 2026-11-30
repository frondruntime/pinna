// The chat's views in a scope (docs/public/state/views.md, "With Effect").
import { View } from "@frondruntime/sorus-effect";
import { Effect } from "effect";
import { $messages } from "./messages.ts";

// The room's timeline for the scope's length: closing the scope disposes it.
const timelineIn = (roomId: string) =>
  Effect.gen(function* () {
    const $timeline = yield* View.orderedScoped($messages, {
      compare: () => (left, right) => left.sentAt - right.sentAt,
      filter: () => (message) => message.roomId === roomId,
      name: `timeline.${roomId}`,
    });
    return $timeline;
  });

export { timelineIn };
