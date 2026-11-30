// The chat the docs pages draw from: every page under docs/public prints regions of the files in
// this folder, so `bun run typecheck` compiles what the pages show. Each piece is declared once,
// in the file of the page that introduces it, and later files import it.
import { Realm } from "@frondruntime/sorus";

// #region app
// The chat's realm, made once in module code.
const app = Realm.make({
  name: "app",
  // An error with no caller, such as a throw in a watch's effect, lands here.
  onError: (error) => console.error("chat:", error),
});

// #endregion

export { app };
