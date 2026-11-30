// The chat's components (docs/public/start/index.md, docs/public/react/hooks.md).
import { RealmProvider, useValue } from "@frondruntime/sorus-react";
import { memo, type ReactNode } from "react";
import { app } from "./realm.ts";
import { $canSend } from "./state.ts";

// #region component
// Under memo, it rerenders when $canSend changes, not with the form around it.
const SendButton = memo(function SendButton() {
  const canSend = useValue($canSend);
  return (
    <button type="submit" disabled={!canSend}>
      Send
    </button>
  );
});

function ChatRoot({ children }: { readonly children: ReactNode }) {
  // useValue needs no provider; useRealm and useSelect below it do.
  return <RealmProvider realm={app}>{children}</RealmProvider>;
}

// #endregion

export { ChatRoot, SendButton };
