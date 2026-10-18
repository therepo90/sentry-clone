# External example

Uses the **published** [`lighty-errors-client`](https://www.npmjs.com/package/lighty-errors-client) from npm (not the
source in `client/`), the way any other app would.

```bash
./scripts/example-external.sh                                   # against the local app (creates project "example-external")
LIGHTY_URL=https://lighty.example.com ./scripts/example-external.sh   # against a deployed one (API_SECRET in .env must match)
LIGHTY_DSN=https://<key>@lighty.example.com/<project> ./scripts/example-external.sh   # any project, no admin API
```

By hand: `npm install` here, then `LIGHTY_DSN=... node app.mjs` (add `--crash` for an uncaught exception).
