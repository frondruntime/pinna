import { describe, expect, test } from "bun:test";
import { sameIssue } from "../src/issues.ts";

describe("sameIssue", () => {
  test("compares params as data, in both directions", () => {
    const record = { code: "c", params: { value: {} } };
    const array = { code: "c", params: { value: [] } };
    expect(sameIssue(record, array)).toBe(false);
    expect(sameIssue(array, record)).toBe(false);
    expect(sameIssue(array, { code: "c", params: { value: [] } })).toBe(true);
    expect(
      sameIssue({ code: "c", params: { at: /a/g } }, { code: "c", params: { at: /a/g } }),
    ).toBe(true);
  });
});
