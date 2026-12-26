# Krikbuzz Live

Follow a simulated India–Australia T20 on your phone. Watch the score change ball by ball, predict the next over, ask who is bowling and compare your picks with other fans. If the connection drops, the match keeps moving and the browser catches up when it reconnects.

**Demo match** `demo` · **Default interval** 2.5 seconds · 

[Quick start](#quick-start) · [Test logins](#test-logins) · [Features](#feature-status) · [API](#api-contract) · [Tests](#testing) · [AI usage log](#ai-usage-log) · [Architecture](ARCHITECTURE.md)

## Try the match in two minutes

1. Open the app as a guest. Compare the current over with the delivery feed. A wide adds a run without advancing the legal ball count.
2. Ask **Who is bowling right now?** Check the name against the active bowler. Then ask **Who will win tomorrow?** The app should decline the prediction.
3. Create a fan account, pick a bucket for the next available over and watch the leaderboard after settlement. Open a second tab to watch moderated messages arrive.
4. After the production build has loaded online, take the browser offline and reload. Look for the saved score and its timestamp. Reconnect and check that the sequence advances.

## Quick start

Use Node.js 24 with npm and a MongoDB replica set, such as an Atlas development cluster. A standalone MongoDB process cannot run the delivery transactions. Use a dedicated database. The simulator starts writing as soon as the server starts.

### 1. Install both packages

Run these commands from the folder containing this README. They work in PowerShell and Bash.

```sh
npm ci --prefix server
npm ci --prefix client
```

Copy [server/.env.example](server/.env.example) to `server/.env` once. Preserve an existing private file. In PowerShell use the following command.

```powershell
if (!(Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
```

In Bash use `cp -n server/.env.example server/.env`. Generate a signing secret locally and paste the output into the private file only.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

### 2. Configure the server

| Variable | How to set it |
| --- | --- |
| `MONGO_URI` | Replace the example with a transaction-capable connection string including the database name. Allow the server's network address in Atlas. |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Use the generated secret across all instances. Default token lifetime is seven days. |
| `PORT`, `CLIENT_URL` | Local API port 5000 and the exact client origin, including scheme and port. Use the public HTTPS origin after deployment. |
| `SERVE_CLIENT` | Keep false during Vite development. Set true to serve the production build from Express. |
| `BALL_INTERVAL_MS` | 2500 by default. Keep enough margin below the three-second limit for database and scheduling latency. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Set a private key and an available model for Gemini features. Without a working provider, ordinary chat returns 503. |
| `REDIS_URL`, `REDIS_PREFIX`, `REQUIRE_REDIS` | Leave URL empty and require flag false for one local server. Share the URL and prefix and set the flag true for multiple servers. |
| `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Optional Web Push settings. Use one stable key pair across deployments. |
| `PUSH_DEBUG`, `DNS_SERVERS` | Enable push diagnostics temporarily. Leave the DNS override unset unless required by your network. |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Only used to create a private administrator. Remove after seeding. |

**Client configuration** requires no file in the standard setup. Vite proxies `/api` and `/ws` to port 5000 locally. A production build defaults to the page's origin. For a separate API host, set only `VITE_API_ORIGIN` in [client/.env.example](client/.env.example)'s local copy `client/.env` before building. Use an origin without `/api`. All Vite client variables are public.

### 3. Start development

In one terminal run `npm start --prefix server`. In another run `npm run dev --prefix client`. Open the Vite URL, usually [localhost:5173](http://localhost:5173).

Check [health](http://localhost:5000/api/health) for `{"status":"ok"}` and [readiness](http://localhost:5000/api/ready) for the database and Redis state. Check [the demo snapshot](http://localhost:5000/api/matches/demo) twice a few seconds apart. Its `match.lastSeq` should increase.

### 4. Run the production build locally

Stop the development server processes. Set `SERVE_CLIENT=true` and `CLIENT_URL=http://localhost:5000` in the private server file.

```sh
npm run build --prefix client
npm start --prefix server
```

Open [localhost:5000](http://localhost:5000). Express now serves the React app, service worker, REST API and WebSocket upgrade on one port. Rebuild after changing the client. To return to development, restore the two development settings.

## Test logins

| Role | How to evaluate |
| --- | --- |
| Guest | Open a private window. The public score, feed, Ask and leaderboard require no account. |
| Fan | Choose **Sign in → New here? Create account**. Use a unique address such as `review-42@example.com`, a name and your own password of at least eight characters and at most 72 UTF-8 bytes. Sign out and sign back in with those details. |
| Admin | On an isolated database, configure the three seed variables with a new email and run `npm run seed:admin --prefix server`. Log in through the same API to test simulation. Public signup cannot assign admin. |

No shared account is preloaded. For judges requiring an existing login, create a dedicated fan on the deployed database and share its credentials through the private submission channel.

## Feature status

| Area | Implementation and limits |
| --- | --- |
| Authentication | bcrypt password hashes, signed bearer tokens and server-side role checks. |
| Score and replay | Persistent delivery log, legal-ball overs, run rate, batter and bowler tables, ordered WebSocket recovery across demo restarts. |
| Predictions | One entry per fan per target. A first-ball wide closes the window. Exact bucket earns 10, adjacent 3 and the remaining bucket 0. |
| Community | Live chat, recent history, five attempts per ten seconds per fan, AI moderation and HTTP 422 for blocked text. |
| Ask the match | Current players, score, partnerships, boundaries, overs and stored history. Some questions need completed overs or a chase. |
| Commentary and recaps | Asynchronous selection of factual commentary and an innings summary with three highlights. Local fallback during model failure. |
| Multi-instance | Redis broadcasts and shared quotas tested with two local Node processes. |
| Offline PWA | Cached application shell and timestamped public score. A first online visit is required. |
| Wicket alerts | In-page banner and optional browser Web Push. Physical device delivery is unverified. |

### Wicket alerts

For a new installation with no VAPID settings, run `node scripts/setupPush.js contact@example.com` inside `server/` with your own contact address, then restart. Existing installations should reuse their keys. Use the production build on localhost or HTTPS in a regular browser profile. Sign in, enable alerts, allow notifications and select **Test notifications**. Check the operating system's notification settings too.

The contact email identifies the application to push services. No email is sent. A log with `accepted: 1` means one provider accepted a push request. Actual display requires a working subscription, service worker and device permissions.

## API contract

Send JSON with `Content-Type: application/json`. For protected routes send `Authorization: Bearer <token>`. Replace `:id` with `demo`.

| Method and path | Access | Request or response |
| --- | --- | --- |
| `GET /api/health` | Public | `{"status":"ok"}` |
| `POST /api/auth/signup` | Public | `{email,password,name}` → `{token,user}` |
| `POST /api/auth/login` | Public | `{email,password}` → `{token,user}` |
| `GET /api/matches` | Public | `{matches}` |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{balls}` after the supplied sequence, ascending |
| `GET /api/matches/:id/leaderboard` | Public | `{leaderboard}` for the current cycle |
| `POST /api/matches/:id/predictions` | Fan or admin | `{innings,over,bucket}` with `0-5`, `6-10` or `11+` |
| `POST /api/matches/:id/chat` | Fan or admin | `{text}` of 1–300 characters |
| `POST /api/matches/:id/ask` | Public | `{question}` → `{answer}` |
| `POST /api/matches/:id/simulate` | Admin | Advance by one delivery |
| `/ws?matchId=<id>&since=<seq>` | Public WebSocket | Each delivery has `type: "ball"` and an increasing integer `seq` |

Additional GET routes include `/api/auth/me` with a token, `/api/ready`, the snapshot at `/api/matches/demo` and its `/scorecard`, `/predictions/target`, `/chat` and `/recaps` suffixes. Always read the prediction target before submission.

Try this in the browser console on the running app with the default same-origin configuration.

```js
const { match } = await fetch('/api/matches/demo').then(r => r.json())
const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
const socket = new WebSocket(protocol + '://' + location.host + '/ws?matchId=demo&since=' + match.lastSeq)
socket.onmessage = ({ data }) => {
  const event = JSON.parse(data)
  if (event.type === 'ball') console.log(event.seq, event.score)
}
// Run socket.close() when finished.
```

## Testing

Run the following from the repository root.

```sh
npm test --prefix server
npm run build --prefix client
```

The first command runs cricket arithmetic followed by the eleven checks in `runChecks21.js`. For integration tests, change into `server/` and use a disposable database.

| Command inside server | Purpose |
| --- | --- |
| `node scripts/testContract21.js` | Read-only API checks against a running server. Set `BASE_URL` to test a deployed origin. |
| `node scripts/testContract21.js --write` | Creates test accounts and predictions. Add `--ai` for live moderation or `--admin` with private `TEST_ADMIN_TOKEN` to advance the match. |
| `node scripts/testPredictionDB.js` | Tests concurrent predictions and settlement on a replica set. |
| `node scripts/testRedisQuota.js` | Tests Pub/Sub and shared quotas with `REDIS_URL`. |
| `node scripts/testCluster.js` | Measures 50 clients over five balls and reconnects on the peer. Defaults to ports 5000 and 5001. Override `NODE_A` and `NODE_B` with HTTP origins. |

For two instances, run `docker compose -f compose.redis.yml up -d` inside `server/`, set `REDIS_URL=redis://127.0.0.1:6379` and `REQUIRE_REDIS=true`, then start both processes with the same database and secrets. In separate PowerShell terminals inside `server/` use `npm start` and `$env:PORT=5001; npm start`. In Bash use `PORT=5001 npm start` for the second process.

### Browser tests

Python is only used for automated checks. Build the client and keep `npm run preview --prefix client` running at [127.0.0.1:4181](http://127.0.0.1:4181). In another terminal at the root, use a Python virtual environment and run the commands below.

```sh
python -m pip install -r requirements-dev.txt
python -m playwright install chromium
python smoke18.py
python offline20.py
```

- [smoke18.py](smoke18.py) intercepts HTTP and WebSocket traffic with fixtures. It exercises sign-in, predictions, chat, Ask, recaps, replay and wicket banners at 320, 390 and 1280 pixels.
- [offline20.py](offline20.py) needs the real API and simulator on port 5000. It reloads offline, checks the saved scorecard and cache boundaries, then restores connectivity at 360 and 1280 pixels. Set `PREVIEW_URL` to target another production build.

**Local benchmark** — Two processes on one machine with MongoDB and Redis served 250 ball messages to 50 clients. Across two runs the slowest receipts were 8 ms and 14 ms after creation. The maximum observed ball creation gap was 2520 ms. Cross-instance replay passed. Repeat against the public host with synchronized clocks before claiming live latency.

## AI usage log

| Use | Input and decision | Validation |
| --- | --- | --- |
| Development assistance | ChatGPT and Codex assisted with implementation, debugging, test scenarios, documentation and deployment preparation. | Automated checks cover deterministic behavior, browser flows and two-server recovery. Live services need separate validation. |
| Gemini commentary | One stored delivery and three server-formatted sentences. The model chooses an index. | Only indices 0–2 are accepted. A timeout uses a factual fallback. |
| Gemini Ask | Known questions use direct lookups. Other questions can be matched to a server-built fact key. | Only an existing key can select answer text. Missing facts and invalid responses produce a refusal. |
| Gemini moderation | The submitted chat text is classified before persistence. | ALLOW saves, BLOCK or a safety rejection returns 422, and unavailable moderation returns 503. |
| Gemini recaps | Completed innings facts supply candidate summaries and highlights. | The server validates selections and can build a local recap. |

Questions and chat may be sent to the configured AI provider. Avoid entering personal or sensitive data. Live Gemini responses and physical push delivery were outside the local benchmark.

## Deployment

Use one continuously running Node web service with WebSocket upgrades and HTTPS. Configure secrets in the host dashboard. Leave the root directory at the repository root and let the host supply `PORT`.

- **Build** — `npm ci --prefix server && npm ci --prefix client --include=dev && npm run build --prefix client`
- **Start** — `npm start --prefix server`
- **Settings** — `NODE_ENV=production`, `SERVE_CLIENT=true`, `CLIENT_URL` set to the public origin, plus the database, JWT, Gemini and optional Redis and VAPID values above.
- **Health check** — `/api/ready`. Verify the UI, `/api/health` and live WebSocket separately in an incognito window.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the replay protocol, transaction boundaries, model safeguards and capacity limits.
