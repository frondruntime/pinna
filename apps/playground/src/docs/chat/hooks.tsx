// The chat rendered in React (docs/public/react/hooks.md).
import { useSelect } from "@frondruntime/pinna-react";
import { $composer } from "./state.ts";

// #region useSelect
// Rerenders when this message becomes, or stops being, the one replied to.
function ReplyMark({ id }: { readonly id: string }) {
  const replying = useSelect((read) => read($composer).replyTo === id);
  return replying ? <span>↩</span> : null;
}

// #endregion

export { ReplyMark };
