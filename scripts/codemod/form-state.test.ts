import { describe, expect, test } from "bun:test";
import { rewriteState } from "./form-state.ts";

const run = (text: string) => rewriteState("/virtual/app.ts", text);
const flat = (text: string) => text.replace(/\s+/g, " ");

describe("form-state: starting inputs move into the body's state", () => {
  test("a field's initial moves into its entry", () => {
    const result = run(
      `class A extends Form.Class({ name: "a", fields: { email: Form.field(Email, { initial: "" }) } }) {}`,
    );
    expect(result.problems).toEqual([]);
    expect(flat(result.text)).toBe(
      `class A extends Form.Class({ name: "a", fields: { email: Form.field(Email), }, }) { readonly state = Form.state(this, { email: { initial: "" }, }); }`,
    );
  });

  test("a group written inline is stated by its holder, under fields", () => {
    const result = run(
      `class B extends Form.Class({ name: "b", fields: { address: Form.group({ fields: { city: Form.field(S, { initial: "x" }) } }) } }) {}`,
    );
    expect(result.problems).toEqual([]);
    expect(flat(result.text)).toContain(
      `address: Form.group({ fields: { city: Form.field(S), }, }),`,
    );
    expect(flat(result.text)).toContain(
      `readonly state = Form.state(this, { address: { fields: { city: { initial: "x" }, } }, });`,
    );
  });

  test("a group constant states itself, and a list keeps its initial in the entry", () => {
    const result = run(
      `const Line = Form.group({ fields: { sku: Form.field(S, { initial: "" }) } });\nclass C extends Form.Class({ name: "c", fields: { lines: Form.list(Line, { initial: [] }), first: Line } }) {}`,
    );
    expect(result.problems).toEqual([]);
    expect(flat(result.text)).toContain(
      `const Line = Form.group({ fields: { sku: Form.field(S), }, }, () => ({ sku: { initial: "" }, }));`,
    );
    expect(flat(result.text)).toContain(
      `readonly state = Form.state(this, { lines: { initial: [] }, first: {}, });`,
    );
  });

  test("a list of fields loses its item's initial; show moves into the declaration", () => {
    const result = run(
      `class D extends Form.Class({ name: "d", fields: { tags: Form.list(Form.field(S, { initial: "" }), { initial: ["a"] }) } }, { show: s }) {}`,
    );
    expect(result.problems).toEqual([]);
    expect(flat(result.text)).toBe(
      `class D extends Form.Class({ name: "d", fields: { tags: Form.list(Form.field(S)), }, show: s, }) { readonly state = Form.state(this, { tags: { initial: ["a"] }, }); }`,
    );
  });

  test("a field constant keeps its constant; its initial goes into each entry that names it", () => {
    const result = run(
      `const email = Form.field(Email, { initial: "" });\nclass E extends Form.Class({ name: "e", fields: { email, other: email } }) {}`,
    );
    expect(result.problems).toEqual([]);
    expect(flat(result.text)).toContain(`const email = Form.field(Email);`);
    expect(flat(result.text)).toContain(
      `readonly state = Form.state(this, { email: { initial: "" }, other: { initial: "" }, });`,
    );
  });

  test("reports a rule and leaves the form", () => {
    const source = `class F extends Form.Class({ name: "f", fields: { a: Form.field(S, { initial: "" }) } }, { included: { a: r } }) {}`;
    const result = run(source);
    expect(result.text).toBe(source);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain(`"included"`);
  });

  test("a second run changes nothing", () => {
    const once = run(
      `const Line = Form.group({ fields: { sku: Form.field(S, { initial: "" }) } });\nclass C extends Form.Class({ name: "c", fields: { lines: Form.list(Line, { initial: [] }) } }) {}`,
    ).text;
    expect(run(once).text).toBe(once);
  });
});
