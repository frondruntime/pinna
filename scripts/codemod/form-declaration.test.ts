import { describe, expect, test } from "bun:test";
import { rewriteDeclarations } from "./form-declaration.ts";

const run = (text: string) => rewriteDeclarations("/virtual/app.ts", text);
const flat = (text: string) => text.replace(/\s+/g, " ");

describe("form-declaration: curried declarations become two arguments", () => {
  test("a class with dependencies and rules", () => {
    const result = run(
      `class A extends Form.Class<Auth>()({ name: "a", fields: { email }, checks: { email: c } }) {}`,
    );
    expect(result.problems).toEqual([]);
    expect(flat(result.text)).toBe(
      `class A extends Form.Class({ name: "a", dependencies: Form.dependencies<Auth>(), fields: { email }, }, { checks: { email: c }, }) {}`,
    );
  });

  test("a class with neither dependencies nor rules", () => {
    expect(flat(run(`const B = Form.Class()({ name: "b", fields })`).text)).toBe(
      `const B = Form.Class({ name: "b", fields, })`,
    );
  });

  test("a group with dependencies, and a group nested in a group", () => {
    const result = run(
      `const G = Form.group<{ c: C }>()({ fields: { inner: Form.group()({ fields: x, show: s }) }, schema: f })`,
    );
    expect(result.problems).toEqual([]);
    expect(flat(result.text)).toBe(
      `const G = Form.group({ dependencies: Form.dependencies<{ c: C }>(), fields: { inner: Form.group({ fields: x, }, { show: s, }) }, }, { schema: f, })`,
    );
  });

  test("keeps a comment before a property", () => {
    const text = run(`Form.group()({\n  // why\n  checks: c,\n  fields: f,\n})`).text;
    expect(flat(text)).toBe(`Form.group({ fields: f, }, { // why checks: c, })`);
  });

  test("reports a spread and leaves the file", () => {
    const source = `Form.Class()({ ...base, name: "x", fields })`;
    const result = run(source);
    expect(result.text).toBe(source);
    expect(result.problems).toHaveLength(1);
  });

  test("reports a spread in a nested declaration and leaves the outer one too", () => {
    const source = `Form.Class()({ name: "x", fields: { child: Form.group()({ ...base }) } })`;
    const result = run(source);
    expect(result.text).toBe(source);
    expect(result.problems).toHaveLength(1);
  });

  test("a second run changes nothing", () => {
    const once = run(`Form.Class<D>()({ name: "a", fields })`).text;
    expect(run(once).text).toBe(once);
  });
});
