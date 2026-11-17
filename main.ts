// Tidebreak: a long-only cbBTC dip bot for agent-fun/bars-replay/v1.
//
// Idea: Bitcoin's 1-minute cbBTC price on this pool mean-reverts inside a slow
// drift, so the bot buys a dip off the trailing high only after the bar bounces,
// scales in once more if the dip deepens, and exits on a take-profit, a stop, or
// a trailing give-back. It never shorts, never uses leverage, and trades at most
// a few times per day, because every full-size round trip pays about 26 bps in
// fees, slippage and price impact.
//
// All decisions are integer arithmetic on the bars the harness sends (hello,
// batch, orders, bar), so two runs on the same window produce the same orders.
// No clock, no network, no randomness, no files.

import { runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';

// --- strategy knobs (all in basis points unless noted) ---
const HIGH_LOOKBACK = 90;        // trailing high is the max close of the last 90 bars
const DIP_BPS = 100n;             // buy when close is 1.00% below that trailing high
const SMA_LOOKBACK = 240;        // slow-trend filter: 240-bar simple moving average
const SMA_GATE_BPS = 50n;        // buy only when close is within 0.50% below the SMA
const TRANCHE1_PCT = 50n;        // first buy spends 50% of cash
const TRANCHE2_DIP_BPS = 60n;    // second buy if price falls a further 0.60% off entry
const TRANCHE2_PCT = 50n;        // second buy spends 50% of remaining cash
const TAKE_PROFIT_BPS = 120n;    // sell everything at +1.20% over average entry
const STOP_LOSS_BPS = 100n;       // sell everything at -1.00% under average entry
const TRAIL_ARM_BPS = 120n;      // trailing stop arms once the peak is +1.20% over entry
const TRAIL_GIVEBACK_BPS = 40n;  // then sell if price gives back 0.40% from the peak
const MAX_SLIPPAGE_BPS = 150;    // fills move far less than this in one minute
const NO_ENTRY_AFTER_SEQ = 1395; // stop opening new trades near the end of the window
const MIN_CASH = 100_000_000n;   // do not bother with a buy under $100 of cash
const BPS = 10_000n;

const closes: bigint[] = []; // every CBBTC close so far, raw integer price units
let smaSum = 0n;              // running sum of the last SMA_LOOKBACK closes
let peak = 0n;                // highest close seen while a position is held
let tranches = 0;             // buys taken on the current position (0, 1 or 2)

/** Average entry price of the held position, in raw price units, derived from
 *  the position's cost (fees included) and quantity, using the same scales the
 *  shim's value() uses, so it matches the books exactly. */
function avgEntryPrice(state: BarsState): bigint | null {
  const holding = state.positions.get(SYMBOL);
  if (holding === undefined || holding.qty === 0n) return null;
  const sym = state.symbols.get(SYMBOL)!;
  const quoteScale = state.hello.capital.quote_scale;
  return (holding.cost * 10n ** BigInt(sym.qty_scale + sym.price_scale))
    / (holding.qty * 10n ** BigInt(quoteScale));
}

function buy(state: BarsState, notional: bigint): OrderInput | null {
  const room = state.weightRoom(SYMBOL);
  const amount = notional < room ? notional : room;
  if (amount < BigInt(state.hello.fees.min_notional_quote_units)) return null;
  return { side: 'buy', symbol: SYMBOL, notional_quote_units: amount, max_slippage_bps: MAX_SLIPPAGE_BPS };
}

function sellAll(state: BarsState): OrderInput | null {
  const holding = state.positions.get(SYMBOL);
  if (holding === undefined || holding.qty === 0n) return null;
  return { side: 'sell', symbol: SYMBOL, qty: holding.qty, max_slippage_bps: MAX_SLIPPAGE_BPS };
}

/** First buy of a position: a bounce off a dip below the trailing high, with
 *  the slow trend not broken. */
function maybeEnter(state: BarsState, close: bigint): OrderInput[] {
  const seq = state.seq;
  if (seq < SMA_LOOKBACK || seq >= NO_ENTRY_AFTER_SEQ) return [];
  if (closes.length < 2 || close <= closes[closes.length - 2]) return []; // no bounce yet
  let high = 0n;
  for (const c of closes.slice(-HIGH_LOOKBACK)) if (c > high) high = c;
  if (close * BPS > high * (BPS - DIP_BPS)) return []; // not dipped enough off the trailing high
  const sma = smaSum / BigInt(SMA_LOOKBACK);
  if (close * BPS < sma * (BPS - SMA_GATE_BPS)) return []; // trend filter
  if (state.cash < MIN_CASH) return [];
  tranches = 1;
  const order = buy(state, (state.cash * TRANCHE1_PCT) / 100n);
  return order === null ? [] : [order];
}

await runBars({
  onHello() {
    closes.length = 0;
    smaSum = 0n;
    peak = 0n;
    tranches = 0;
  },
  onBatch(state, batch) {
    const close = state.close(SYMBOL);
    if (close === null || state.warmingUp) return [];
    closes.push(close);
    if (closes.length > SMA_LOOKBACK) smaSum -= closes[closes.length - SMA_LOOKBACK - 1];
    smaSum += close;

    const holding = state.positions.get(SYMBOL);
    if (holding === undefined) {
      peak = 0n;
      tranches = 0;
      return maybeEnter(state, close);
    }
    // We hold a position: maintain the peak, then check the exits.
    if (close > peak) peak = close;
    const entry = avgEntryPrice(state);
    if (entry === null) return [];
    if (close * BPS >= entry * (BPS + TAKE_PROFIT_BPS)) {
      const order = sellAll(state);
      return order === null ? [] : [order];
    }
    if (close * BPS <= entry * (BPS - STOP_LOSS_BPS)) {
      const order = sellAll(state);
      return order === null ? [] : [order];
    }
    if (
      peak * BPS >= entry * (BPS + TRAIL_ARM_BPS)
      && close * BPS <= peak * (BPS - TRAIL_GIVEBACK_BPS)
    ) {
      const order = sellAll(state);
      return order === null ? [] : [order];
    }
    // Scale in once if the dip deepened after the first buy.
    if (
      tranches < 2
      && state.cash >= MIN_CASH
      && close * BPS <= entry * (BPS - TRANCHE2_DIP_BPS)
      && state.seq < NO_ENTRY_AFTER_SEQ
    ) {
      tranches += 1;
      const order = buy(state, (state.cash * TRANCHE2_PCT) / 100n);
      return order === null ? [] : [order];
    }
    return [];
  },
});
