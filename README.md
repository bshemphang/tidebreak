# Tidebreak

A long-only cbBTC dip bot for the make.fun bounty
**"Race a BTC trading bot live for 24 hours"**
(`btc-race-24h-20261117-0603`, $250 pool, 1st $60).

Simulation only: the bot trades $1,000 of paper money against real on-chain
1-minute cbBTC/USDC prices from the Orca Whirlpool. No real money is traded.

## Strategy

Bitcoin's 1-minute price mean-reverts inside a slow drift, so the bot:

1. Buys a dip of 1.00% off the trailing 90-bar high, only after the bar
   bounces (close above the previous close) and only while the price sits
   within 0.50% below its 240-bar average.
2. Spends 50% of cash on the first buy, and scales in once more (50% of
   remaining cash) if the price falls a further 0.60% below the entry.
3. Sells everything at +1.20% over the average entry, at -1.00% under it, or
   on a trailing stop (arms at +1.20% from the peak, sells on a 0.40%
   give-back). No new entries in the last 45 bars of the window.

Every full-size round trip pays about 26 bps in fees, slippage and price
impact, so the bot trades rarely and only for moves bigger than that.

## Determinism

All decisions are integer arithmetic on the bars the harness sends. No clock,
no network, no randomness, no files. Two runs on the same window produce the
same orders (verified by `grade-local`, which runs the bot twice).

## Local grade (official kit, dev window 2026-11-16 06:03 UTC to 2026-11-17 06:03 UTC)

```
net PnL  +$15.43  (1.54% on $1,000)
trades   5
win rate 100%
max drawdown 0.72%
fees     $1.01
```

The dev gate needs net PnL above $0, and the race guardrails need at least
1 trade with max drawdown at most 25%. Both pass. For comparison on the same
window: the kit's momentum baseline made +$2.45, buy-and-hold +$1.07, and the
ema-cross, rsi-bollinger and adx-momentum baselines all lost money.

The dev window never counts toward the ranking: it only decides who races.
The race window (24 hours from 17:48 IST Nov 17) is unseen, so this grade is
proof the bot can trade, not a promise about the race.

## Files

- `main.ts` — the bot (Node 22, standard library only via the vendored shim)
- `vendor/makefun-bars.ts` — byte-identical copy of the kit's TypeScript SDK shim
- `LICENSE` — MIT

## Run the local grade

```sh
KIT=~/workspace/makefun/btc-race-24h-20261117-0603-kit/btc-race-24h-20261117-0603-kit
node $KIT/cli/makefun.mjs grade-local --kit $KIT --bot . --driver process
```
