# Snap & Track Shortcuts

`unsigned/` holds the source of the Shortcuts the app hands out from `public/`:

| File | Shortcut | Calls |
|---|---|---|
| `snap-track-health.shortcut` | Sync to Snap & Track | `POST /api/health/sync` |
| `log-a-meal.shortcut` | Log a Meal (Siri) | `POST /api/log` |
| `snap-a-meal.shortcut` | Snap a Meal | opens `/?snap=1` |

They point at the Cloud Run address `https://snap-track-597377656475.asia-south1.run.app`.
The sync key is asked when the Shortcut is added; no key is in these files.
`public/sleep-details.shortcut` calls no server, so it has no copy here.

iPhone only imports signed files, and only a Mac can sign. After changing a file in `unsigned/`,
run `bash shortcuts/sign.sh` on a Mac, then commit `public/*.shortcut`.
