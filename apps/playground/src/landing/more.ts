/// <reference types="bun" />
// biome-ignore-all format: each card is a third of the page wide, so the samples wrap at about 50 columns
// The site's landing page prints the regions of this file (apps/site/src/pages/index.astro), so
// `bun run typecheck` compiles what the page shows: the "And more" row, one short sample per card,
// each narrow enough for a third of the page. It uses the package without Effect.
import { expect, test } from "bun:test";
import { Box, Collection, Realm, Stage, View } from "@frondruntime/sorus";
import * as Testing from "@frondruntime/sorus/testing";

interface Order {
  readonly id: string;
  readonly cents: number;
}

const realm = Realm.make();
const send = async (_order: Order): Promise<void> => {};

// #region views
const $orders = Collection.make(realm, {
  keyOf: (order: Order) => order.id,
});

// Largest first. A write to one row
// moves that row's key, not all of them.
const $byAmount = View.ordered($orders, {
  compare: () => (left, right) =>
    right.cents - left.cents,
});

// The keys a scrolled list shows.
const $visible = $byAmount.range(0, 20);
// #endregion

// #region stages
// A request's writes wait until it succeeds.
async function place(order: Order) {
  const stage = Stage.make(realm, { name: "place" });
  try {
    Stage.update(stage, (_read, write) =>
      write.upsert($orders, order),
    );
    await send(order);
    Stage.apply(stage); // lands in one update
  } finally {
    Stage.drop(stage); // a failure leaves nothing
  }
}
// #endregion

// #region testing
test("an increment records one change", () => {
  // Its dispose throws if a watch still runs.
  using realm = Testing.testRealm();
  const $count = Box.make(realm, 0);
  using changes = Testing.record(realm, (read) =>
    read($count),
  );

  Realm.update(realm, (read, write) =>
    write($count, read($count) + 1),
  );

  expect(changes.values).toEqual([1]);
});

// #endregion

export { $visible, place };