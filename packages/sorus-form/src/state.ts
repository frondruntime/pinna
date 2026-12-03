/**
 * `Form.state`, the body's one required member, and `Form.checkEffect`, the
 * one check that reaches a service. A form's body states every part of its
 * declaration in one map: where each field starts, and what each part reads
 * from state, as computed values under `$` keys.
 */

import { Computed, type Realm, SorusUsageError } from "@frondruntime/sorus";
import { type Duration, Effect } from "effect";
import type { Issues } from "./declare.ts";
import { Runner } from "./decoding.ts";
import { applyState } from "./form-class.ts";
import { type AnyIssue, issueOf, sameIssue } from "./issues.ts";
import { type Base, cell, checkEffects, issuesAnswer } from "./parts.ts";
import type { Field } from "./parts-types.ts";

/**
 * States every part of a form: `readonly state = Form.state(this, { ... })`
 * in the class body. One entry per part, no more, no fewer. A field's entry
 * says where it starts, `initial` (an input, written once as the baseline) or
 * `$initial` (a computed value the baseline follows until the user changes
 * the field); a list's holds `initial`; a group its holder states holds
 * `fields`. `$issues`, `$isDisabled`, and `$isIncluded` take computed values;
 * `normalize` is a field's one function. Runs once, in one update, and
 * answers its entries, so a test reads a part's own answer:
 * `form.state.price.$issues`.
 *
 * The form carries its state's type, so nothing is inferred from `state`:
 * a literal in `initial` keeps its type, and a key the form does not declare
 * does not compile.
 */
export const state = <State>(
  form: { readonly realm: Realm; readonly "~state"?: State },
  entries: NoInfer<State>,
): State => {
  applyState(form, entries);
  return entries;
};

const sameIssueList = (left: ReadonlyArray<AnyIssue>, right: ReadonlyArray<AnyIssue>): boolean =>
  left.length === right.length &&
  left.every((issue, index) => sameIssue(issue, right[index] as AnyIssue));

/**
 * A check that reaches a service: the issues `run` answers for the field's
 * decoded value, as a computed value placed as that field's `$issues`. The
 * kit runs `run` while the field's issues are observed, after `debounce`,
 * interrupted by a newer input, and counted in `$isValidating`; it does not
 * run while `$output` reads `undefined`. A run that fails or dies goes to
 * the realm's `onError` and stores `sorus-form/unknown`, so submit stops.
 * Placed anywhere else, or made after the form's state ran, it throws
 * `sorus-form/check-effect-unplaced`.
 */
export const checkEffect = <Value, Output>(
  field: Field<Value, Output>,
  run: (output: Output) => Effect.Effect<Issues, unknown>,
  options: {
    /** How long the output stays put before `run` runs. */
    readonly debounce?: Duration.Input;
  } = {},
): Computed<Issues> => {
  const part = field as unknown as Base;
  if (part.hasEntry()) {
    throw new SorusUsageError(
      "sorus-form/check-effect-unplaced",
      "sorus-form: Form.checkEffect was made for a field its state already stated; make it in the field's entry, as its $issues",
    );
  }
  const realm = part.realm;
  const runner = new Runner<ReadonlyArray<AnyIssue>>(
    realm,
    (read) => {
      const output = read(field.$output);
      if (output === undefined) {
        return { kind: "done", value: [] };
      }
      return {
        kind: "run",
        effect: Effect.suspend(() => run(output)).pipe(
          Effect.flatMap((answer) => Effect.sync(() => issuesAnswer(answer))),
        ),
      };
    },
    {
      active: () => true,
      debounce: options.debounce,
      urgent: () => part.urgent(),
      failed: [issueOf("sorus-form/unknown")],
      equals: sameIssueList,
      // A check's Effect may reach a server: it never runs in a read, only
      // once observed and after the debounce, so one value starts it once.
      probe: false,
      lifetime: part.lifetime,
      makeBox: (value) => cell(realm, value),
    },
  );
  const answer = Computed.make(realm, (read) => (read(runner.$value) ?? []) as Issues);
  const record = { field: part, runner, placed: false };
  checkEffects.set(answer, record);
  part.scope.checkEffects.push(record);
  return answer;
};
