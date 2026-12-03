/**
 * Running a part's effectful work inside a computed value, so the result
 * follows whatever produced it. A run is tried synchronously first. Work
 * that reaches async stops there; an effectful run then starts after the
 * debounce, only while the result is observed, and a newer attempt
 * interrupts the run for an older one. Decoding a part's input with its
 * schema and a `Form.checkEffect` share this machinery.
 */

import { type Box, Computed, type Read, Realm, Source } from "@frondruntime/sorus";
import { peek } from "@frondruntime/sorus/internal";
import { Cause, Deferred, type Duration, Effect, Exit, type Fiber, Result, Schema } from "effect";
import { type AnyPathIssue, issuesOf, type PathIssue, reporter } from "./issues.ts";
import type { Lifetime } from "./lifetime.ts";

/** A part's decoded value, or the issues decoding found. */
export type Decoded<Output> = Result.Result<Output, ReadonlyArray<PathIssue>>;

/** What the kit handles at run time; `Decoded` is its public type. */
export type AnyDecoded = Result.Result<unknown, ReadonlyArray<AnyPathIssue>>;

/** What producing the work for the current state gave synchronously. */
export type Attempt<Value> =
  | { readonly kind: "done"; readonly value: Value }
  /** The work went async: an effectful run answers for this attempt. */
  | { readonly kind: "pending"; readonly effect: Effect.Effect<Value, unknown> }
  /** Not ready: a part below has issues, or no answer yet. */
  | { readonly kind: "blocked"; readonly value: Value | undefined };

/** What a runner's producer hands it: an answer, work to run, or why there is none. */
export type Work<Value> =
  | { readonly kind: "done"; readonly value: Value }
  | { readonly kind: "run"; readonly effect: Effect.Effect<Value, unknown> }
  | { readonly kind: "blocked"; readonly value: Value | undefined };

interface Answer<Value> {
  readonly attempt: Attempt<Value>;
  readonly value: Value;
}

export interface RunnerOptions<Value> {
  /** The result is `undefined` and nothing runs while this reads false. */
  readonly active: (read: Read) => boolean;
  readonly debounce: Duration.Input | undefined;
  /** A `validate()` is waiting: the run skips its debounce. */
  readonly urgent: () => boolean;
  /** What a run that fails or dies answers, after the failure goes to `onError`. */
  readonly failed: Value;
  readonly equals?: (left: Value, right: Value) => boolean;
  /**
   * Whether work is tried synchronously in the read first, so work that does
   * not suspend answers at once. False: work runs only from the observed
   * run, after the debounce, so a read never starts it.
   */
  readonly probe: boolean;
  readonly lifetime: Lifetime;
  readonly makeBox: <Held>(initial: Held) => Box<Held>;
}

export class Runner<Value> {
  readonly $attempt: Computed<Attempt<Value>>;
  /** The answer for the current attempt, `undefined` while inactive or still running. */
  readonly $value: Computed<Value | undefined>;
  /** A run is due or running for the current attempt. */
  readonly $pending: Computed<boolean>;
  private readonly $answer: Box<Answer<Value> | undefined>;
  private hurry: (() => void) | undefined;

  constructor(realm: Realm, produce: (read: Read) => Work<Value>, options: RunnerOptions<Value>) {
    const { active, debounce, urgent, failed, lifetime } = options;
    const report = reporter(realm);
    this.$answer = options.makeBox<Answer<Value> | undefined>(undefined);
    this.$attempt = Computed.make(
      realm,
      (read): Attempt<Value> => {
        const work = produce(read);
        if (work.kind !== "run") {
          return work;
        }
        if (!options.probe) {
          return { kind: "pending", effect: work.effect };
        }
        const exit = Effect.runSyncExit(work.effect);
        if (Exit.isSuccess(exit)) {
          return { kind: "done", value: exit.value };
        }
        for (const reason of exit.cause.reasons) {
          if (Cause.isDieReason(reason) && Cause.isAsyncFiberError(reason.defect)) {
            reason.defect.fiber.interruptUnsafe();
            return { kind: "pending", effect: work.effect };
          }
        }
        // Failed or died without suspending: answered as a run that ended
        // the same way, so a synchronous defect also goes to onError.
        report(Cause.squash(exit.cause));
        return { kind: "done", value: failed };
      },
      { equals: Object.is },
    );
    this.$value = Computed.make(
      realm,
      (read) => {
        if (!active(read)) {
          return undefined;
        }
        const attempt = read(this.$attempt);
        if (attempt.kind !== "pending") {
          return attempt.value;
        }
        const answer = read(this.$answer);
        return answer !== undefined && answer.attempt === attempt ? answer.value : undefined;
      },
      options.equals === undefined
        ? undefined
        : {
            equals: (left, right) =>
              left === undefined || right === undefined
                ? left === right
                : (options.equals as (left: Value, right: Value) => boolean)(left, right),
          },
    );
    this.$pending = Computed.make(realm, (read) => {
      if (!active(read)) {
        return false;
      }
      // Observing pending observes the answer, which starts the run: a view
      // that reads `$isBusy` alone would otherwise wait on a run never started.
      read(this.$value);
      const attempt = read(this.$attempt);
      return attempt.kind === "pending" && read(this.$answer)?.attempt !== attempt;
    });

    const start = (attempt: Attempt<Value> & { readonly kind: "pending" }): (() => void) => {
      let current: Fiber.Fiber<unknown, unknown> | undefined;
      let stopped = false;
      const stop = (): void => {
        stopped = true;
        this.hurry = undefined;
        current?.interruptUnsafe();
      };
      const release = lifetime.hold(stop);
      const finish = (exit: Exit.Exit<Value, unknown>): void => {
        // Only this run's own stop is ignored: work that ends interrupted by
        // itself answers `failed`, or the part would stay pending for good.
        if (stopped) {
          return;
        }
        release();
        let value: Value;
        if (Exit.isSuccess(exit)) {
          value = exit.value;
        } else {
          // A failure the work did not turn into issues, such as a request
          // that died: it answers `failed`, so submit stops, and the error
          // goes to the realm's onError.
          report(Cause.squash(exit.cause));
          value = failed;
        }
        if (Realm.status(realm) !== "open") {
          return;
        }
        Realm.update(realm, (_read, write) => write(this.$answer, { attempt, value }));
      };
      const run = (): void => {
        const fiber = Effect.runFork(attempt.effect);
        current = fiber;
        fiber.addObserver(finish);
      };
      if (debounce === undefined || urgent()) {
        run();
      } else {
        const skip = Deferred.makeUnsafe<void>();
        this.hurry = () => {
          Deferred.doneUnsafe(skip, Effect.void);
        };
        const waiting = Effect.runFork(Effect.race(Effect.sleep(debounce), Deferred.await(skip)));
        current = waiting;
        waiting.addObserver((exit) => {
          if (!stopped && Exit.isSuccess(exit)) {
            this.hurry = undefined;
            run();
          }
        });
      }
      return () => {
        release();
        stop();
      };
    };
    Source.onObserved(this.$value, () =>
      Realm.autorun(realm, (read) => {
        if (!active(read) || !lifetime.open) {
          return undefined;
        }
        const attempt = read(this.$attempt);
        if (attempt.kind !== "pending" || peek(this.$answer)?.attempt === attempt) {
          return undefined;
        }
        return start(attempt);
      }),
    );
  }

  /** Skips the debounce of the run that is waiting, if one is. */
  skipDebounce(): void {
    this.hurry?.();
  }
}

/** What a part hands its decoding: the input, or why there is none. */
export type Gate =
  | { readonly kind: "input"; readonly value: unknown }
  | { readonly kind: "blocked"; readonly decoded: AnyDecoded | undefined };

/** Decodes a part's input with its schema: a runner whose answer is the decoded value or the issues. */
export const decoding = (
  realm: Realm,
  schema: Schema.Top | undefined,
  gate: (read: Read) => Gate,
  options: Omit<RunnerOptions<AnyDecoded>, "failed" | "probe">,
): Runner<AnyDecoded> => {
  const report = reporter(realm);
  const decode =
    schema === undefined
      ? undefined
      : (Schema.decodeUnknownEffect(schema as Schema.Codec<unknown>, { errors: "all" }) as (
          input: unknown,
        ) => Effect.Effect<unknown, Schema.SchemaError>);
  const toDecoded = (input: unknown): Effect.Effect<AnyDecoded, unknown> =>
    (decode as (input: unknown) => Effect.Effect<unknown, Schema.SchemaError>)(input).pipe(
      Effect.map((value): AnyDecoded => Result.succeed(value)),
      Effect.catchIf(Schema.isSchemaError, (error) =>
        Effect.succeed<AnyDecoded>(Result.fail(issuesOf(error.issue, report))),
      ),
    );
  return new Runner<AnyDecoded>(
    realm,
    (read) => {
      const input = gate(read);
      if (input.kind === "blocked") {
        return { kind: "blocked", value: input.decoded };
      }
      if (decode === undefined) {
        return { kind: "done", value: Result.succeed(input.value) };
      }
      return { kind: "run", effect: toDecoded(input.value) };
    },
    // A failure with no issues: not valid, so submit stops.
    { ...options, failed: Result.fail([]), probe: true },
  );
};
