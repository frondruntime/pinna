/**
 * The kit stores an Effect check's `representation` id as a code and its
 * payload as params, and `CheckParams` types them. Effect is a `^4.1.0` peer
 * and the payload's keys are not its documented contract, so this pins each.
 */
import { describe, expect, test } from "bun:test";
import type { CheckParams } from "@frondruntime/sorus-form";
import { Schema } from "effect";

const representationOf = (check: unknown): { id: string; payload: unknown } => {
  const annotations = (
    check as { annotations?: { representation?: { id: string; payload: unknown } } }
  ).annotations;
  const representation = annotations?.representation;
  if (representation === undefined) {
    throw new Error("the check has no representation");
  }
  return representation;
};

const date = new Date("2026-01-01T00:00:00.000Z");
const iso = "2026-01-01T00:00:00.000Z";

const cases: { readonly [K in keyof CheckParams]: readonly [unknown, CheckParams[K] | null] } = {
  "effect/schema/isMinLength": [Schema.isMinLength(2), { minLength: 2 }],
  "effect/schema/isMaxLength": [Schema.isMaxLength(2), { maxLength: 2 }],
  "effect/schema/isBetweenLength": [Schema.isBetweenLength(1, 2), { minimum: 1, maximum: 2 }],
  "effect/schema/isMinSize": [Schema.isMinSize(2), { minSize: 2 }],
  "effect/schema/isMaxSize": [Schema.isMaxSize(2), { maxSize: 2 }],
  "effect/schema/isBetweenSize": [Schema.isBetweenSize(1, 2), { minimum: 1, maximum: 2 }],
  "effect/schema/isMinCodePoints": [Schema.isMinCodePoints(2), { minCodePoints: 2 }],
  "effect/schema/isMaxCodePoints": [Schema.isMaxCodePoints(2), { maxCodePoints: 2 }],
  "effect/schema/isPattern": [Schema.isPattern(/a/i), { source: "a", flags: "i" }],
  "effect/schema/isStartingWith": [Schema.isStartingWith("a"), { startsWith: "a" }],
  "effect/schema/isEndingWith": [Schema.isEndingWith("a"), { endsWith: "a" }],
  "effect/schema/isIncluding": [Schema.isIncluding("a"), { includes: "a" }],
  "effect/schema/isTrimmed": [Schema.isTrimmed(), null],
  "effect/schema/isLowercased": [Schema.isLowercased(), null],
  "effect/schema/isUppercased": [Schema.isUppercased(), null],
  "effect/schema/isCapitalized": [Schema.isCapitalized(), null],
  "effect/schema/isUncapitalized": [Schema.isUncapitalized(), null],
  "effect/schema/isUUID": [Schema.isUUID(4), { version: 4 }],
  "effect/schema/isULID": [Schema.isULID(), null],
  "effect/schema/isFinite": [Schema.isFinite(), null],
  "effect/schema/isInt": [Schema.isInt(), null],
  "effect/schema/isMultipleOf": [Schema.isMultipleOf(5), { divisor: 5 }],
  "effect/schema/isGreaterThan": [Schema.isGreaterThan(1), { exclusiveMinimum: 1 }],
  "effect/schema/isGreaterThanOrEqualTo": [Schema.isGreaterThanOrEqualTo(1), { minimum: 1 }],
  "effect/schema/isLessThan": [Schema.isLessThan(1), { exclusiveMaximum: 1 }],
  "effect/schema/isLessThanOrEqualTo": [Schema.isLessThanOrEqualTo(1), { maximum: 1 }],
  "effect/schema/isBetween": [
    Schema.isBetween({ minimum: 1, maximum: 2 }),
    { minimum: 1, maximum: 2 },
  ],
  "effect/schema/isGreaterThanDate": [Schema.isGreaterThanDate(date), { exclusiveMinimum: iso }],
  "effect/schema/isGreaterThanOrEqualToDate": [
    Schema.isGreaterThanOrEqualToDate(date),
    { minimum: iso },
  ],
  "effect/schema/isLessThanDate": [Schema.isLessThanDate(date), { exclusiveMaximum: iso }],
  "effect/schema/isLessThanOrEqualToDate": [Schema.isLessThanOrEqualToDate(date), { maximum: iso }],
  "effect/schema/isBetweenDate": [
    Schema.isBetweenDate({ minimum: date, maximum: date }),
    { minimum: iso, maximum: iso },
  ],
  "effect/schema/isUnique": [Schema.isUnique(), null],
};

describe("Effect's check representations", () => {
  for (const [id, [check, payload]] of Object.entries(cases)) {
    test(id, () => {
      expect(representationOf(check)).toEqual({ id, payload });
    });
  }
});
