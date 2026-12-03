/**
 * A form's lifetime: what `Form.dispose` ends. Every effectful run its parts
 * start, every wait in `validate`, and every submit's run hold it, so
 * disposing interrupts each one and starts none again.
 */

import { Deferred, Effect } from "effect";

export class Lifetime {
  private disposed = false;
  private readonly stops = new Set<() => void>();
  private readonly ended = Deferred.makeUnsafe<never>();

  get open(): boolean {
    return !this.disposed;
  }

  /**
   * Holds `stop` until the returned release runs; disposing calls it. On a
   * disposed lifetime it runs at once. Releasing twice does nothing.
   */
  hold(stop: () => void): () => void {
    if (this.disposed) {
      stop();
      return () => undefined;
    }
    this.stops.add(stop);
    return () => {
      this.stops.delete(stop);
    };
  }

  /** `effect`, interrupted when the lifetime ends, or at once when it has. */
  until<A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> {
    return Effect.raceFirst(effect, Deferred.await(this.ended));
  }

  /** Ends the lifetime. A second call does nothing. */
  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    Deferred.doneUnsafe(this.ended, Effect.interrupt);
    const stops = [...this.stops];
    this.stops.clear();
    for (const stop of stops) {
      stop();
    }
  }
}
