# @frondruntime/sorus-form

Forms on Sorus, a glitch-free reactive state library for applications, and
Effect Schema. It emphasizes:

- **The schema is the validation.** Fields, groups, and lists are declared
  with schemas whose encoded side is the input, so one declaration checks
  and decodes.
- **A form states every part in one place.** The class body's one
  `readonly state = Form.state(this, { ... })` holds an entry per part:
  where it starts, and what it reads from state, as computed values.
  A part left out does not compile.
- **A form is plain state.** Boxes hold what the user did and computed
  values everything derived from it, so every member is read with `read`
  and rerenders only what changed.
- **Submit decodes or fails.** `submit(run)` validates, shows and
  focuses the issues or fails with `FormInvalidError`, then runs the
  request with the decoded value, holding `$isSubmitting` until it ends,
  and records how it ended in `$submitOutcome`.

Unlike `@frondruntime/sorus`, this package needs Effect: `@frondruntime/sorus`
and `effect` 4.1 or a later 4.x are peer dependencies. This package is an
alpha on its own version line, published under the `next` dist-tag: any
alpha may change the API. It names the core by a caret range, so it runs on
the core's current release.

## Install

The alpha installs from the `next` dist-tag; without `@next`, a package
manager finds no release.

| Package manager | Command |
| --- | --- |
| Bun | `bun add @frondruntime/sorus @frondruntime/sorus-form@next effect` |
| npm | `npm install @frondruntime/sorus @frondruntime/sorus-form@next effect` |
| pnpm | `pnpm add @frondruntime/sorus @frondruntime/sorus-form@next effect` |
| Yarn | `yarn add @frondruntime/sorus @frondruntime/sorus-form@next effect` |

## Exports

| Export | Does |
| --- | --- |
| `Form` | Declares fields, groups, and lists (`Form.Class`), states each part (`Form.state`, `Form.checkEffect`), makes a form in a realm, binds a field to an input (`Form.bind`), ends a form (`Form.dispose`, `Form.status`), and decodes number and date inputs (`Form.NumberInput`, `Form.DateInput`). |
| `FormInvalidError` | What `submit()` fails with when the form does not decode. |
| `FormSubmittingError` | What a submit fails with while another `submit(run)` holds the form. |

React hooks are in `@frondruntime/sorus-form-react`.

## Documentation

<https://sorus.frondruntime.dev/docs/forms/forms>. The agent skill
`sorus-forms` installs with `npx skills add frondruntime/sorus`.

## Rule for agents

The rule for an agent writing code on this package, rule 13 of
`@frondruntime/sorus`'s `AGENTS.md`, where the rest are.

- **A form is a `Form.Class`, from `@frondruntime/sorus-form`, with one
  `readonly state = Form.state(this, { ... })` in its body.** Declare
  fields with `Form.field(schema)`, where the schema's encoded side is the
  input and each check carries an `{ issue }` code; nest
  `Form.group({ dependencies, fields })` and `Form.list(item)`. The state
  holds one entry per part, no more and no fewer: a field's `initial` (an
  input, written once) or `$initial` (a computed value the baseline follows
  until the user changes the field), and any of `$issues`, `$isDisabled`,
  and `$isIncluded` (an optional part's only) as computed values. A list's
  entry holds `initial`; a group stated by its holder holds `fields`, and a
  group that states itself takes `(group) => ({ ... })`. Read across parts
  in those computed values, through `$output`, never in a schema filter; a
  check that reaches a server is `Form.checkEffect(field, run)`, placed as
  that field's `$issues`. A registered code in a computed value's array
  keeps its type with `as const`. A number or a date typed into a box is
  `Form.NumberInput` or `Form.DateInput`. In React, render with
  `useField(field)` from `@frondruntime/sorus-form-react`, and show
  `$error`, not `$issue`. Submit with `form.submit(run)`, or
  `useSubmit(form, run)` in React: it fails with `FormInvalidError` after
  showing and focusing the issues, holds `$isSubmitting` until `run` ends,
  and refuses a second submit. A server's refusal goes back through
  `form.reject(issues)` inside `run`, which ends the submit `Invalid`;
  read how the last submit ended from `form.$submitOutcome`, never from a
  box of the application's. Start a form from a saved record by reading it
  once in the body (`Source.peek` or `Realm.untracked`) into each entry's
  `initial`; take a refetched one with
  `form.reset(form.encode(saved), { keepDirty: true })`. A `$initial`
  field takes nothing from it: its computed value reads the record. Send
  `$dirtyDecoded` as a patch.
