---
title: Equality and hashing
description: Read when a write, a refetch, or a reconcile keeps or replaces a value. Shows what each box, collection, and reconcile compares with, when a refetched model is merged, and how a class defines its own Equal and Hash.
---

## Example

A refetched `Model.Schema` row under a held key is merged into the held one:
a component that reads the room list reruns when a plain field such as
`name` changes, and one that reads `$topic` reruns when the topic does.

<!-- region chat/equality.ts#contents -->

`Unread` defines its own `[Equal.symbol]` and `[Hash.symbol]`: equal by room,
whatever its `countedAt`, so a refetched count lands in the held `$count`.

<!-- region chat/equality.ts#ownEqual -->

## Rules

- A schema box with `Schema.Unknown`, `Schema.Any`, or `Schema.ObjectKeyword` compares with
  `Object.is`, because a structural compare would hash the whole value.
- A `Model.Schema` instance compares its plain fields by value and its boxes
  and realm by identity, so two decodes of a model with a `$` field are not
  equal.
- A refetched instance under a held key is merged when both are of one class
  and realm and their plain fields are equal, or, when the class defines
  `[Equal.symbol]`, that method finds them equal. Any other difference replaces the instance.
- Define `[Hash.symbol]` beside `[Equal.symbol]`, on plain fields such as the
  key: Effect's `Equal.equals` compares hashes first and caches them.

## Answers

| Constructor | Compares with, by default |
| --- | --- |
| `Box.make`, `Collection.make`, `Computed.make` | `Object.is`, row by row for a collection. A computed value keeps it over a `Box.schema`. |
| `Box.schema`, `Model.boxField` | The schema's equivalence (`Schema.toEquivalence`). |
| `Model.collectionField` | A merge for a `Model.Schema` row, the row schema's equivalence otherwise. |
| `Collection.reconcile` | A merge for a `Model.Schema` row, a schema class's equivalence, else `Equal.equals`. Given `equals`, only `equals`, with no merge. |

## See also

- [Schema-checked boxes](./boxes.md): the box that checks a schema on every write.
- [Classes](./classes.md): the model whose fields these rules compare.
- [Collection fields](./collections.md): `replaceAll` and `reconcile` on a refetch.
