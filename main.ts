// Tidebreak: long-only dip bot for cbBTC 1-minute bars (make.fun btc-race-24h-20261117-0603).
// Strategy: buy a dip below a 60-bar SMA of closes, but only while that SMA is not
// falling; sell at a take-profit or a stop-loss measured from the buy fill price.
// All math is integer (bigint, micro-USDC and integer price units). No clock, no
// randomness, no network, no files outside the repo: two runs on the same bars
// give the same orders.

import { runBars } from "./vendor/makefun-bars.ts";
import type { BarsState, Batch } from "./vendor/makefun-bars.ts";

const SYMBOL = "CBBTC";
const BPS = 10_000n;

// Strategy parameters (basis points).
const SMA_BARS = 60; // reference: simple moving average of the last 60 closes
const SMA_LONG_BARS = 240; // trend reference: the long average the SMA must stay above
const DIP_BPS = 60n; // buy when the close is this far below the SMA
const TAKE_PROFIT_BPS = 120n; // sell when the close is this far above the entry fill
const STOP_LOSS_BPS = 100n; // sell when the close is this far below the entry fill
const SIZE_NUM = 1n; // buy SIZE_NUM / SIZE_DEN of available cash
const SIZE_DEN = 1n;
const MAX_SLIPPAGE_BPS = 200; // bound each fill within 2% of the latest close
const MIN_NOTIONAL = 1_000_000n; // 1 USDC in quote units

// Rolling history of closes (bigint price units), oldest first.
const closes: bigint[] = [];
// Entry fill price of the open position, in price units; null when flat.
let entryPrice: bigint | null = null;

function smaLast(n: number): bigint | null {
  if (closes.length < n) return null;
  let sum = 0n;
  for (let i = closes.length - n; i < closes.length; i++) sum += closes[i]!;
  return sum / BigInt(n);
}

await runBars({
  onBatch(state: BarsState, batch: Batch) {
    // Fold this batch's fills first: a buy fill sets the entry price, a sell fill clears it.
    for (const fill of batch.fills) {
      if (fill.symbol !== SYMBOL || fill.status !== "filled") continue;
      if (fill.side === "buy") entryPrice = BigInt(fill.price);
      if (fill.side === "sell") entryPrice = null;
    }

    const close = state.close(SYMBOL);
    if (close === null) return [];
    closes.push(close);
    if (closes.length > SMA_LONG_BARS + 2) closes.shift();

    const sma = smaLast(SMA_BARS);
    if (sma === null) return [];

    if (state.warmingUp) return [];

    const position = state.positions.get(SYMBOL);
    const qty = position?.qty ?? 0n;

    // Holding: sell at take-profit or stop-loss against the entry fill price.
    if (qty > 0n && entryPrice !== null) {
      const tpTarget = (entryPrice * (BPS + TAKE_PROFIT_BPS)) / BPS;
      const slTarget = (entryPrice * (BPS - STOP_LOSS_BPS)) / BPS;
      if (close >= tpTarget || close <= slTarget) {
        return [{ side: "sell", symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }

    // Holding without a recorded entry price (should not happen): wait, do not trade.
    if (qty > 0n) return [];

    // Flat: only buy a dip, and only while the medium-term average sits at or
    // above the long average (uptrend filter; a pullback inside an uptrend).
    const smaLong = smaLast(SMA_LONG_BARS);
    if (smaLong === null || sma < smaLong) return [];
    if (close * BPS >= sma * (BPS - DIP_BPS)) return [];
    const spend = (state.cash * SIZE_NUM) / SIZE_DEN;
    if (spend < MIN_NOTIONAL) return [];
    const room = state.weightRoom(SYMBOL);
    const notional = spend < room ? spend : room;
    if (notional < MIN_NOTIONAL) return [];
    return [{ side: "buy", symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS }];
  },
});
