// The chat's sample on docs/public/start/why.md. The comment on `$broken` names the error
// `bun run typecheck` reports for it once its `@ts-expect-error` is removed.
import { Computed } from "@frondruntime/pinna";
import { app } from "./realm.ts";
import { $composer } from "./state.ts";

// #region read
// Each read(...) returns the value and subscribes $hasText to that box.
const $hasText = Computed.make(app, (read) => read($composer).text.trim() !== "");

// The same value without read does not compile. A box is not its value:
// error TS2339, property 'text' does not exist on type 'Box<Composer>'.
// @ts-expect-error the page prints this error
const $broken = Computed.make(app, () => $composer.text.trim() !== "");

// #endregion

export { $broken, $hasText };
