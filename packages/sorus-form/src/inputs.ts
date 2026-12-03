/**
 * Schemas for what a text box holds when the value is not text: a number and
 * a date. Each takes the string an `<input>` gives and stores a kit code
 * when it cannot decode, so an empty box is `sorus-form/required`, never 0 or
 * an invalid date.
 */

import { Effect, Schema, SchemaGetter, SchemaIssue } from "effect";
import type { IssueCode } from "./issues.ts";

const refuse = (code: IssueCode, input: string): SchemaIssue.Issue =>
  new SchemaIssue.InvalidValue({ issue: code }, input);

/**
 * A number typed into a text box. The input is trimmed; empty stores
 * `sorus-form/required`, and text `Number` does not read as a finite number
 * stores `sorus-form/number`. Effect's `FiniteFromString` alone decodes `""`
 * to 0, and `NumberFromString` decodes `"abc"` to `NaN`. Checks go after it:
 * `Form.NumberInput.check(Schema.isInt())`. Encodes with `String`.
 */
export const NumberInput = Schema.String.pipe(
  Schema.decodeTo(Schema.Number, {
    decode: SchemaGetter.transformEffect((input: string) => {
      const text = input.trim();
      if (text === "") {
        return Effect.fail(refuse("sorus-form/required", input));
      }
      const value = Number(text);
      return Number.isFinite(value)
        ? Effect.succeed(value)
        : Effect.fail(refuse("sorus-form/number", input));
    }),
    encode: SchemaGetter.transform((value: number) => String(value)),
  }),
);

const day = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * A day from `<input type="date">`, `YYYY-MM-DD`, decoded to a `Date` at
 * UTC midnight. Empty stores `sorus-form/required`; any other text, or a day
 * that does not exist (`2026-02-30`), stores `sorus-form/date`. Encodes a
 * `Date` to its UTC day.
 */
export const DateInput = Schema.String.pipe(
  Schema.decodeTo(Schema.Date, {
    decode: SchemaGetter.transformEffect((input: string) => {
      if (input === "") {
        return Effect.fail(refuse("sorus-form/required", input));
      }
      const parts = day.exec(input);
      if (parts === null) {
        return Effect.fail(refuse("sorus-form/date", input));
      }
      const date = new Date(`${input}T00:00:00.000Z`);
      // An impossible day (`2026-13-01`) is an invalid Date, whose
      // `toISOString` throws.
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === input
        ? Effect.succeed(date)
        : Effect.fail(refuse("sorus-form/date", input));
    }),
    encode: SchemaGetter.transform((date: Date) => date.toISOString().slice(0, 10)),
  }),
);
