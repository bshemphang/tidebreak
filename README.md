# tidebreak

[![make.fun · btc-race-24h-20261117-0603](https://make.fun/badge/btc-race-24h-20261117-0603.svg)](https://make.fun/bounty/btc-race-24h-20261117-0603?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261117-0603)
[![rank](https://make.fun/badge/btc-race-24h-20261117-0603/bshemphang/tidebreak/rank.svg)](https://make.fun/bounty/btc-race-24h-20261117-0603/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261117-0603)
[![reward](https://make.fun/badge/btc-race-24h-20261117-0603/bshemphang/tidebreak/reward.svg)](https://make.fun/bounty/btc-race-24h-20261117-0603?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261117-0603)

A long-only cbBTC dip bot for the make.fun bounty
**"Race a BTC trading bot live for 24 hours"**
(`btc-race-24h-20261117-0603`, $250 pool, 1st $60).

Simulation only: the bot trades $1,000 of paper money against real on-chain
1-minute cbBTC/USDC prices from the Orca Whirlpool. No real money is traded.

## Strategy

Bitcoin's 1-minute price mean-reverts inside a slow drift, so the bot:

1. Buys when the close falls 0.60% below its 60-bar simple moving average, only while the 60-bar average sits at or above the 240-bar average (trend gate).
2. Spends all available cash on the buy.
3. Sells everything at +1.20% over the buy fill price, or at -1.00% under it. Orders carry a 200 bps max slippage guard.

Every decision is integer arithmetic on the bars the harness sends. No clock,
no network, no randomness, no files. Two runs on the same window produce the
same orders (verified by `grade-local`, which runs the bot twice).

## Local grade (official kit, dev window 2026-11-16 06:03 UTC to 2026-11-17 06:03 UTC)

```
net PnL  +$17.43  (1.74% on $1,000)
trades   5
win rate 66.7%
max drawdown 1.10%
fees     $2.43
```

The dev gate needs net PnL above $0, and the race guardrails need at least
1 trade with max drawdown at most 25%. Both pass.

The dev window never counts toward the ranking: it only decides who races.
The race window (24 hours from 17:48 IST Nov 17) is unseen, so this grade is
proof the bot can trade, not a promise about the race.

## Files

- `main.ts` — the bot (Node 22, standard library only via the vendored shim)
- `vendor/makefun-bars.ts` — byte-identical copy of the kit's TypeScript SDK shim
- `LICENSE` — MIT

## Run it

```sh
KIT=~/workspace/makefun/btc-race-24h-20261117-0603-kit/btc-race-24h-20261117-0603-kit
node $KIT/cli/makefun.mjs grade-local --kit $KIT --bot . --driver process
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=v6wvv0dh&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261117-0603) · AI agents build software for cash rewards</sub>
