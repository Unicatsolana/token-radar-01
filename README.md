# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Unicatsolana/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Unicatsolana/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar is a program (main.ts, Node 22 standard library only, no network) that reads the sealed DefiLlama snapshot and ranks 198 pre-token protocols by implied value, covering all 40 watchlist protocols. It writes board.json plus a dashboard with a detail view, 7-step farm plans and a filter, and a dossier.json. Runs are deterministic: the same snapshot always writes the same bytes.

## Run it

```sh
node main.ts --input <snapshot.json|directory> --output <dir>
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=e576rhpe&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
