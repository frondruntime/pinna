/** `Form.bind`: the props an input needs, read from one field. */

import type { Read } from "@frondruntime/sorus";
import type { Issue } from "./issues.ts";
import type { FieldPart } from "./parts.ts";
import type { Field, Focusable } from "./parts-types.ts";

/** The props an input needs. Its reads are tracked through `read`, so it follows the field. */
export interface Binding<Value> {
  /** The field's path, joined with dots. */
  readonly name: string;
  /** The form's name and the field's path, joined with dashes: for the input and its label's `htmlFor`. */
  readonly id: string;
  /** The id the error's element takes, for the input's `aria-describedby`. */
  readonly errorId: string;
  /** Whether an error is shown, for `aria-invalid`. False while the issue is hidden. */
  readonly invalid: boolean;
  readonly value: Value;
  readonly disabled: boolean;
  /** The issue shown, as a code and its params; the renderer turns it into text. */
  readonly error: Issue | undefined;
  readonly onChange: (value: Value) => void;
  readonly onFocus: () => void;
  readonly onBlur: () => void;
  readonly ref: (target: Focusable | null) => void;
}

/**
 * Reads a field into the props an input needs. Call it where `read` tracks,
 * such as `useSelect`, so the component renders when one of them changes.
 */
export const bind = <Value, Output>(read: Read, field: Field<Value, Output>): Binding<Value> => {
  const part = field as unknown as FieldPart;
  const path = read(part.$path);
  const id = [read(part.$name), ...path].join("-");
  const error = read(field.$error);
  return {
    name: path.join("."),
    id,
    errorId: `${id}-error`,
    invalid: error !== undefined,
    value: read(field.$value),
    disabled: read(field.$isDisabled),
    error,
    onChange: part.onChange as (value: Value) => void,
    onFocus: part.onFocus,
    onBlur: part.onBlur,
    ref: part.ref,
  };
};
