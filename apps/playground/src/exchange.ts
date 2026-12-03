import { Box, Realm, Source } from "@frondruntime/sorus-effect";
import { BigDecimal, Effect, Schema } from "effect";
import {
  type Balances,
  formatDecimal,
  type Instrument,
  OrderRejected,
  type OrderRequest,
} from "./order-ticket.ts";

/**
 * A stand-in exchange for the order ticket: one instrument, a last price that
 * moves when told to, balances, and an order call that fills at once. It
 * checks the balance again when the order arrives, so a price that moved
 * since the ticket last checked can reject it. Its boxes check a schema, so
 * the ticket's checks read schema boxes.
 */
export interface Exchange {
  readonly instrument: Instrument;
  readonly $last: Box<BigDecimal.BigDecimal>;
  readonly $balances: Box<Balances>;
  readonly placeOrder: (request: OrderRequest) => Effect.Effect<void, OrderRejected>;
  /** Moves the last price by a random step of up to `fraction` either way. */
  readonly tick: (fraction?: number) => void;
}

const decimal = BigDecimal.fromStringUnsafe;

export const BitcoinTether: Instrument = {
  base: "BTC",
  quote: "USDT",
  priceScale: 2,
  quantityScale: 5,
  quoteScale: 2,
  minimumNotional: decimal("5"),
  feeRate: decimal("0.001"),
  priceBand: decimal("0.1"),
};

const BalancesSchema = Schema.Struct({ base: Schema.BigDecimal, quote: Schema.BigDecimal });

export const makeExchange = (
  realm: Realm,
  options: {
    readonly last?: string;
    readonly base?: string;
    readonly quote?: string;
    readonly latency?: number;
  } = {},
): Exchange => {
  const instrument = BitcoinTether;
  const one = BigDecimal.fromBigInt(1n);
  const $last = Box.schema(realm, Schema.BigDecimal, decimal(options.last ?? "67000"));
  const $balances = Box.schema(realm, BalancesSchema, {
    base: decimal(options.base ?? "0.05"),
    quote: decimal(options.quote ?? "2500"),
  });
  const rejected = () =>
    new OrderRejected({ issues: [{ path: ["amount"], code: "insufficient_balance", params: {} }] });

  const fill = (request: OrderRequest): Effect.Effect<void, OrderRejected> =>
    Effect.suspend(() => {
      const last = Source.peek($last);
      const price = request.type === "limit" ? request.price : last;
      const quantity =
        "quoteQuantity" in request
          ? BigDecimal.round(BigDecimal.divideUnsafe(request.quoteQuantity, price), {
              scale: instrument.quantityScale,
              mode: "floor",
            })
          : request.quantity;
      const notional = BigDecimal.multiply(quantity, price);
      const balances = Source.peek($balances);
      if (request.side === "buy") {
        const cost = BigDecimal.multiply(notional, BigDecimal.sum(one, instrument.feeRate));
        if (BigDecimal.isGreaterThan(cost, balances.quote)) {
          return Effect.fail(rejected());
        }
        Realm.update(realm, (_read, write) => {
          write($balances, {
            base: BigDecimal.sum(balances.base, quantity),
            quote: BigDecimal.subtract(balances.quote, cost),
          });
        });
        return Effect.void;
      }
      if (BigDecimal.isGreaterThan(quantity, balances.base)) {
        return Effect.fail(rejected());
      }
      const proceeds = BigDecimal.multiply(notional, BigDecimal.subtract(one, instrument.feeRate));
      Realm.update(realm, (_read, write) => {
        write($balances, {
          base: BigDecimal.subtract(balances.base, quantity),
          quote: BigDecimal.sum(balances.quote, proceeds),
        });
      });
      return Effect.void;
    });

  return {
    instrument,
    $last,
    $balances,
    placeOrder: (request) =>
      options.latency === undefined || options.latency === 0
        ? fill(request)
        : Effect.sleep(`${options.latency} millis`).pipe(Effect.andThen(fill(request))),
    tick: (fraction = 0.002) => {
      const step = (Math.random() * 2 - 1) * fraction;
      Realm.update(realm, (read, write) => {
        const next = BigDecimal.multiply(
          read($last),
          decimal(formatDecimal(BigDecimal.fromNumberUnsafe(1 + step), 6)),
        );
        write($last, BigDecimal.round(next, { scale: instrument.priceScale, mode: "half-even" }));
      });
    },
  };
};
