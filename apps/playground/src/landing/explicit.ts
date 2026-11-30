// The site's landing page prints the regions of this file (apps/site/src/pages/index.astro), so
// `bun run typecheck` compiles what the page shows: one region per rule, its correct use first,
// then the mistakes it stops, a comment naming each. A `// ^^^ error TS…` line marks what
// `bun run typecheck` reports for the line above once its `@ts-expect-error` is removed; a
// `// ^^^ Error: sorus: …` line marks what the line above throws when it runs. The page
// underlines each span and labels it under the line.
import { Box, Computed, Realm } from "@frondruntime/sorus";

const realm = Realm.make({ name: "app" });
const notify = (): void => {};
const save = async (): Promise<void> => {};

function reads() {
  // #region read
  const $price = Box.make(realm, 12);
  const $quantity = Box.make(realm, 3);

  // A computed value reads through read, and recomputes when either box changes.
  const $total = Computed.make(realm, (read) => read($price) * read($quantity)); // 36

  // A box used as its value
  // @ts-expect-error the landing page prints this error: a box is not a number
  const $broken = Computed.make(realm, () => $price * $quantity);
  //                                         ^^^^^^ error TS2362: The left-hand side of an arithmetic operation must be of type 'any', 'number', 'bigint' or an enum type.
  // @ts-expect-error the landing page prints this error: a computed value is not its value
  if ($total > 30) {
    //^^^^^^^^^^^ error TS2365: Operator '>' cannot be applied to types 'Computed<number>' and 'number'.
    notify();
  }
  // #endregion
  return $broken;
}

function writes() {
  // #region write
  const $count = Box.make(realm, 0);

  // Only update hands out write.
  Realm.update(realm, (read, write) => write($count, read($count) + 1));

  // An await inside an update
  // @ts-expect-error the landing page prints this error: an update recipe is synchronous
  Realm.update(realm, async (_read, write) => {
    //                ^^^^^^^^^^^^^^^^^^^^^^^^^ error TS2345: Argument of type '(_read: Read, write: Write) => Promise<void>' is not assignable to parameter of type '(read: Read, write: Write) => undefined'.
    //                ^^^^^ Error: sorus: Realm.update recipes are synchronous; await outside, then Realm.update
    await save();
    write($count, 2);
  });

  // An update that throws is undone: $count stays 1
  Realm.update(realm, (_read, write) => {
    write($count, 5);
    throw new Error("stop");
  });
  // #endregion
}

// biome-ignore format: the mark under update sits left of where the formatter would indent a comment
function places() {
  // #region realm
  // Each test or request creates its own realm, and a box answers only to the one that made it.
  const app = Realm.make({ name: "app" });
  const quotes = Realm.make({ name: "quotes" });
  const $count = Box.make(app, 0);
  const $price = Box.make(quotes, 0);

  // An observable of another realm
  Realm.update(app, (_read, write) => write($price, 1));
  //                                        ^^^^^^ Error: sorus: write($observable) is handed an observable of another realm (realm "quotes", not "app"). A realm's read and write take only what that realm made

  // An update inside a computed value
  const $double = Computed.make(app, (read) => {
    Realm.update(app, (_read, write) => write($count, 1));
  //^^^^^^ Error: sorus: Realm.update cannot run in a computed value; write from an event, a watch's effect, or an autorun
    return read($count) * 2;
  });
  // #endregion
  return $double;
}

export { places, reads, writes };
