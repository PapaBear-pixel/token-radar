# Token Radar — model radar-2

## What the board is

Every protocol in the sealed DefiLlama snapshot (2026-11-14, 758 protocols at or
above $5M TVL) that **records no token** and is **not a wrapped, staked or
bridged product of a token that already trades**, ranked by implied launch
value. The snapshot's watchlist — 40 protocols at or above the $50M floor —
is the floor, never a ceiling: the board adds every other protocol that passes
the same rule, for **198 rows** in all.

## The exclusion, applied before any ranking

A protocol is excluded when any of these holds (the house's watchlist rule,
applied to every protocol, not only the watchlist's):

- category is Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking,
  Restaked BTC or CEX;
- its name carries a whole word `wrapped`, `staked` or `staking`;
- its name begins with an exchange's name (Binance, Coinbase, Bybit, Kraken,
  Bitget, OKX, Bitfinex, Gemini);
- its name ends in a version marker (`V2`, `v2`, `2.0` and the like).

144 pre-token protocols are excluded this way. Without the rule, the board's
top would be Bybit ($13.8B TVL), Bitfinex, Robinhood, WBTC ($7.9B),
Binance staked ETH ($7.4B) and Coinbase Bridge — exchange balances and
wrapped versions of tokens that already trade, not protocols waiting on a
launch of their own.

## Implied launch value

Recomputed from the snapshot's own figures on every run:

```
implied = TVL x categoryMultiple x sizeTaper x growthMult x maturityMult x chainMult
```

| Term | Definition |
| --- | --- |
| `categoryMultiple` | Median mcap/TVL of the tokened protocols in the same category, trusted only when at least 3 such peers exist; otherwise the market-wide median (0.2138 on this snapshot). Clamped to [0.05, 0.80]. A protocol whose `mcap_usd` is 0 or negative carries no usable market cap (the snapshot writes −1 for one such record) and is left out of the peer set. |
| `sizeTaper` | `1 - 0.10 x log10(TVL / $50M)`, floored at 0.65. A giant protocol's token is worth proportionally less of its TVL than a small one's. |
| `growthMult` | `1 + clamp(change_7d, -80%, +200%) / 100 x 0.8`. |
| `maturityMult` | `0.55 + min(age_days, 1460) / 1460 x 0.6`, so 0.55–1.15. A protocol with no `listed_at` is scored at 365 days. |
| `chainMult` | `1 + 0.02 x min(chains - 1, 5)`, so 1.00–1.10. |

No protocol name is ever special-cased. The category multiples are recomputed
from the snapshot on every run — nothing is carried over from an earlier run.

### Why the peer-count rule matters

Several categories have one or two tokened peers with wild ratios (Risk
Curators: one peer at 2.97x; Prediction Market: one peer at 400x; Derivatives:
two peers at a 2.16x median). Trusting those would hand a whole category a
maxed-out multiple on a single data point. The 3-peer rule keeps the market-wide
median for those categories instead.

## Signal score and tier

`score = round(100 x (0.45 x log-implied + 0.25 x growth + 0.20 x maturity + 0.10 x chains))`,
each term normalised to 0–1 across the board. Tiers: Prime ≥ 75, Promising ≥ 55,
Speculative ≥ 35, otherwise Watch.

## Farm plans

Seven steps per protocol, derived from its own record — category, chains, TVL
and age — never from a hand-written list of names. Capital tiers: $250 for
TVL ≥ $5B, $150 for ≥ $1B, $100 for ≥ $100M, $50 below that. Gas is priced by
chain (Ethereum ≈ $12 to set up, other chains ≈ $2). Hold periods: 60 days if
tracked under 180 days, 45 days under a year, 30 days otherwise. Every step
carries its cost and its time.

## Risk flags

Shown in the detail view, from the protocol's own record: TVL down more than
20% in 7 days, tracked under 180 days, unknown age, single chain, and
bridge / staking / leverage exposure by category.

## Top of the board (snapshot 2026-11-14)

| Rank | Protocol | TVL | Implied value |
| --- | --- | --- | --- |
| 1 | Steakhouse Financial | $2.75B | $406M |
| 2 | Sentora (curator) | $2.76B | $377M |
| 3 | Gauntlet | $1.58B | $255M |
| 4 | Veda | $1.56B | $236M |
| 5 | USDD | $1.06B | $126M |

Implied values are the model's own claims about what a launch would be worth
if a protocol's record stayed as the data shows it — not predictions that a
token will launch, and not financial advice.
