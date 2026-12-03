/// <reference types="bun" />
// Backs the claims docs/public/forms/forms.md makes about the samples in `forms.ts`.
import { expect, test } from "bun:test";
import { Realm, Source } from "@frondruntime/sorus";
import { Effect } from "effect";
import {
  answerServer,
  checkout,
  editAddress,
  emailProps,
  realm,
  refetched,
  signUp,
  submitSignUp,
} from "./forms.ts";

test("submit shows every issue and answers undefined while the form is invalid", async () => {
  expect(await Effect.runPromise(submitSignUp)).toBeUndefined();
  expect(Source.peek(signUp.fields.email.$error)?.code).toBe("required");
  expect(Source.peek(signUp.fields.password.$error)?.code).toBe("too_short");
});

test("a check reads a dependency, and a cross-field check lands on its key", async () => {
  signUp.change({ email: "ada@example.com", password: "12345678", confirm: "1234" });
  expect(Source.peek(signUp.fields.email.$issue)?.code).toBe("taken");
  expect(Source.peek(signUp.fields.confirm.$issue)?.code).toBe("mismatch");
  signUp.change({ email: "grace@example.com", confirm: "12345678" });
  expect(await Effect.runPromise(submitSignUp)).toBe("grace@example.com");
});

test("reject places the server's issues and resets the passwords", () => {
  answerServer([{ field: "email", code: "blocked" }]);
  expect(Source.peek(signUp.fields.email.$error)?.code).toBe("blocked");
  expect(Source.peek(signUp.fields.password.$value)).toBe("");
  const props = Realm.untracked(realm, emailProps);
  expect(props.id).toBe("sign-up-email");
  expect(props.invalid).toBe(true);
});

test("groups and lists nest; encode and keepDirty edit a saved value", () => {
  expect(Source.peek(checkout.$issues)).toEqual([
    { path: ["shipping", "state"], code: "required", params: { minLength: 1 } },
  ]);
  editAddress({ country: "fr" });
  expect(Source.peek(checkout.fields.shipping.$value)).toEqual({ country: "fr", state: "" });
  expect(Source.peek(checkout.$isValid)).toBe(true);
  checkout.fields.shipping.fields.country.change("us");
  checkout.fields.shipping.fields.state.change("CA");
  refetched({ country: "fr" });
  expect(Source.peek(checkout.fields.shipping.$value)).toEqual({ country: "us", state: "CA" });
  expect(Source.peek(checkout.fields.shipping.$initial)).toEqual({ country: "fr", state: "" });
});
