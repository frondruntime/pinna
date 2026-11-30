---
title: Schema-checked boxes
description: Read when an app already uses Effect and needs a box or collection that checks an Effect Schema on every write.
---

## Example

`Box.schema`, from `@frondruntime/sorus-effect`, makes a box that checks an
Effect Schema on every write. The composer's text holds at most 2,000
characters.

<!-- region chat/schemaBoxes.ts#box -->

`Collection.schema` checks each row as it lands, after `Model.decode` has
checked the wire data.

<!-- region chat/schemaBoxes.ts#collection -->

## Rules

- A write or an `initial` the schema rejects throws `ValueRejectedError` and
  undoes the update, so no box holds a rejected value. No option turns the
  check off; a plain `Box.make` checks nothing.
- A schema box compares as [Equality and hashing](./equality.md) lists, so an
  equal array or object notifies nobody.
- A box of a plain `Schema.Array(element)` checks only the elements a write
  put there; any other box checks its whole value on every write. A list
  written one row at a time is a [collection field](./collections.md).
- A check runs when a value is written, never on a read or a recompute, so it
  holds only what the value decides: terms that must agree are one schema
  value with one check.

## Answers

| Call | Answers |
| --- | --- |
| `Box.schema(realm, schema, initial, { name?, equals? })` | A box of the values `schema` accepts. Throws `ValueRejectedError` when `initial` does not fit. |
| `Collection.schema(realm, schema, { keyOf, name?, equals? })` | A collection whose rows `schema` accepts, each checked as it lands. |

## See also

- [Boxes and computed](../state/boxes.md): the box with no schema.
- [Updates](../state/updates.md): what an update undoes.
- [Equality and hashing](./equality.md): what each schema counts as equal.
- [Classes](./classes.md): boxes as fields of a model.
- [Errors and debugging](../guides/errors.md#with-effect): errors a schema adds.
