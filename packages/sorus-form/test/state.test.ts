import { describe, expect, test } from "bun:test";
import { Box, Computed, Realm, Source } from "@frondruntime/sorus";
import { held, record, testRealm } from "@frondruntime/sorus/testing";
import { Effect, Exit, Schema } from "effect";
import { Form } from "../src/index.ts";
import { codes, Required, sleep } from "./helpers.ts";

const realm = Realm.make();
const peek = Source.peek;

/** Bypasses the types, to reach the run-time backstops the types refuse. */
// biome-ignore lint/suspicious/noExplicitAny: the mistakes below do not compile.
const loose = <T>(value: T): any => value;

const Name = Form.field(Schema.String);

describe("Form.state", () => {
  test("states every part once, in one update, and answers its entries", () => {
    const $issues = Computed.make(realm, () => ["taken"] as const);
    class Profile extends Form.Class({
      name: "profile",
      fields: { name: Name, nick: Name },
    }) {
      readonly state = Form.state(this, {
        name: { initial: "Ada" },
        nick: { initial: "", $issues },
      });
    }
    const form = Profile.make(realm);
    expect(form.state.nick.$issues).toBe($issues);
    expect(peek(form.$value)).toEqual({ name: "Ada", nick: "" });
    expect(peek(form.$isDirty)).toBe(false);
    expect(codes(peek(form.$issues))).toEqual(["taken"]);
  });

  test("a part's $value reads undefined before the state runs; a kit member throws", () => {
    const seen: Array<unknown> = [];
    class Early extends Form.Class({ name: "early", fields: { name: Name } }) {
      readonly before = seen.push(peek(this.fields.name.$value));
      readonly issues = (() => {
        try {
          peek(this.fields.name.$issues);
          return "read";
        } catch (error) {
          return (error as { code?: string }).code;
        }
      })();
      readonly state = Form.state(this, { name: { initial: "x" } });
    }
    const form = Early.make(realm);
    expect(seen).toEqual([undefined]);
    expect(form.issues).toBe("sorus-form/state-missing");
    // The throw is not kept: the state ran since, and the member reads it.
    expect(peek(form.fields.name.$issues)).toEqual([]);
    expect(peek(form.fields.name.$value)).toBe("x");
  });

  test("make throws when the class states nothing; new throws at the first read", () => {
    const Bare = loose(Form.Class({ name: "bare", fields: { name: Name } }));
    const NoState = loose(class extends Bare {});
    expect(() => NoState.make(realm)).toThrow(/sorus-form: the form "bare" was made with no state/);
    const form = new NoState(realm);
    expect(() => peek(form.fields.name.$isIncluded)).toThrow(
      /read before its form's state stated it/,
    );
  });

  test("a second Form.state for one form throws", () => {
    class Twice extends Form.Class({ name: "twice", fields: { name: Name } }) {
      readonly state = Form.state(this, { name: { initial: "" } });
      again() {
        return Form.state(this, { name: { initial: "" } });
      }
    }
    const form = Twice.make(realm);
    expect(() => form.again()).toThrow(expect.objectContaining({ code: "sorus-form/state-twice" }));
  });

  test("an entry left out, an undeclared part, and an unknown key each throw at the call", () => {
    const throwsWith = (entries: unknown, code: string) => {
      class Broken extends Form.Class({ name: "broken", fields: { a: Name, b: Name } }) {
        readonly state = Form.state(this, loose(entries));
      }
      expect(() => Broken.make(realm)).toThrow(expect.objectContaining({ code }));
    };
    throwsWith({ a: { initial: "" } }, "sorus-form/state-incomplete");
    throwsWith({ a: { initial: "" }, b: { initial: "" }, c: {} }, "sorus-form/unknown-part");
    throwsWith(
      { a: { initial: "" }, b: { initial: "", $isDisbled: Box.make(realm, true) } },
      "sorus-form/unknown-key",
    );
    throwsWith({ a: { initial: "" }, b: {} }, "sorus-form/state-incomplete");
    throwsWith(
      { a: { initial: "" }, b: { initial: "", $initial: Box.make(realm, "") } },
      "sorus-form/initial-derived",
    );
    throwsWith(
      { a: { initial: "" }, b: { initial: "", $isDisabled: () => true } },
      "sorus-form/not-observable",
    );
    throwsWith(
      { a: { initial: "" }, b: { initial: "", $isIncluded: Box.make(realm, true) } },
      "sorus-form/is-included-not-optional",
    );
    // The old wrapper names two parts the form does not declare.
    throwsWith({ initial: () => ({}), fields: { a: {}, b: {} } }, "sorus-form/unknown-part");
  });

  test("an optional part with no $isIncluded throws; normalize on a group throws", () => {
    class Optional extends Form.Class({
      name: "optional",
      fields: { note: Form.field(Schema.String, { optional: true }) },
    }) {
      readonly state = Form.state(this, loose({ note: { initial: "" } }));
    }
    expect(() => Optional.make(realm)).toThrow(
      expect.objectContaining({ code: "sorus-form/state-incomplete" }),
    );
    class Normalized extends Form.Class({
      name: "normalized",
      fields: { address: Form.group({ fields: { city: Name } }) },
    }) {
      readonly state = Form.state(
        this,
        loose({ address: { fields: { city: { initial: "" } }, normalize: () => "" } }),
      );
    }
    expect(() => Normalized.make(realm)).toThrow(
      expect.objectContaining({ code: "sorus-form/normalize-not-field" }),
    );
  });

  test("an entry's $issues that is not an array throws when the part reads it", () => {
    class Single extends Form.Class({ name: "single", fields: { a: Name } }) {
      readonly state = Form.state(this, {
        a: { initial: "", $issues: loose(Computed.make(realm, () => "one")) },
      });
    }
    const form = Single.make(realm);
    expect(() => peek(form.fields.a.$issues)).toThrow(
      expect.objectContaining({ code: "sorus-form/issues-not-array" }),
    );
  });

  test("a declaration with initial, or a list of a group that states nothing, throws at the call", () => {
    expect(() => Form.field(Schema.String, loose({ initial: "" }))).toThrow(
      expect.objectContaining({ code: "sorus-form/unknown-key" }),
    );
    expect(() => Form.list(loose(Form.group({ fields: { a: Name } })))).toThrow(
      expect.objectContaining({ code: "sorus-form/state-missing" }),
    );
    expect(() => loose(Form.Class)({ name: "x", fields: {} }, { disabled: {} })).toThrow(
      expect.objectContaining({ code: "sorus-form/unknown-key" }),
    );
  });
});

describe("$initial", () => {
  const make = (local: Realm = realm) => {
    const $quote = Box.make(local, "100");
    class Order extends Form.Class({
      name: "order",
      dependencies: Form.dependencies<{ readonly $quote: Box<string> }>(),
      fields: { stop: Form.field(Schema.NumberFromString) },
    }) {
      readonly state = Form.state(this, { stop: { $initial: this.dependencies.$quote } });
    }
    return { form: Order.make(local, { $quote }), $quote };
  };
  const quote = ($quote: Box<string>, value: string, local: Realm = realm) =>
    Realm.update(local, (_read, write) => {
      write($quote, value);
      return undefined;
    });

  test("the baseline follows its computed value until the user changes the field", () => {
    const { form, $quote } = make();
    const stop = form.fields.stop;
    expect(peek(stop.$value)).toBe("100");
    quote($quote, "110");
    expect(peek(stop.$value)).toBe("110");
    expect(peek(stop.$initial)).toBe("110");
    expect(peek(stop.$isDirty)).toBe(false);
    stop.change("95");
    quote($quote, "120");
    expect(peek(stop.$value)).toBe("95");
    expect(peek(stop.$initial)).toBe("120");
    expect(peek(stop.$isDirty)).toBe(true);
  });

  test("reset returns to the computed value; a new baseline throws", () => {
    const { form, $quote } = make();
    form.fields.stop.change("95");
    form.fields.stop.reset();
    quote($quote, "130");
    expect(peek(form.fields.stop.$value)).toBe("130");
    expect(() => form.fields.stop.reset("1")).toThrow(
      expect.objectContaining({ code: "sorus-form/initial-derived" }),
    );
    expect(() => form.reset({ stop: "1" })).toThrow(
      expect.objectContaining({ code: "sorus-form/initial-derived" }),
    );
  });

  test("a default lands in the update that changes what it reads: a watch sees it once", () => {
    const { form, $quote } = make();
    using recording = record(realm, (read) => read(form.fields.stop.$output));
    quote($quote, "140");
    expect(recording.values).toEqual([140]);
  });

  test("an autorun and a derived value follow it, in another realm too", () => {
    const other = Realm.make();
    const { form, $quote } = make(other);
    const seen: Array<string> = [];
    using _ = held(
      Realm.autorun(other, (read) => {
        seen.push(read(form.fields.stop.$value));
        return undefined;
      }),
    );
    const $double = Computed.make(other, (read) => (read(form.fields.stop.$output) ?? 0) * 2);
    quote($quote, "7", other);
    expect(seen).toEqual(["100", "7"]);
    expect(peek($double)).toBe(14);
  });
});

describe("a refetch through encode", () => {
  interface Saved {
    readonly name: string;
    readonly amount: number;
    readonly country: string;
    readonly bank: { readonly account: string; readonly code: string };
  }
  const make = () => {
    const local = Realm.make();
    const $defaultCountry = Box.make(local, "de");
    const $bankCode = Box.make(local, "B1");
    class Beneficiary extends Form.Class({
      name: "beneficiary",
      dependencies: Form.dependencies<{
        readonly $defaultCountry: Box<string>;
        readonly $bankCode: Box<string>;
      }>(),
      fields: {
        name: Form.field(Schema.String),
        amount: Form.field(Form.NumberInput),
        country: Form.field(Schema.String),
        bank: Form.group({
          fields: { account: Form.field(Schema.String), code: Form.field(Schema.String) },
        }),
      },
    }) {
      readonly state = Form.state(this, {
        name: { initial: "A" },
        amount: { initial: "15" },
        country: { $initial: this.dependencies.$defaultCountry },
        bank: {
          fields: { account: { initial: "" }, code: { $initial: this.dependencies.$bankCode } },
        },
      });
    }
    const form = Beneficiary.make(local, { $defaultCountry, $bankCode });
    const set = (box: Box<string>, value: string) =>
      Realm.update(local, (_read, write) => {
        write(box, value);
        return undefined;
      });
    return { form, $defaultCountry, set };
  };
  const saved: Saved = { name: "B", amount: 20, country: "fr", bank: { account: "1", code: "C" } };

  test("reset(encode(saved), { keepDirty }) takes the record; a $initial field follows its value", () => {
    const { form, $defaultCountry, set } = make();
    form.reset(form.encode(saved), { keepDirty: true });
    expect(peek(form.fields.name.$value)).toBe("B");
    expect(peek(form.fields.amount.$value)).toBe("20");
    expect(peek(form.fields.country.$value)).toBe("de");
    expect(peek(form.fields.bank.$value)).toEqual({ account: "1", code: "B1" });
    expect(peek(form.$isDirty)).toBe(false);
    set($defaultCountry, "it");
    expect(peek(form.fields.country.$value)).toBe("it");
  });

  test("encode leaves out every field whose entry holds $initial, in a nested group too", () => {
    const { form } = make();
    const record = form.encode(saved);
    expect(Object.hasOwn(record, "country")).toBe(false);
    expect(Object.hasOwn(record.bank ?? {}, "code")).toBe(false);
    // A nested group's record is typed whole; at run time it leaves the key out too.
    expect(record as unknown).toEqual({ name: "B", amount: "20", bank: { account: "1" } });
  });

  test("keepDirty keeps the user's edit of a $initial field; a plain reset follows again", () => {
    const { form, $defaultCountry, set } = make();
    form.fields.country.change("x");
    form.reset(form.encode(saved), { keepDirty: true });
    expect(peek(form.fields.country.$value)).toBe("x");
    form.reset(form.encode(saved));
    expect(peek(form.fields.country.$value)).toBe("de");
    set($defaultCountry, "it");
    expect(peek(form.fields.country.$value)).toBe("it");
  });

  test("a list encodes through the item it holds; with no item held, it throws", () => {
    const local = Realm.make();
    const $currency = Box.make(local, "EUR");
    const Line = Form.group(
      {
        dependencies: Form.dependencies<{ readonly $currency: Box<string> }>(),
        fields: { sku: Form.field(Schema.String), currency: Form.field(Schema.String) },
      },
      ({ dependencies }) => ({
        sku: { initial: "" },
        currency: { $initial: dependencies.$currency },
      }),
    );
    class Lines extends Form.Class({
      name: "lines",
      dependencies: Form.dependencies<{ readonly $currency: Box<string> }>(),
      fields: { lines: Form.list(Line) },
    }) {
      readonly state = Form.state(this, { lines: { initial: [] } });
    }
    const held = Lines.make(local, { $currency });
    held.fields.lines.add();
    const two = [
      { sku: "b", currency: "USD" },
      { sku: "c", currency: "GBP" },
    ];
    held.reset(held.encode({ lines: two }));
    expect(peek(held.fields.lines.$value)).toEqual([
      { sku: "b", currency: "EUR" },
      { sku: "c", currency: "EUR" },
    ]);
    // Open limit: a list holding no item encodes every key of the record.
    held.fields.lines.change([]);
    held.reset({ lines: [] });
    expect(() => held.reset(held.encode({ lines: two }))).toThrow(
      expect.objectContaining({ code: "sorus-form/initial-derived" }),
    );
  });
});

describe("$output", () => {
  test("reads the decoded value while included and the schemas accept the input", () => {
    class Amounts extends Form.Class({
      name: "amounts",
      fields: {
        enabled: Form.field(Schema.Boolean),
        amount: Form.field(Form.NumberInput, { optional: true }),
        pair: Form.group({ fields: { left: Form.field(Required), right: Name } }),
      },
    }) {
      readonly state = Form.state(this, {
        enabled: { initial: true },
        amount: { initial: "2", $isIncluded: this.fields.enabled.$value },
        pair: { fields: { left: { initial: "" }, right: { initial: "r" } } },
      });
    }
    const form = Amounts.make(realm);
    expect(peek(form.fields.amount.$output)).toBe(2);
    form.fields.amount.change("x");
    expect(peek(form.fields.amount.$output)).toBeUndefined();
    form.fields.amount.change("3");
    form.fields.enabled.change(false);
    expect(peek(form.fields.amount.$output)).toBeUndefined();
    expect(peek(form.fields.pair.$output)).toBeUndefined();
    form.fields.pair.fields.left.change("l");
    expect(peek(form.fields.pair.$output)).toEqual({ left: "l", right: "r" });
    expect(peek(form.$output)).toEqual({ enabled: false, pair: { left: "l", right: "r" } });
  });

  test("an entry's issues are read only while the schemas accept the input", () => {
    let runs = 0;
    class Gate extends Form.Class({ name: "gate", fields: { a: Form.field(Required) } }) {
      readonly state = Form.state(this, {
        a: {
          initial: "",
          $issues: Computed.make(this.realm, (read) => {
            runs += 1;
            return read(this.fields.a.$output) === "bad" ? ["bad"] : [];
          }),
        },
      });
    }
    const form = Gate.make(realm);
    expect(codes(peek(form.fields.a.$issues))).toEqual(["required"]);
    expect(runs).toBe(0);
    form.fields.a.change("bad");
    expect(codes(peek(form.fields.a.$issues))).toEqual(["bad"]);
  });
});

describe("groups", () => {
  const Line = Form.group(
    {
      dependencies: Form.dependencies<{ readonly $stock: Box<number> }>(),
      fields: { sku: Name, quantity: Form.field(Schema.NumberFromString) },
    },
    (group) => ({
      sku: { initial: "" },
      quantity: {
        initial: "1",
        $issues: Computed.make(group.realm, (read) => {
          const quantity = read(group.fields.quantity.$output);
          return quantity !== undefined && quantity > read(group.dependencies.$stock)
            ? [{ code: "out_of_stock", params: { available: read(group.dependencies.$stock) } }]
            : [];
        }),
      },
    }),
  );

  class Invoice extends Form.Class({
    name: "invoice",
    dependencies: Form.dependencies<{ readonly $stock: Box<number> }>(),
    fields: {
      first: Line,
      delivery: Form.group({ fields: { country: Name, postal: Name } }),
      lines: Form.list(Line, { key: (line) => line.sku }),
      tags: Form.list(Name),
    },
  }) {
    readonly state = Form.state(this, {
      first: { initial: { sku: "A" } },
      delivery: {
        fields: {
          country: { initial: "DE" },
          postal: {
            initial: "",
            // A group its holder states reads the holder's other parts.
            $issues: Computed.make(this.realm, (read) =>
              read(this.fields.delivery.fields.country.$value) === "DE" &&
              read(this.fields.delivery.fields.postal.$value).length !== 5
                ? ["postal"]
                : [],
            ),
          },
        },
      },
      lines: { initial: [{ sku: "B", quantity: "2" }] },
      tags: { initial: ["new"] },
    });
  }

  test("a group that states itself starts where its state function starts it; the holder moves any part", () => {
    const form = Invoice.make(realm, { $stock: Box.make(realm, 5) });
    expect(peek(form.fields.first.$value)).toEqual({ sku: "A", quantity: "1" });
    expect(peek(form.fields.first.$isDirty)).toBe(false);
    form.fields.first.fields.quantity.change("9");
    expect(peek(form.fields.first.fields.quantity.$issues)).toEqual([
      { path: [], code: "out_of_stock", params: { available: 5 } },
    ]);
  });

  test("a group its holder states reads the holder's body", () => {
    const form = Invoice.make(realm, { $stock: Box.make(realm, 5) });
    expect(codes(peek(form.fields.delivery.fields.postal.$issues))).toEqual(["postal"]);
    form.fields.delivery.fields.postal.change("10115");
    expect(peek(form.fields.delivery.$isValid)).toBe(true);
  });

  test("each list item runs the item's state function; add starts one there", () => {
    const $stock = Box.make(realm, 5);
    const form = Invoice.make(realm, { $stock });
    const lines = form.fields.lines;
    expect(peek(lines.$value)).toEqual([{ sku: "B", quantity: "2" }]);
    const key = lines.add();
    expect(peek(lines.$value)).toEqual([
      { sku: "B", quantity: "2" },
      { sku: "", quantity: "1" },
    ]);
    const item = peek(lines.$items).find((entry) => entry.key === key);
    item?.part.fields.quantity.change("8");
    expect(codes(peek(lines.$issues))).toEqual(["out_of_stock"]);
    Realm.update(realm, (_read, write) => {
      write($stock, 10);
      return undefined;
    });
    expect(peek(lines.$issues)).toEqual([]);
    form.reset();
    expect(peek(lines.$value)).toEqual([{ sku: "B", quantity: "2" }]);
  });

  test("a list of fields takes each item's input; one with none throws", () => {
    const form = Invoice.make(realm, { $stock: Box.make(realm, 5) });
    form.fields.tags.add("sale");
    expect(peek(form.fields.tags.$value)).toEqual(["new", "sale"]);
    expect(() => loose(form.fields.tags).add()).toThrow(
      expect.objectContaining({ code: "sorus-form/state-incomplete" }),
    );
  });

  test("a group's state function that leaves a part out throws when the group is made", () => {
    const Partial = Form.group(
      { fields: { a: Name, b: Name } },
      loose(() => ({ a: { initial: "" } })),
    );
    class Holder extends Form.Class({ name: "holder", fields: { partial: Partial } }) {
      readonly state = Form.state(this, { partial: {} });
    }
    expect(() => Holder.make(realm)).toThrow(
      expect.objectContaining({ code: "sorus-form/state-incomplete" }),
    );
  });

  test("a group stated by its holder with no fields, or a stated group given fields, throws", () => {
    class NoFields extends Form.Class({
      name: "no-fields",
      fields: { section: Form.group({ fields: { a: Name } }) },
    }) {
      readonly state = Form.state(this, loose({ section: {} }));
    }
    expect(() => NoFields.make(realm)).toThrow(
      expect.objectContaining({ code: "sorus-form/state-incomplete" }),
    );
    class Both extends Form.Class({
      name: "both",
      dependencies: Form.dependencies<{ readonly $stock: Box<number> }>(),
      fields: { line: Line },
    }) {
      readonly state = Form.state(this, loose({ line: { fields: { sku: { initial: "" } } } }));
    }
    expect(() => Both.make(realm, { $stock: Box.make(realm, 1) })).toThrow(
      expect.objectContaining({ code: "sorus-form/unknown-key" }),
    );
  });
});

describe("Form.checkEffect", () => {
  const Accounts = (taken: ReadonlySet<string>, calls: Array<string>) => ({
    emailTaken: (email: string) =>
      Effect.sync(() => {
        calls.push(email);
        return taken.has(email);
      }).pipe(Effect.delay("5 millis")),
  });
  type Accounts = ReturnType<typeof Accounts>;

  class SignUp extends Form.Class({
    name: "sign-up",
    dependencies: Form.dependencies<Accounts>(),
    fields: { email: Form.field(Required) },
  }) {
    readonly state = Form.state(this, {
      email: {
        initial: "",
        $issues: Form.checkEffect(
          this.fields.email,
          (email) =>
            this.dependencies
              .emailTaken(email)
              .pipe(Effect.map((taken) => (taken ? ["taken"] : []))),
          { debounce: "1 millis" },
        ),
      },
    });
  }

  test("runs for the field's output while observed, counts in $isValidating, and lands its issues", async () => {
    using local = testRealm();
    const calls: Array<string> = [];
    const form = SignUp.make(local, Accounts(new Set(["a@b"]), calls));
    form.fields.email.change("a@b");
    const exit = await Effect.runPromiseExit(form.submit());
    expect(Exit.isFailure(exit)).toBe(true);
    expect(calls).toEqual(["a@b"]);
    expect(codes(peek(form.fields.email.$issues))).toEqual(["taken"]);
    form.fields.email.change("c@d");
    const release = Source.observe(form.fields.email.$issues);
    expect(peek(form.fields.email.$isValidating)).toBe(true);
    await sleep(30);
    expect(peek(form.fields.email.$isValidating)).toBe(false);
    expect(peek(form.fields.email.$issues)).toEqual([]);
    release();
  });

  test("does not run while $output reads undefined", async () => {
    const calls: Array<string> = [];
    const form = SignUp.make(realm, Accounts(new Set(), calls));
    await Effect.runPromiseExit(form.submit());
    expect(calls).toEqual([]);
  });

  test("placed under another part, never placed, or made after the state, it throws", () => {
    class Elsewhere extends Form.Class({ name: "elsewhere", fields: { a: Name, b: Name } }) {
      readonly state = Form.state(this, {
        a: { initial: "" },
        b: { initial: "", $issues: Form.checkEffect(this.fields.a, () => Effect.succeed([])) },
      });
    }
    expect(() => Elsewhere.make(realm)).toThrow(
      expect.objectContaining({ code: "sorus-form/check-effect-unplaced" }),
    );
    class Unplaced extends Form.Class({ name: "unplaced", fields: { a: Name } }) {
      readonly $check = Form.checkEffect(this.fields.a, () => Effect.succeed([]));
      readonly state = Form.state(this, { a: { initial: "" } });
    }
    expect(() => Unplaced.make(realm)).toThrow(
      expect.objectContaining({ code: "sorus-form/check-effect-unplaced" }),
    );
    class Late extends Form.Class({ name: "late", fields: { a: Name } }) {
      readonly state = Form.state(this, { a: { initial: "" } });
      late() {
        return Form.checkEffect(this.fields.a, () => Effect.succeed([]));
      }
    }
    expect(() => Late.make(realm).late()).toThrow(
      expect.objectContaining({ code: "sorus-form/check-effect-unplaced" }),
    );
  });
});

describe("in the realm", () => {
  test("Form.state inside a running update joins it", () => {
    class Nested extends Form.Class({ name: "nested", fields: { a: Name } }) {
      readonly state = Form.state(this, { a: { initial: "x" } });
    }
    let made: Nested | undefined;
    Realm.update(realm, () => {
      made = Nested.make(realm);
      return undefined;
    });
    expect(peek((made as Nested).fields.a.$value)).toBe("x");
  });

  test("an entry may hand over a box as its computed value", () => {
    const Flag = Schema.Boolean;
    const $locked = Box.make(realm, false);
    class Locked extends Form.Class({ name: "locked", fields: { a: Form.field(Flag) } }) {
      readonly state = Form.state(this, { a: { initial: false, $isDisabled: $locked } });
    }
    const form = Locked.make(realm);
    Realm.update(realm, (_read, write) => {
      write($locked, true);
      return undefined;
    });
    expect(peek(form.fields.a.$isDisabled)).toBe(true);
  });

  test("a body member named $entry or stated does not shadow what the kit keeps", () => {
    class Shadowing extends Form.Class({ name: "shadowing", fields: { a: Name } }) {
      readonly $entry = Computed.make(this.realm, (read) => read(this.fields.a.$value));
      readonly stated = "mine";
      readonly state = Form.state(this, { a: { initial: "x" } });
    }
    const form = Shadowing.make(realm);
    expect(peek(form.$entry)).toBe("x");
    expect(peek(form.fields.a.$isIncluded)).toBe(true);
    expect(peek(form.$isValid)).toBe(true);
  });
});
