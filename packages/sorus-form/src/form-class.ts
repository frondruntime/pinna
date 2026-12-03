/**
 * `Form.Class` declares a form: a root group with a name, the dependencies
 * its state reads, and `submit`. It answers an abstract class: the body of
 * the class that extends it states every part in one required member.
 *
 * ```ts
 * class SignIn extends Form.Class({
 *   name: "app/sign-in",
 *   dependencies: Form.dependencies<{ readonly auth: Auth }>(),
 *   fields: { email: Form.field(Email), password: Form.field(Password) },
 * }) {
 *   readonly state = Form.state(this, {
 *     email: { initial: "" },
 *     password: { initial: "" },
 *   });
 * }
 * const form = SignIn.make(realm, { auth });
 * const credentials = yield* form.submit();
 * ```
 *
 * The declaration is what each part is: its name, the dependencies' type,
 * its parts, and the form's `schema` and `show`. The body is state: boxes,
 * computed values, actions, and `state`. A type witness,
 * `Form.dependencies<D>()`, names the dependencies, so every type is
 * inferred in one call. Submitting answers the decoded value; what the
 * application does with it, and how long that takes, is the application's.
 */

import {
  type Box,
  Computed,
  type Read,
  Realm,
  SorusUsageError,
  type Write,
} from "@frondruntime/sorus";
import { onDispose, peek } from "@frondruntime/sorus/internal";
import { Cause, Effect, Exit, type Schema } from "effect";
import {
  type Declarations,
  type DeclarationsFor,
  type DependenciesType,
  type DirtyRecord,
  type Entries,
  type GroupDeclaration,
  type GroupDirty,
  type GroupOutput,
  type Show,
  type StructFields,
  unknownKeys,
} from "./declare.ts";
import {
  type BareCode,
  FormInvalidError,
  FormSubmittingError,
  type Issue,
  type PathIssue,
} from "./issues.ts";
import { Lifetime } from "./lifetime.ts";
import { applyEntries, cell, GroupPart, verifyPlaced } from "./parts.ts";
import type { Group, ResetOptions } from "./parts-types.ts";

/** Options of `reject`. */
export interface RejectOptions<F> {
  /** Parts reset before the issues are placed, such as a password after a failed sign-in. */
  readonly reset?: ReadonlyArray<keyof F>;
  /** The part focus moves to. The first part with an issue by default. */
  readonly focus?: keyof F;
}

/**
 * How a held submit, `submit(run)`, ended. The tags and fields are those of
 * an Effect `Exit` read case by case, so an outcome of another library with
 * the same four cases reads with the same `switch`.
 *
 * - `Success`: `run` answered `value`.
 * - `Invalid`: validation found issues, or `run` placed issues with `reject`.
 * - `Failure`: `run` failed with `error`.
 * - `Defect`: `run` died of `defect`.
 * - `Interrupted`: `Form.dispose`, the realm's dispose, or the caller ended it.
 */
export type SubmitOutcome<A = unknown, E = unknown> =
  | { readonly _tag: "Success"; readonly value: A }
  | { readonly _tag: "Invalid" }
  | { readonly _tag: "Failure"; readonly error: E }
  | { readonly _tag: "Defect"; readonly defect: unknown }
  | { readonly _tag: "Interrupted" };

/** A form: its root group, its dependencies, and submitting. */
export interface Form<F, D, Output, Dirty = DirtyRecord<F>> extends Group<F, Output, Dirty> {
  /** The name `make` gave the form's class; it starts every id `bind` makes. */
  readonly name: string;
  readonly dependencies: D;
  /**
   * How the last `submit(run)` ended, or `undefined`: before the first, while
   * one holds the form, and after `submit()` or `reset()`. Written in the
   * update that sets `$isSubmitting` to false; `reset(value, { keepDirty: true })`
   * and a change keep it.
   */
  readonly $submitOutcome: Computed<SubmitOutcome | undefined>;
  /**
   * Counts a submit, then reveals: validates, shows every issue, focuses
   * the first, and answers the decoded value or fails with `FormInvalidError`.
   * Holds nothing, so it never sets `$isSubmitting`, and clears
   * `$submitOutcome` without recording one.
   */
  submit(): Effect.Effect<Output, FormInvalidError | FormSubmittingError>;
  /**
   * Holds the form from the start of validation to the end of `run`, which
   * receives the decoded value: `$isSubmitting` reads true meanwhile, and any
   * other submit fails with `FormSubmittingError`. `Form.dispose`
   * interrupts the run. Answers what `run` answers, and records how it ended
   * in `$submitOutcome`. A `run` that placed issues with `reject`, on the form
   * or any part of it, ends `Invalid` and fails with `FormInvalidError`.
   */
  submit<A, E, R>(
    run: (output: Output) => Effect.Effect<A, E, R>,
  ): Effect.Effect<A, FormInvalidError | FormSubmittingError | E, R>;
  /**
   * Answers a rejection from outside, such as a server's, in one update:
   * resets the parts named, places the issues where their paths point, and
   * moves focus. The issues clear on the next change, as a part's `reject`'s do.
   */
  reject(issues: BareCode | Issue | ReadonlyArray<PathIssue>, options?: RejectOptions<F>): void;
}

type MakeArguments<D> = [D] extends [undefined] ? [] : [dependencies: D];

/**
 * The instance type of the class `Form.Class` answers. `state` is abstract:
 * a class that extends it states every part with
 * `readonly state = Form.state(this, { ... })`, or does not compile.
 */
export declare abstract class FormBase<F, D, Output, Dirty> {
  /** One entry per part of the declaration, no more, no fewer. */
  abstract readonly state: Entries<F>;
  /** Carries the state's type, so `Form.state` reads it from the form and infers nothing from its entries. */
  readonly "~state"?: Entries<F>;
  /** Carries the form's type parameters for `FormInstance`. */
  readonly "~form"?: Form<F, D, Output, Dirty>;
}
export interface FormBase<F, D, Output, Dirty> extends Form<F, D, Output, Dirty> {}

/** The class `Form.Class` answers: abstract, so a subclass states the form; `make` makes the subclass. */
export type FormClass<F, D, Output, Dirty = DirtyRecord<F>> = (abstract new (
  realm: Realm,
  ...dependencies: MakeArguments<D>
) => FormBase<F, D, Output, Dirty>) & {
  /**
   * Makes the form in a realm. Called on a subclass, it makes the subclass;
   * throws `sorus-form/state-missing` when the class states no `state`.
   */
  make<Self>(
    this: new (
      realm: Realm,
      ...dependencies: MakeArguments<D>
    ) => Self,
    realm: Realm,
    ...dependencies: MakeArguments<D>
  ): Self;
};

/** What a form's declaration holds, the one argument of `Form.Class`. */
export interface ClassShape<F, D, S> {
  /** Names the form; it starts every id `bind` makes, so two forms on a page keep distinct ids. */
  readonly name: string;
  readonly dependencies?: DependenciesType<D>;
  readonly fields: F;
  /** Checks across the parts, with paths, and a `decodeTo` into the shape the form hands on. */
  readonly schema?: (struct: Schema.Struct<StructFields<NoInfer<F>>>) => S;
  /** When the form's errors show; its parts inherit it. */
  readonly show?: Show;
}

/** `Form.Class`: a form with no `dependencies` takes none in `make`. */
type ClassFunction = <
  const F extends Declarations & DeclarationsFor<D>,
  D = undefined,
  S extends Schema.Top = never,
>(
  declaration: ClassShape<F, D, S>,
) => FormClass<F, D, GroupOutput<F, S>, GroupDirty<F, S>>;

/** The run-time members `Form.dispose`, `Form.status`, and `Form.state` reach. */
export interface FormRoot {
  readonly realm: Realm;
  readonly lifetime: Lifetime;
  /** `Form.state` ran. */
  "~stated": boolean;
}

const classKeys = ["name", "dependencies", "fields", "schema", "show"] as const;

/** Throws when a form made by `make` has no `state`. */
const stateMissing = (name: string): SorusUsageError =>
  new SorusUsageError(
    "sorus-form/state-missing",
    `sorus-form: the form "${name}" was made with no state; its class body states every part with \`readonly state = Form.state(this, { ... })\``,
  );

/**
 * Applies a form's entries, once, in one update: each field's `initial` is
 * written as its baseline, and each part reads its `$` values from then on.
 */
export const applyState = (form: unknown, entries: unknown): void => {
  const root = form as GroupPart & FormRoot;
  if (!(root instanceof GroupPart) || !("~stated" in root)) {
    throw new SorusUsageError(
      "sorus-form/state-missing",
      "sorus-form: Form.state takes the form it states, `this` in a class that extends Form.Class",
    );
  }
  if (root["~stated"]) {
    throw new SorusUsageError(
      "sorus-form/state-twice",
      "sorus-form: Form.state ran twice for one form; a form is stated once, by `readonly state` in its class body",
    );
  }
  Realm.update(root.realm, (read, write) => {
    applyEntries(read, write, root, entries, "Form.state");
    return undefined;
  });
  root["~stated"] = true;
  verifyPlaced(root.scope, root);
};

/**
 * Declares a form class from what it holds. The type `dependencies` names is
 * what `make` takes besides the realm; a form that names none takes none.
 */
export const Class: ClassFunction = ((
  shape: ClassShape<Declarations, unknown, Schema.Top>,
  ...rest: ReadonlyArray<unknown>
) => {
  unknownKeys("Form.Class", shape, classKeys);
  if (rest.length > 0) {
    throw new SorusUsageError(
      "sorus-form/unknown-key",
      "sorus-form: Form.Class takes one argument, the declaration; what a part reads from state is its entry in Form.state",
    );
  }
  const { name, fields } = shape;
  const declaration: GroupDeclaration = {
    kind: "group",
    fields,
    optional: false,
    ...(shape.schema === undefined ? {} : { schema: shape.schema }),
    ...(shape.show === undefined ? {} : { show: shape.show }),
  };
  return class FormClass extends GroupPart {
    static make(
      this: new (
        realm: Realm,
        dependencies: unknown,
      ) => unknown,
      realm: Realm,
      dependencies?: unknown,
    ) {
      // `this` is the subclass the application declared, with its own members.
      // biome-ignore lint/complexity/noThisInStatic: make builds the subclass it is called on.
      const form = new this(realm, dependencies) as FormRoot;
      if (!form["~stated"]) {
        throw stateMissing(name);
      }
      return form;
    }

    "~stated" = false;
    readonly name: string;
    readonly dependencies: unknown;
    readonly $submitOutcome: Computed<SubmitOutcome | undefined>;
    private readonly outcomeBox: Box<SubmitOutcome | undefined>;

    constructor(realm: Realm, dependencies?: unknown) {
      super(realm, declaration, name, {
        lifetime: new Lifetime(),
        dependencies,
        rejections: { count: 0 },
        checkEffects: [],
      });
      this.name = name;
      this.dependencies = dependencies;
      this.submittingBox = cell(realm, false);
      this.outcomeBox = cell<SubmitOutcome | undefined>(realm, undefined);
      const outcome = this.outcomeBox;
      this.$submitOutcome = Computed.make(realm, (read) => read(outcome));
      Realm.update(realm, (_read, write) => {
        this.installRules(write);
        return undefined;
      });
    }

    submit(
      run?: (output: unknown) => Effect.Effect<unknown, unknown, unknown>,
    ): Effect.Effect<unknown, unknown, unknown> {
      return Effect.suspend(() => {
        if (Realm.status(this.realm) !== "open" || !this.lifetime.open) return Effect.interrupt;
        const holder = this.submittingBox as NonNullable<typeof this.submittingBox>;
        if (peek(holder)) {
          return Effect.fail(new FormSubmittingError());
        }
        Realm.update(this.realm, (read, write) => {
          write(this.$submits, read(this.$submits) + 1);
          write(this.outcomeBox, undefined);
          if (run !== undefined) {
            write(holder, true);
          }
          return undefined;
        });
        if (run === undefined) {
          return this.reveal();
        }
        // Disposing the realm ends the form, so a run past validation ends
        // interrupted. The listener lives only while this submit runs, so
        // a form that is never submitted registers nothing on the realm.
        const lifetime = this.lifetime;
        const forget = onDispose(this.realm, () => lifetime.dispose());
        const rejectionsBefore = this.scope.rejections.count;
        let ran = false;
        const held = this.reveal().pipe(
          Effect.flatMap((output) => {
            ran = true;
            return run(output);
          }),
          // A run that placed issues with `reject` was refused, whatever it
          // answered: the caller sees the form's issues, as validation's.
          Effect.flatMap((value) =>
            this.scope.rejections.count === rejectionsBefore
              ? Effect.succeed(value)
              : Effect.fail(new FormInvalidError(peek(this.$issues))),
          ),
        );
        return this.lifetime.until(held).pipe(
          Effect.onExit((exit) =>
            Effect.sync(() => {
              forget();
              if (Realm.status(this.realm) === "open") {
                // One update ends the hold and records how it ended, so no
                // reader sees the form released with no outcome.
                Realm.update(this.realm, (_read, write) => {
                  write(holder, false);
                  write(
                    this.outcomeBox,
                    outcomeOf(exit, ran, this.scope.rejections.count !== rejectionsBefore),
                  );
                  return undefined;
                });
              }
            }),
          ),
        );
      });
    }

    override resetIn(read: Read, write: Write, initial: unknown, options: ResetOptions): void {
      super.resetIn(read, write, initial, options);
      // A reset form has no last submit; a baseline moved under the user's
      // edits, as a record arriving after a save, keeps it.
      if (options.keepDirty !== true) {
        write(this.outcomeBox, undefined);
      }
    }

    override reject(
      issues: BareCode | Issue | ReadonlyArray<PathIssue>,
      rejectOptions: RejectOptions<Declarations> = {},
    ): void {
      Realm.update(this.realm, (read, write) => {
        for (const key of rejectOptions.reset ?? []) {
          const part = this.fields[key as string];
          if (part === undefined) {
            throw new SorusUsageError(
              "sorus-form/unknown-part",
              `sorus-form: reject resets "${String(key)}", which the form does not declare`,
            );
          }
          part.resetIn(read, write, undefined, {});
        }
        super.reject(issues);
        return undefined;
      });
      const focus = rejectOptions.focus;
      if (focus === undefined) {
        this.focus();
      } else {
        this.fields[focus as string]?.focus();
      }
    }
  };
}) as never;

/**
 * How a held submit's exit reads as an outcome. A typed failure wins over a
 * defect beside it; validation's `FormInvalidError`, and a run that placed
 * issues, are `Invalid`.
 */
const outcomeOf = (
  exit: Exit.Exit<unknown, unknown>,
  ran: boolean,
  rejected: boolean,
): SubmitOutcome => {
  if (Exit.isSuccess(exit)) return { _tag: "Success", value: exit.value };
  const cause = exit.cause;
  if (Cause.hasFails(cause)) {
    const error = Cause.findErrorOption(cause);
    const value = error._tag === "Some" ? error.value : undefined;
    if (value instanceof FormInvalidError && (!ran || rejected)) return { _tag: "Invalid" };
    return { _tag: "Failure", error: value };
  }
  if (Cause.hasDies(cause)) {
    const defect = Cause.findDefect(cause);
    return { _tag: "Defect", defect: defect._tag === "Success" ? defect.success : undefined };
  }
  return { _tag: "Interrupted" };
};

/** A form made by `Form.Class`. */
// biome-ignore lint/suspicious/noExplicitAny: any form, for `dispose` and `status`.
type AnyForm = Form<any, any, any, any>;

/**
 * Ends a form: interrupts every effectful decode and check it runs, every
 * `validate`, `reveal`, and `submit` waiting on it, and every `submit(run)`'s
 * run, and starts none again: a later `validate` or `submit` ends
 * interrupted. Its state stays readable and writable. A second call does
 * nothing. Disposing the realm ends the form too.
 */
export const dispose = (form: AnyForm): void => {
  (form as unknown as FormRoot).lifetime.dispose();
};

/** `"open"`, or `"disposed"` once `Form.dispose` ran or the form's realm was disposed. */
export const status = (form: AnyForm): "open" | "disposed" => {
  const root = form as unknown as FormRoot;
  return root.lifetime.open && Realm.status(root.realm) === "open" ? "open" : "disposed";
};
