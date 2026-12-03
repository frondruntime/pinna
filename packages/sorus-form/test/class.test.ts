import { describe, expect, test } from "bun:test";
import { Box, Computed, Realm, Source } from "@frondruntime/sorus";
import { held, record, testRealm } from "@frondruntime/sorus/testing";
import { Effect, Exit, Schema } from "effect";
import { Form, FormInvalidError } from "../src/index.ts";
import { Email, later, Required, sleep } from "./helpers.ts";

const realm = Realm.make();
const peek = Source.peek;

class SignIn extends Form.Class({
  name: "sign-in",
  dependencies: Form.dependencies<{ readonly taken: ReadonlySet<string> }>(),
  fields: {
    email: Form.field(Email),
    password: Form.field(Required),
  },
}) {
  readonly state = Form.state(this, {
    email: {
      initial: "",
      $issues: Computed.make(this.realm, (read) => {
        const email = read(this.fields.email.$output);
        return email !== undefined && this.dependencies.taken.has(email) ? ["taken"] : [];
      }),
    },
    password: { initial: "" },
  });

  /** A class body derives, as any class does. */
  get filled(): boolean {
    return Realm.untracked(this.realm, (read) => !read(this.$isEmpty));
  }
}

describe("Form.Class", () => {
  test("make builds the parts from their declarations, in a realm, with the dependencies", () => {
    const form = SignIn.make(realm, { taken: new Set() });
    expect(form).toBeInstanceOf(SignIn);
    expect(form.realm).toBe(realm);
    expect(form.name).toBe("sign-in");
    expect(peek(form.fields.email.$value)).toBe("");
    expect(form.dependencies.taken.size).toBe(0);
    expect(form.filled).toBe(false);
  });

  test("submit counts, shows every issue, focuses the first, and fails with FormInvalidError", async () => {
    const focused: Array<string> = [];
    const form = SignIn.make(realm, { taken: new Set(["a@b"]) });
    Realm.untracked(realm, (read) => Form.bind(read, form.fields.email)).ref({
      focus: () => focused.push("email"),
    });
    const exit = await Effect.runPromiseExit(form.submit());
    expect(Exit.isFailure(exit)).toBe(true);
    const error = Exit.isFailure(exit) ? exit.cause.reasons[0] : undefined;
    expect(error?._tag === "Fail" && error.error).toBeInstanceOf(FormInvalidError);
    expect(peek(form.$submitCount)).toBe(1);
    expect(peek(form.fields.email.$submitCount)).toBe(1);
    expect(peek(form.fields.email.$isTouched)).toBe(true);
    expect(peek(form.fields.email.$error)?.code).toBe("required");
    expect(peek(form.fields.password.$error)?.code).toBe("required");
    expect(focused).toEqual(["email"]);
    form.fields.email.change("a@b");
    expect(peek(form.fields.email.$error)?.code).toBe("taken");
  });

  test("submit answers the decoded value", async () => {
    const form = SignIn.make(realm, { taken: new Set() });
    form.change({ email: "a@b", password: "secret" });
    expect(await Effect.runPromise(form.submit())).toEqual({ email: "a@b", password: "secret" });
    expect(peek(form.$submitCount)).toBe(1);
  });

  test("an entry's issues read other parts' outputs, before unrelated parts are filled in", () => {
    class Order extends Form.Class({
      name: "order",
      fields: {
        price: Form.field(Schema.NumberFromString),
        stop: Form.field(Schema.NumberFromString),
        note: Form.field(Required),
      },
    }) {
      readonly state = Form.state(this, {
        price: { initial: "" },
        stop: {
          initial: "",
          $issues: Computed.make(this.realm, (read) => {
            const price = read(this.fields.price.$output);
            const stop = read(this.fields.stop.$output);
            return price !== undefined && stop !== undefined && stop >= price
              ? ["stop_above_price"]
              : [];
          }),
        },
        note: { initial: "" },
      });
    }
    const form = Order.make(realm);
    form.change({ price: "100", stop: "120" });
    expect(peek(form.fields.note.$issue)?.code).toBe("required");
    expect(peek(form.fields.stop.$issue)?.code).toBe("stop_above_price");
    form.fields.stop.change("90");
    expect(peek(form.fields.stop.$issue)).toBeUndefined();
  });

  test("$isIncluded, $isDisabled, and normalize read siblings and dependencies", () => {
    const $locked = Box.make(realm, false);
    class Withdrawal extends Form.Class({
      name: "withdrawal",
      dependencies: Form.dependencies<{ readonly $locked: Box<boolean> }>(),
      fields: {
        method: Form.field(Schema.Literals(["address", "email"])),
        address: Form.field(Required, { optional: true }),
        amount: Form.field(Schema.String),
      },
    }) {
      readonly state = Form.state(this, {
        method: { initial: "address" },
        address: {
          initial: "",
          $isIncluded: Computed.make(
            this.realm,
            (read) => read(this.fields.method.$value) === "address",
          ),
        },
        amount: {
          initial: "",
          $isDisabled: this.dependencies.$locked,
          normalize: (_read, input) => input.replace(",", "."),
        },
      });
    }
    const form = Withdrawal.make(realm, { $locked });
    expect(peek(form.fields.address.$issue)?.code).toBe("required");
    form.fields.method.change("email");
    expect(peek(form.fields.address.$issues)).toEqual([]);
    form.fields.amount.change("1,5");
    expect(peek(form.fields.amount.$value)).toBe("1.5");
    Realm.update(realm, (_read, write) => {
      write($locked, true);
      return undefined;
    });
    expect(peek(form.fields.amount.$isDisabled)).toBe(true);
  });

  test("an entry's initial starts a part once, as its baseline; a dependency moving later moves nothing", () => {
    const $last = Box.make(realm, "67000.00");
    class Ticket extends Form.Class({
      name: "ticket",
      dependencies: Form.dependencies<{ readonly $last: Box<string> }>(),
      fields: { price: Form.field(Schema.String) },
    }) {
      readonly state = Form.state(this, {
        price: { initial: Source.peek(this.dependencies.$last) },
      });
    }
    const ticket = Ticket.make(realm, { $last });
    expect(peek(ticket.fields.price.$value)).toBe("67000.00");
    expect(peek(ticket.fields.price.$isDirty)).toBe(false);
    Realm.update(realm, (_read, write) => {
      write($last, "68000.00");
      return undefined;
    });
    expect(peek(ticket.fields.price.$value)).toBe("67000.00");
  });

  test("initial holds inputs: a decoded value's input is the field's encode", () => {
    const Quantity = Form.NumberInput.check(Schema.isGreaterThan(0, { issue: "positive" }));
    class Edit extends Form.Class({
      name: "edit",
      dependencies: Form.dependencies<{ readonly saved: { readonly quantity: number } }>(),
      fields: {
        quantity: Form.field(Quantity),
        note: Form.field(Schema.String),
        address: Form.group({
          fields: { city: Form.field(Schema.String), zip: Form.field(Schema.String) },
        }),
      },
    }) {
      readonly state = Form.state(this, {
        quantity: { initial: this.fields.quantity.encode(this.dependencies.saved.quantity) },
        note: { initial: "none" },
        address: { fields: { city: { initial: "Oslo" }, zip: { initial: "0150" } } },
      });
    }
    const form = Edit.make(realm, { saved: { quantity: 12.5 } });
    expect(peek(form.fields.quantity.$value)).toBe("12.5");
    expect(peek(form.fields.note.$value)).toBe("none");
    expect(peek(form.fields.address.$value)).toEqual({ city: "Oslo", zip: "0150" });
    expect(peek(form.$isDirty)).toBe(false);
    form.change({ quantity: "3" });
    form.reset();
    expect(peek(form.fields.quantity.$value)).toBe("12.5");
  });

  test("reject resets, places issues by path, and focuses the part named", () => {
    const focused: Array<string> = [];
    class Ticket extends Form.Class({
      name: "ticket",
      fields: { amount: Form.field(Schema.String), note: Form.field(Schema.String) },
    }) {
      readonly state = Form.state(this, { amount: { initial: "5" }, note: { initial: "" } });
    }
    const form = Ticket.make(realm);
    Realm.untracked(realm, (read) => Form.bind(read, form.fields.amount)).ref({
      focus: () => focused.push("amount"),
    });
    form.fields.note.change("hello");
    using recording = record(realm, (read) => [read(form.fields.note.$value), read(form.$issues)]);
    form.reject([{ path: ["amount"], code: "too_large", params: {} }], { reset: ["note"] });
    expect(recording.values).toHaveLength(1);
    expect(peek(form.fields.amount.$error)?.code).toBe("too_large");
    expect(peek(form.fields.note.$value)).toBe("");
    expect(focused).toEqual(["amount"]);
    form.fields.amount.change("4");
    expect(peek(form.$isValid)).toBe(true);
  });

  test("a change while submit waits skips the debounce of the newer run too", async () => {
    class Debounced extends Form.Class({
      name: "debounced",
      fields: {
        name: Form.field(
          later(5, "taken", () => false),
          { debounce: "1 hour" },
        ),
      },
    }) {
      readonly state = Form.state(this, { name: { initial: "a" } });
    }
    const form = Debounced.make(realm);
    const done = Effect.runPromiseExit(form.submit());
    await sleep(1);
    form.fields.name.change("b");
    const result = await Promise.race([done, sleep(200).then(() => "hung" as const)]);
    expect(result !== "hung" && Exit.isSuccess(result) ? result.value : result).toEqual({
      name: "b",
    });
  });

  test("reveal on a nested group validates, shows, and focuses that group alone", async () => {
    class Wizard extends Form.Class({
      name: "wizard",
      fields: {
        account: Form.group({ fields: { email: Form.field(Email) } }),
        profile: Form.group({ fields: { name: Form.field(Required) } }),
      },
    }) {
      readonly state = Form.state(this, {
        account: { fields: { email: { initial: "" } } },
        profile: { fields: { name: { initial: "" } } },
      });
    }
    const form = Wizard.make(realm);
    const exit = await Effect.runPromiseExit(form.fields.account.reveal());
    expect(Exit.isFailure(exit)).toBe(true);
    expect(peek(form.fields.account.fields.email.$error)?.code).toBe("required");
    expect(peek(form.fields.profile.fields.name.$error)).toBeUndefined();
    form.fields.account.fields.email.change("a@b");
    expect(await Effect.runPromise(form.fields.account.reveal())).toEqual({ email: "a@b" });
  });

  test("bind's id starts with the form's name and follows the path", () => {
    class Nested extends Form.Class({
      name: "nested",
      fields: { inner: Form.group({ fields: { a: Form.field(Schema.String) } }) },
    }) {
      readonly state = Form.state(this, { inner: { fields: { a: { initial: "" } } } });
    }
    const form = Nested.make(realm);
    const binding = Realm.untracked(realm, (read) => Form.bind(read, form.fields.inner.fields.a));
    expect(binding.id).toBe("nested-inner-a");
    expect(binding.name).toBe("inner.a");
    expect(binding.errorId).toBe("nested-inner-a-error");
    expect(binding.invalid).toBe(false);
  });
});

describe("in the realm", () => {
  test("changes inside one update land together: a watch runs once", () => {
    const form = SignIn.make(realm, { taken: new Set() });
    using recording = record(realm, (read) => read(form.$value));
    Realm.update(realm, () => {
      form.fields.email.change("a@b");
      form.fields.password.change("x");
      return undefined;
    });
    expect(recording.values).toEqual([{ email: "a@b", password: "x" }]);
  });

  test("an autorun follows a field's error", () => {
    const form = SignIn.make(realm, { taken: new Set() });
    const seen: Array<string | undefined> = [];
    using _ = held(
      Realm.autorun(realm, (read) => {
        seen.push(read(form.fields.email.$error)?.code);
        return undefined;
      }),
    );
    form.fields.email.showErrors(true);
    form.fields.email.change("a@b");
    expect(seen).toEqual([undefined, "required", undefined]);
  });

  test("a computed value derives from a form", () => {
    const form = SignIn.make(realm, { taken: new Set() });
    const $ready = Computed.make(realm, (read) => read(form.$isValid) && read(form.$isDirty));
    expect(peek($ready)).toBe(false);
    form.change({ email: "a@b", password: "x" });
    expect(peek($ready)).toBe(true);
  });

  test("two forms in two realms keep their own state", () => {
    const other = Realm.make();
    const left = SignIn.make(realm, { taken: new Set() });
    const right = SignIn.make(other, { taken: new Set() });
    left.fields.email.change("a@b");
    expect(peek(right.fields.email.$value)).toBe("");
    expect(right.realm).toBe(other);
  });

  test("a form leaves nothing running once its observers stop", async () => {
    using local = testRealm();
    class Handle extends Form.Class({
      name: "handle",
      fields: {
        name: Form.field(later(1, "taken", () => true)),
      },
    }) {
      readonly state = Form.state(this, { name: { initial: "a" } });
    }
    const form = Handle.make(local);
    await Effect.runPromise(form.validate());
    const release = Source.observe(form.$decoded);
    release();
    expect(peek(form.fields.name.$issue)?.code).toBe("taken");
  });
});
