import { describe, expect, test } from "bun:test";
import * as Sorus from "../../src/index.ts";
import { type BoxCell, type Check, makeBox, openParts } from "../../src/internal/index.ts";
import { held, record, testRealm } from "../../src/testing/index.ts";

/** Accepts numbers only, as sorus-effect's `Box.schema` over `Schema.Number` does. */
const numbersOnly: Check = (value) =>
  typeof value === "number"
    ? undefined
    : { message: `Expected number, got ${typeof value}`, cause: undefined };

const message = (run: () => unknown): string | undefined => {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  return undefined;
};
const forbidden = [
  "update",
  "untracked",
  "kept read",
  "kept read.row",
  "kept write",
  "kept modify",
  "kept upsert",
  "kept remove",
  "kept replaceAll",
  "kept changed",
  "watch",
  "autorun",
  "observe",
  "onObserved",
  "onRowChange",
  "openStage",
  "stageUpdate",
  "stageRead",
  "realmRead",
  "applyStage",
  "dropStage",
  "box",
  "computed",
  "computedFunction",
  "atom",
  "collection",
  "Model with box",
  "Model plain",
  "stageStatus",
  "inspectStage",
] as const;

describe("documented stage boundaries", () => {
  test("child recipes and row listeners run at staging and at each apply", () => {
    using realm = testRealm();
    const rows = Sorus.Collection.make(realm, { keyOf: (value: number) => value });
    let recipes = 0;
    let listeners = 0;
    using _listener = held(
      Sorus.Collection.onRowChange(rows, () => {
        listeners++;
      }),
    );
    const parent = Sorus.Stage.make(realm);
    const child = Sorus.Stage.make(parent);
    Sorus.Stage.update(child, (_read, write) => {
      recipes++;
      write.upsert(rows, 1);
    });
    expect([recipes, listeners]).toEqual([1, 1]);
    Sorus.Stage.apply(child);
    expect([recipes, listeners]).toEqual([2, 2]);
    Sorus.Stage.apply(parent);
    expect([recipes, listeners]).toEqual([3, 3]);
  });

  test("the recipe guard covers computed evaluation but only its own realm", () => {
    using realm = testRealm();
    using other = testRealm();
    const value = Sorus.Box.make(realm, 1);
    const count = Sorus.Box.make(other, 0);
    const untracked = Sorus.Computed.make(realm, () =>
      Sorus.Realm.untracked(realm, (read) => read(value)),
    );
    const makesComputed = Sorus.Computed.make(realm, (read) =>
      read(Sorus.Computed.make(realm, (innerRead) => innerRead(value))),
    );
    expect(Sorus.Realm.untracked(realm, (read) => [read(untracked), read(makesComputed)])).toEqual([
      1, 1,
    ]);
    const stage = Sorus.Stage.make(realm);
    expect(() => Sorus.Stage.read(stage, (read) => read(untracked))).toThrow("stage recipe");
    expect(() => Sorus.Stage.read(stage, (read) => read(makesComputed))).toThrow("stage recipe");
    Sorus.Stage.update(stage, () => {
      Sorus.Realm.update(other, (read, write) => write(count, read(count) + 1));
    });
    Sorus.Stage.apply(stage);
    expect(Sorus.Realm.untracked(other, (read) => read(count))).toBe(2);
  });

  test("realmRead does not record reads for conflicts", () => {
    using realm = testRealm();
    const value = Sorus.Box.make(realm, 0);
    const stage = Sorus.Stage.make(realm, { conflicts: "fail" });
    expect(Sorus.Stage.realmRead(stage, (read) => read(value))).toBe(0);
    expect(Sorus.Stage.inspect(stage).read).toEqual([]);
    Sorus.Realm.update(realm, (_read, write) => write(value, 1));
    Sorus.Stage.apply(stage);
    expect(Sorus.Stage.status(stage)).toBe("applied");
  });
});

describe("root replay guards", () => {
  for (const depth of [0, 1, 2]) {
    for (const name of forbidden) {
      test(`${name} on a replay-only branch through ${depth} computed values`, () => {
        const realm = Sorus.Realm.make();
        const target = Sorus.Box.make(realm, 0);
        const branch = Sorus.Box.make(realm, false);
        const own = Sorus.Box.make(realm, 0);
        const draft = Sorus.Box.make(realm, { value: 0 });
        const atom = Sorus.Atom.make(realm);
        const rows = Sorus.Collection.make(realm, { keyOf: (value: number) => value });
        Sorus.Realm.update(realm, (_read, write) => write.upsert(rows, 1));
        let keptRead!: Sorus.Read;
        let keptWrite!: Sorus.Write;
        Sorus.Realm.update(realm, (read, write) => {
          keptRead = read;
          keptWrite = write;
        });
        let callbacks = 0;
        const called = (): undefined => {
          callbacks++;
        };
        class Item extends Sorus.Model.Class {
          readonly value = called();
          readonly $value = Sorus.Box.make(this.realm, 0);
        }
        class Plain extends Sorus.Model.Class {
          readonly value = called();
        }
        const other = Sorus.Stage.make(realm);
        const stops: Array<() => void> = [];
        const calls: Record<(typeof forbidden)[number], () => unknown> = {
          update: () => Sorus.Realm.update(realm, called),
          untracked: () => Sorus.Realm.untracked(realm, called),
          "kept read": () => keptRead(target),
          "kept read.row": () => keptRead.row(rows, 1),
          "kept write": () => keptWrite(target, 4),
          "kept modify": () => keptWrite.modify(draft, called),
          "kept upsert": () => keptWrite.upsert(rows, 2),
          "kept remove": () => keptWrite.remove(rows, 1),
          "kept replaceAll": () => keptWrite.replaceAll(rows, [2]),
          "kept changed": () => keptWrite.changed(atom),
          watch: () =>
            stops.push(
              Sorus.Realm.watch(
                realm,
                (read) => {
                  called();
                  return read(target);
                },
                called,
              ),
            ),
          autorun: () =>
            stops.push(
              Sorus.Realm.autorun(realm, (read) => {
                read(target);
                called();
              }),
            ),
          observe: () => stops.push(Sorus.Source.observe(target)),
          onObserved: () => stops.push(Sorus.Source.onObserved(target, called)),
          onRowChange: () => stops.push(Sorus.Collection.onRowChange(rows, called)),
          openStage: () => Sorus.Stage.drop(Sorus.Stage.make(other)),
          stageUpdate: () => Sorus.Stage.update(other, called),
          stageRead: () => Sorus.Stage.read(other, called),
          realmRead: () => Sorus.Stage.realmRead(other, called),
          applyStage: () => Sorus.Stage.apply(other),
          dropStage: () => Sorus.Stage.drop(other),
          box: () => Sorus.Box.make(realm, 0),
          computed: () => Sorus.Computed.make(realm, called),
          computedFunction: () => Sorus.Computed.fn(realm, called),
          atom: () => Sorus.Atom.make(realm),
          collection: () => Sorus.Collection.make(realm, { keyOf: (value: number) => value }),
          "Model with box": () => new Item(realm),
          "Model plain": () => new Plain(realm),
          stageStatus: () => Sorus.Stage.status(other),
          inspectStage: () => Sorus.Stage.inspect(other),
        };
        let invoke = (_read: Sorus.Read): undefined => {
          calls[name]();
        };
        for (let level = 0; level < depth; level++) {
          const previous = invoke;
          const derived = Sorus.Computed.make(realm, (read) => {
            previous(read);
            return 0;
          });
          invoke = (read) => {
            read(derived);
          };
        }
        const staged = Sorus.Stage.make(realm);
        const expected = message(() => Sorus.Stage.update(staged, invoke));
        Sorus.Stage.drop(staged);
        const stage = Sorus.Stage.make(realm);
        Sorus.Stage.update(stage, (read, write) => {
          write(target, 1);
          if (read(branch)) invoke(read);
        });
        let actual: string | undefined;
        Sorus.Realm.update(realm, (_read, write) => {
          write(branch, true);
          write(own, 7);
          actual = message(() => Sorus.Stage.apply(stage));
        });
        const observers = Sorus.Source.inspect(target).observers;
        const callbacksAfterApply = callbacks;
        const targetAfterApply = Sorus.Realm.untracked(realm, (read) => read(target));
        Sorus.Realm.update(realm, (_read, write) => write(target, 2));
        const callbacksAfterUpdate = callbacks;
        for (const stop of stops) stop();
        Sorus.Stage.drop(other);
        expect(expected).toContain("stage recipe");
        expect(actual).toBe(expected);
        expect(Sorus.Stage.status(stage)).toBe("dropped");
        expect(targetAfterApply).toBe(0);
        expect(callbacksAfterApply).toBe(0);
        expect(callbacksAfterUpdate).toBe(0);
        expect(observers).toBe(0);
        expect(Sorus.Realm.untracked(realm, (read) => read(own))).toBe(7);
        expect(openParts(realm)).toEqual([]);
      });
    }
  }
});

interface Fixture {
  readonly first: Sorus.Box<number>;
  readonly second: Sorus.Box<number>;
  readonly object: Sorus.Box<{ count: number }>;
  readonly rows: Sorus.Collection<number, { id: number; value: number }>;
  readonly total: Sorus.Box<number>;
  readonly atom: Sorus.Atom;
  readonly derived: Sorus.Computed<number>;
}
const cases: ReadonlyArray<
  readonly [string, (state: Fixture) => ReadonlyArray<Sorus.UpdateRecipe>]
> = [
  [
    "boxes and computed reads",
    (state) => [
      (_read, write) => write(state.first, 3),
      (read, write) => write(state.second, read(state.derived)),
    ],
  ],
  [
    "schema boxes",
    (state) => [
      (_read, write) => write(state.second, 4),
      (read, write) => write(state.first, read(state.second) + 1),
    ],
  ],
  [
    "modify",
    (state) => [
      (_read, write) =>
        write.modify(state.object, (draft) => {
          draft.count++;
        }),
      (_read, write) =>
        write.modify(state.object, (draft) => {
          draft.count *= 3;
        }),
    ],
  ],
  [
    "collection upsert and remove with listeners",
    (state) => [
      (_read, write) => write.upsert(state.rows, { id: 1, value: 4 }),
      (_read, write) => write.remove(state.rows, 2),
      (_read, write) => write.upsert(state.rows, { id: 3, value: 9 }, { at: "end" }),
    ],
  ],
  [
    "collection replaceAll and order with listeners",
    (state) => [
      (_read, write) =>
        write.replaceAll(state.rows, [
          { id: 3, value: 3 },
          { id: 1, value: 7 },
        ]),
      (read, write) => write.replaceAll(state.rows, [...read(state.rows.rows)].reverse()),
    ],
  ],
  [
    "atoms",
    (state) => [
      (_read, write) => write.changed(state.atom),
      (_read, write) => write.changed(state.atom),
    ],
  ],
];

describe("root replay differential", () => {
  test("landing equality runs after the last recipe's handles close", () => {
    using realm = testRealm();
    const target = Sorus.Box.make(realm, 0);
    let keptRead: Sorus.Read | undefined;
    let keptWrite: Sorus.Write | undefined;
    let running = false;
    const errors: Array<string | undefined> = [];
    const value = Sorus.Box.make(realm, 0, {
      equals: (left, right) => {
        if (!running && keptRead !== undefined && keptWrite !== undefined) {
          const read = keptRead;
          const write = keptWrite;
          errors.push(
            message(() => read(target)),
            message(() => write(target, 1)),
          );
        }
        return left === right;
      },
    });
    const stage = Sorus.Stage.make(realm);
    Sorus.Stage.update(stage, (read, write) => {
      keptRead = read;
      keptWrite = write;
      running = true;
      try {
        write(value, 1);
      } finally {
        running = false;
      }
    });
    Sorus.Stage.apply(stage);
    expect(errors).toEqual(
      ["read", "write"].map(
        (handle) =>
          `sorus: ${handle} of a stage runs after its recipe returned; read and write inside the recipe`,
      ),
    );
    expect(Sorus.Realm.untracked(realm, (read) => read(target))).toBe(0);
  });

  for (const existingCell of [false, true]) {
    test(`row equality uses no old cell after ${existingCell ? "removal" : "an unread row"}`, () => {
      const run = (staged: boolean) => {
        using realm = testRealm();
        const original = { id: 1, count: 0 };
        const rows = Sorus.Collection.make(realm, {
          keyOf: (row: typeof original) => row.id,
          equals: (left, right) => left.count === right.count,
        });
        Sorus.Realm.update(realm, (_read, write) => write.upsert(rows, original));
        if (existingCell) Sorus.Realm.untracked(realm, (read) => read(rows.row(1)));
        const decision = Sorus.Box.make(realm, true);
        const recipe: Sorus.UpdateRecipe = (read, write) => {
          if (existingCell) write.remove(rows, 1);
          write.upsert(rows, { id: 1, count: 1 });
          write.upsert(rows, { id: 1, count: 0 });
          write(decision, read.row(rows, 1) === original);
        };
        if (staged) {
          const stage = Sorus.Stage.make(realm);
          Sorus.Stage.update(stage, recipe);
          Sorus.Stage.apply(stage);
        } else Sorus.Realm.update(realm, recipe);
        return Sorus.Realm.untracked(realm, (read) => read(decision));
      };
      expect(run(false)).toBe(false);
      expect(run(true)).toBe(false);
    });
  }

  test("write-back equality precedes current equality and skips an already restored version", () => {
    const run = (staged: boolean) => {
      using realm = testRealm();
      const original = { count: 0 };
      const comparisons: Array<readonly [number, number]> = [];
      const value = Sorus.Box.make(realm, original, {
        equals: (left, right) => {
          comparisons.push([left.count, right.count]);
          return left.count === right.count || right.count === 2;
        },
      });
      const decisions: boolean[] = [];
      const recipe: Sorus.UpdateRecipe = (read, write) => {
        write(value, { count: 1 });
        write(value, { count: 2 });
        decisions.push(read(value) === original);
        write(value, { count: 3 });
      };
      if (staged) {
        const stage = Sorus.Stage.make(realm);
        Sorus.Stage.update(stage, recipe);
        comparisons.length = 0;
        decisions.length = 0;
        Sorus.Stage.apply(stage);
      } else Sorus.Realm.update(realm, recipe);
      expect(decisions).toEqual([true]);
      expect(comparisons.slice(0, 3)).toEqual([
        [0, 1],
        [0, 2],
        [0, 3],
      ]);
    };
    run(false);
    run(true);
  });

  for (const child of [false, true]) {
    for (const handle of ["read", "write"] as const) {
      test(`expired ${handle} stays expired during ${child ? "child and root" : "root"} replay`, () => {
        using realm = testRealm();
        const target = Sorus.Box.make(realm, 0);
        const root = Sorus.Stage.make(realm);
        const stage = child ? Sorus.Stage.make(root) : root;
        let keptRead!: Sorus.Read;
        let keptWrite!: Sorus.Write;
        const errors: Array<string | undefined> = [];
        Sorus.Stage.update(stage, (read, write) => {
          keptRead = read;
          keptWrite = write;
        });
        Sorus.Stage.update(stage, (_read, write) => {
          errors.push(
            message(() => {
              if (handle === "write") keptWrite(target, 1);
              else write(target, keptRead(target) + 1);
            }),
          );
        });
        if (child) Sorus.Stage.apply(stage);
        Sorus.Stage.apply(root);
        expect(errors).toEqual(
          Array(child ? 3 : 2).fill(
            `sorus: ${handle} of a stage runs after its recipe returned; read and write inside the recipe`,
          ),
        );
        expect(Sorus.Realm.untracked(realm, (read) => read(target))).toBe(0);
      });
    }
  }

  for (const enclosingWrite of [false, true]) {
    test(`write-back identity agrees with update (${enclosingWrite ? "enclosing write" : "replay writes first"})`, () => {
      const run = (staged: boolean) => {
        using realm = testRealm();
        const original = { count: 0 };
        const value = Sorus.Box.make(realm, original, {
          equals: (left, right) => left.count === right.count,
        });
        const decision = Sorus.Box.make(realm, false);
        const isOriginal = Sorus.Computed.make(realm, (read) => read(value) === original);
        const version = (value as BoxCell<typeof original>).source.version;
        const recipe: Sorus.UpdateRecipe = (read, write) => {
          if (!enclosingWrite) write(value, { count: 1 });
          write(value, { count: 0 });
          write(decision, read(isOriginal));
        };
        const stage = Sorus.Stage.make(realm);
        if (staged) Sorus.Stage.update(stage, recipe);
        Sorus.Realm.update(realm, (_read, write) => {
          if (enclosingWrite) write(value, { count: 1 });
          if (staged) Sorus.Stage.apply(stage);
          else Sorus.Realm.update(realm, recipe);
        });
        Sorus.Stage.drop(stage);
        expect((value as BoxCell<typeof original>).source.version).toBe(version);
        return Sorus.Realm.untracked(realm, (read) => [read(value) === original, read(decision)]);
      };
      expect(run(false)).toEqual([true, true]);
      expect(run(true)).toEqual([true, true]);
    });
  }

  for (const verb of ["upsert", "replaceAll"] as const) {
    for (const enclosingWrite of [false, true]) {
      test(`${verb} restores a row cell's identity before replay reads (${enclosingWrite ? "enclosing write" : "replay writes first"})`, () => {
        const run = (staged: boolean) => {
          using realm = testRealm();
          const original = { id: 1, count: 0 };
          const rows = Sorus.Collection.make(realm, {
            keyOf: (row: typeof original) => row.id,
            equals: (left, right) => left.count === right.count,
          });
          Sorus.Realm.update(realm, (_read, write) => write.upsert(rows, original));
          Sorus.Realm.untracked(realm, (read) => read(rows.row(1)));
          const decision = Sorus.Box.make(realm, false);
          const writeRow = (write: Sorus.Write, count: number) => {
            if (verb === "upsert") write.upsert(rows, { id: 1, count });
            else write.replaceAll(rows, [{ id: 1, count }]);
          };
          const recipe: Sorus.UpdateRecipe = (read, write) => {
            if (!enclosingWrite) writeRow(write, 1);
            writeRow(write, 0);
            write(decision, read.row(rows, 1) === original);
          };
          const stage = Sorus.Stage.make(realm);
          if (staged) Sorus.Stage.update(stage, recipe);
          Sorus.Realm.update(realm, (_read, write) => {
            if (enclosingWrite) writeRow(write, 1);
            if (staged) Sorus.Stage.apply(stage);
            else Sorus.Realm.update(realm, recipe);
          });
          Sorus.Stage.drop(stage);
          return Sorus.Realm.untracked(realm, (read) => [
            read.row(rows, 1) === original,
            read(decision),
          ]);
        };
        expect(run(false)).toEqual([true, true]);
        expect(run(true)).toEqual([true, true]);
      });
    }
  }

  for (const [name, recipesFor] of cases) {
    test(`${name}: ordinary updates and stage apply agree`, () => {
      const run = (staged: boolean) => {
        using realm = testRealm();
        const first = Sorus.Box.make(realm, 1);
        const second = makeBox<number>(realm, numbersOnly, Object.is, 2, undefined);
        const object = Sorus.Box.make(realm, { count: 1 });
        const rows = Sorus.Collection.make(realm, {
          keyOf: (row: { id: number; value: number }) => row.id,
        });
        const total = Sorus.Box.make(realm, 0);
        const atom = Sorus.Atom.make(realm);
        const derived = Sorus.Computed.make(realm, (read) => read(first) * 2);
        Sorus.Realm.update(realm, (_read, write) =>
          write.replaceAll(rows, [
            { id: 1, value: 1 },
            { id: 2, value: 2 },
          ]),
        );
        const log: unknown[] = [];
        using _listener = held(
          Sorus.Collection.onRowChange(rows, (change, read, write) => {
            log.push([change, read(rows.keys), read(rows.rows)]);
            write(total, read(total) - (change.before?.value ?? 0) + (change.after?.value ?? 0));
          }),
        );
        const row = rows.row(1);
        const removed = rows.row(2);
        const added = rows.row(3);
        const snapshot = (read: Sorus.Read) => [
          read(first),
          read(second),
          read(object),
          read(rows.keys),
          read(rows.rows),
          read(row),
          read(removed),
          read(added),
          read(total),
          read(derived),
        ];
        using values = record(realm, snapshot);
        let atomRuns = 0;
        using _observer = held(
          Sorus.Realm.autorun(realm, (read) => {
            read(atom);
            atomRuns++;
          }),
        );
        const conflict = Sorus.Stage.make(realm, { conflicts: "fail" });
        Sorus.Stage.read(conflict, snapshot);
        const recipes = recipesFor({ first, second, object, rows, total, atom, derived });
        log.length = 0;
        if (staged) {
          const stage = Sorus.Stage.make(realm);
          for (const recipe of recipes) Sorus.Stage.update(stage, recipe);
          const stagedLog = [...log];
          log.length = 0;
          Sorus.Stage.apply(stage);
          expect(log).toEqual(stagedLog);
        } else {
          // One settling boundary, with one ordinary update per recipe, as applyStage promises.
          Sorus.Realm.update(realm, () => {
            for (const recipe of recipes) Sorus.Realm.update(realm, recipe);
          });
        }
        const outcome = message(() => Sorus.Stage.apply(conflict));
        return {
          state: Sorus.Realm.untracked(realm, snapshot),
          watchers: values.values,
          atomRuns,
          log,
          conflicted: outcome !== undefined,
          status: Sorus.Stage.status(conflict),
        };
      };
      expect(run(true)).toEqual(run(false));
    });
  }

  test("rebase lands both boxes once, using the current realm value", () => {
    using realm = testRealm();
    const first = Sorus.Box.make(realm, 1);
    const second = Sorus.Box.make(realm, 0);
    const stage = Sorus.Stage.make(realm);
    Sorus.Stage.update(stage, (read, write) => write(first, read(first) + 2));
    Sorus.Stage.update(stage, (read, write) => write(second, read(first) * 2));
    Sorus.Realm.update(realm, (_read, write) => write(first, 5));
    using values = record(realm, (read) => [read(first), read(second)]);
    Sorus.Stage.apply(stage);
    expect(values.values).toEqual([[7, 14]]);
  });

  for (const kind of ["box", "row"] as const) {
    test(`${kind} written back lands no version change or watcher run`, () => {
      using realm = testRealm();
      const value = Sorus.Box.make(realm, 0);
      const rows = Sorus.Collection.make(realm, { keyOf: (row: number) => row });
      const conflict = Sorus.Stage.make(realm, { conflicts: "fail" });
      Sorus.Stage.read(conflict, (read) => [read(value), read(rows.rows)]);
      using values = record(realm, (read) => [read(value), read(rows.rows)]);
      const version = (value as BoxCell<number>).source.version;
      const stage = Sorus.Stage.make(realm);
      Sorus.Stage.update(stage, (_read, write) => {
        if (kind === "box") {
          write(value, 1);
          write(value, 0);
        } else {
          write.upsert(rows, 1);
          write.remove(rows, 1);
        }
      });
      Sorus.Stage.apply(stage);
      expect(message(() => Sorus.Stage.apply(conflict))).toBeUndefined();
      expect((value as BoxCell<number>).source.version).toBe(version);
      expect(values.values).toEqual([]);
    });
  }

  test("ordinary update restores a box version but advances collection change tracking after add/remove", () => {
    using realm = testRealm();
    const value = Sorus.Box.make(realm, 0);
    const rows = Sorus.Collection.make(realm, { keyOf: (row: number) => row });
    const boxStage = Sorus.Stage.make(realm, { conflicts: "fail" });
    const rowStage = Sorus.Stage.make(realm, { conflicts: "fail" });
    Sorus.Stage.read(boxStage, (read) => read(value));
    Sorus.Stage.read(rowStage, (read) => read(rows.rows));
    using values = record(realm, (read) => read(rows.rows));
    Sorus.Realm.update(realm, (_read, write) => {
      write(value, 1);
      write(value, 0);
      write.upsert(rows, 1);
      write.remove(rows, 1);
    });
    expect(message(() => Sorus.Stage.apply(boxStage))).toBeUndefined();
    expect(() => Sorus.Stage.apply(rowStage)).toThrow(Sorus.StageConflictError);
    expect(values.values).toEqual([]);
  });

  test("settling watch and autorun errors go to onError and leave the stage applied", () => {
    const errors: unknown[] = [];
    const realm = Sorus.Realm.make({
      onError: (error) => {
        errors.push(error);
      },
    });
    const value = Sorus.Box.make(realm, 0);
    const failure = new Error("settle failed");
    const stopWatch = Sorus.Realm.watch(
      realm,
      (read) => read(value),
      () => {
        throw failure;
      },
    );
    const stopAutorun = Sorus.Realm.autorun(realm, (read) => {
      if (read(value) > 0) throw failure;
    });
    const stage = Sorus.Stage.make(realm);
    Sorus.Stage.update(stage, (_read, write) => write(value, 1));
    Sorus.Stage.apply(stage);
    expect(errors).toEqual([failure, failure]);
    expect(Sorus.Stage.status(stage)).toBe("applied");
    stopWatch();
    stopAutorun();
  });
});

describe("callbacks during root replay", () => {
  for (const site of ["box equality", "row equality", "row key", "listener"] as const) {
    test(`${site} holds the replay guard`, () => {
      const realm = Sorus.Realm.make();
      let replay = false;
      let callbacks = 0;
      const guarded = () => {
        if (replay)
          Sorus.Realm.update(realm, () => {
            callbacks++;
          });
      };
      const value = Sorus.Box.make(realm, 0, {
        equals: (left, right) => {
          if (site === "box equality") guarded();
          return left === right;
        },
      });
      const rows = Sorus.Collection.make(realm, {
        keyOf: (row: { id: number; value: number }) => {
          if (site === "row key") guarded();
          return row.id;
        },
        equals: (left, right) => {
          if (site === "row equality") guarded();
          return left.value === right.value;
        },
      });
      Sorus.Realm.update(realm, (_read, write) => write.upsert(rows, { id: 1, value: 0 }));
      const stop = Sorus.Collection.onRowChange(rows, () => {
        if (site === "listener") guarded();
      });
      const stage = Sorus.Stage.make(realm);
      Sorus.Stage.update(stage, (_read, write) => {
        write(value, 1);
        write.upsert(rows, { id: 1, value: 1 });
      });
      replay = true;
      const error = message(() => Sorus.Stage.apply(stage));
      stop();
      expect(error).toContain("stage recipe writes the realm");
      expect(callbacks).toBe(0);
      expect(Sorus.Stage.status(stage)).toBe("dropped");
      expect(Sorus.Realm.untracked(realm, (read) => [read(value), read(rows.rows)])).toEqual([
        0,
        [{ id: 1, value: 0 }],
      ]);
    });
  }
});

describe("landing invariants", () => {
  test("a rolled-back landing drops the stage and refuses a later apply", () => {
    using realm = testRealm();
    const value = Sorus.Box.make(realm, 0);
    const stage = Sorus.Stage.make(realm, { name: "landing" });
    Sorus.Stage.update(stage, (_read, write) => write(value, 1));
    expect(() =>
      Sorus.Realm.update(realm, () => {
        Sorus.Stage.apply(stage);
        expect(Sorus.Stage.status(stage)).toBe("applied");
        throw new Error("host rollback");
      }),
    ).toThrow("host rollback");
    expect(Sorus.Realm.untracked(realm, (read) => read(value))).toBe(0);
    expect(Sorus.Stage.status(stage)).toBe("dropped");
    expect(Sorus.Stage.inspect(stage).recipes).toBe(0);
    expect(() => Sorus.Stage.apply(stage)).toThrow(Sorus.StageClosedError);
    expect(message(() => Sorus.Stage.apply(stage))).toContain("after it was dropped");
    Sorus.Stage.drop(stage);
  });

  test("an empty journal stays applied when its enclosing update rolls back", () => {
    using realm = testRealm();
    const stage = Sorus.Stage.make(realm);
    expect(() =>
      Sorus.Realm.update(realm, () => {
        Sorus.Stage.apply(stage);
        throw new Error("host rollback");
      }),
    ).toThrow("host rollback");
    expect(Sorus.Stage.status(stage)).toBe("applied");
  });

  test("row readers track only their own changes, including removal and later reinsertion", () => {
    using realm = testRealm();
    const rows = Sorus.Collection.make(realm, {
      keyOf: (row: { id: number; value: number }) => row.id,
    });
    Sorus.Realm.update(realm, (_read, write) =>
      write.replaceAll(rows, [
        { id: 1, value: 1 },
        { id: 2, value: 2 },
      ]),
    );
    const first = rows.row(1);
    const second = rows.row(2);
    const added = rows.row(3);
    using firstValues = record(realm, (read) => read(first));
    using secondValues = record(realm, (read) => read(second));
    using addedValues = record(realm, (read) => read(added));
    using keys = record(realm, (read) => read(rows.keys));
    const stage = Sorus.Stage.make(realm);
    Sorus.Stage.update(stage, (_read, write) => write.upsert(rows, { id: 1, value: 10 }));
    Sorus.Stage.apply(stage);
    expect(firstValues.values).toEqual([{ id: 1, value: 10 }]);
    expect(secondValues.values).toEqual([]);
    expect(addedValues.values).toEqual([]);
    expect(keys.values).toEqual([]);
    const replacement = Sorus.Stage.make(realm);
    Sorus.Stage.update(replacement, (read, write) => {
      const kept = read.row(rows, 2);
      if (kept === undefined) throw new Error("the second row is missing");
      write.replaceAll(rows, [kept, { id: 3, value: 3 }]);
    });
    Sorus.Stage.apply(replacement);
    expect(firstValues.values).toEqual([{ id: 1, value: 10 }, undefined]);
    expect(secondValues.values).toEqual([]);
    expect(addedValues.values).toEqual([{ id: 3, value: 3 }]);
    Sorus.Realm.update(realm, (_read, write) => write.upsert(rows, { id: 1, value: 100 }));
    expect(firstValues.values).toEqual([{ id: 1, value: 10 }, undefined, { id: 1, value: 100 }]);
  });

  for (const verb of ["upsert", "remove", "replaceAll"] as const) {
    test(`${verb} landing rolls back with an enclosing update, including cells made after landing`, () => {
      using realm = testRealm();
      const rows = Sorus.Collection.make(realm, {
        keyOf: (row: { id: number; value: number }) => row.id,
      });
      const value = Sorus.Box.make(realm, 0);
      Sorus.Realm.update(realm, (_read, write) =>
        write.replaceAll(rows, [
          { id: 1, value: 1 },
          { id: 2, value: 2 },
        ]),
      );
      const first = rows.row(1);
      using values = record(realm, (read) =>
        JSON.stringify([read(value), read(rows.rows), read(first)]),
      );
      let added: Sorus.Computed<{ id: number; value: number } | undefined> | undefined;
      const stage = Sorus.Stage.make(realm);
      Sorus.Stage.update(stage, (_read, write) => {
        write(value, 1);
        if (verb === "upsert") {
          write.upsert(rows, { id: 1, value: 10 });
          write.upsert(rows, { id: 3, value: 3 });
        }
        if (verb === "remove") write.remove(rows, 1);
        if (verb === "replaceAll")
          write.replaceAll(rows, [
            { id: 2, value: 20 },
            { id: 3, value: 3 },
          ]);
      });
      expect(() =>
        Sorus.Realm.update(realm, (read) => {
          Sorus.Stage.apply(stage);
          added = rows.row(3);
          read(added);
          read(rows.rows);
          throw new Error("outer refused");
        }),
      ).toThrow("outer refused");
      const inserted = added;
      if (inserted === undefined) throw new Error("the added row was not read");
      expect(
        Sorus.Realm.untracked(realm, (read) => [
          read(value),
          read(rows.keys),
          read(rows.rows),
          read(first),
          read(inserted),
        ]),
      ).toEqual([
        0,
        [1, 2],
        [
          { id: 1, value: 1 },
          { id: 2, value: 2 },
        ],
        { id: 1, value: 1 },
        undefined,
      ]);
      expect(values.values).toEqual([]);
      Sorus.Realm.update(realm, (_read, write) => write.upsert(rows, { id: 3, value: 30 }));
      expect(Sorus.Realm.untracked(realm, (read) => read(inserted))).toEqual({ id: 3, value: 30 });
    });
  }

  test("landing restores an enclosing update's original box version", () => {
    using realm = testRealm();
    const value = Sorus.Box.make(
      realm,
      { count: 0 },
      { equals: (left, right) => left.count === right.count },
    );
    const original = Sorus.Realm.untracked(realm, (read) => read(value));
    const version = (value as BoxCell<{ count: number }>).source.version;
    const conflict = Sorus.Stage.make(realm, { conflicts: "fail" });
    Sorus.Stage.read(conflict, (read) => read(value));
    using values = record(realm, (read) => read(value));
    const stage = Sorus.Stage.make(realm);
    Sorus.Stage.update(stage, (_read, write) => write(value, { count: 0 }));
    Sorus.Realm.update(realm, (_read, write) => {
      write(value, { count: 1 });
      Sorus.Stage.apply(stage);
    });
    expect((value as BoxCell<{ count: number }>).source.version).toBe(version);
    expect(Sorus.Realm.untracked(realm, (read) => read(value))).toBe(original);
    expect(values.values).toEqual([]);
    Sorus.Stage.apply(conflict);
  });

  test("a caught listener failure discards its atom mark before landing", () => {
    using realm = testRealm();
    const atom = Sorus.Atom.make(realm);
    const rows = Sorus.Collection.make(realm, { keyOf: (value: number) => value });
    let runs = 0;
    using _observer = held(
      Sorus.Realm.autorun(realm, (read) => {
        read(atom);
        runs++;
      }),
    );
    using _listener = held(
      Sorus.Collection.onRowChange(rows, (_change, _read, write) => {
        write.changed(atom);
        throw new Error("refused");
      }),
    );
    const stage = Sorus.Stage.make(realm);
    Sorus.Stage.update(stage, (_read, write) => {
      expect(() => write.upsert(rows, 1)).toThrow("refused");
    });
    Sorus.Stage.apply(stage);
    expect(runs).toBe(1);
    expect(Sorus.Realm.untracked(realm, (read) => read(rows.rows))).toEqual([]);
  });

  test("precondition failures leave a stage open; closed inspection remains callable", () => {
    using realm = testRealm();
    const stage = Sorus.Stage.make(realm);
    const child = Sorus.Stage.make(stage);
    expect(() => Sorus.Stage.apply(stage)).toThrow("while a child stage of it is open");
    expect(Sorus.Stage.status(stage)).toBe("open");
    Sorus.Stage.drop(child);
    const computed = Sorus.Computed.make(realm, () => Sorus.Stage.apply(stage));
    expect(() => Sorus.Realm.untracked(realm, (read) => read(computed))).toThrow(
      "cannot run in a computed value",
    );
    expect(Sorus.Stage.status(stage)).toBe("open");
    const other = Sorus.Stage.make(realm);
    expect(() =>
      Sorus.Stage.update(other, () => {
        Sorus.Stage.apply(stage);
      }),
    ).toThrow("inside a stage recipe");
    expect(Sorus.Stage.status(stage)).toBe("open");
    Sorus.Stage.drop(other);
    Sorus.Stage.apply(stage);
    expect(Sorus.Stage.inspect(stage).status).toBe("applied");
    expect(Sorus.Stage.status(stage)).toBe("applied");
    Sorus.Stage.drop(stage);
    expect(() => Sorus.Stage.read(stage, () => undefined)).toThrow(Sorus.StageClosedError);
  });
});
