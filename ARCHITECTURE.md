# Krikbuzz Live architecture

[Setup and API reference](README.md) · [Recovery protocol](#reconnecting-without-losing-a-ball) · [Data model](#data-model) · [Capacity](#what-changes-at-100000-fans)

The system has one continuously simulated match, `demo`. Every fan should see the same committed outcome, even if two API processes are running, commentary is late or a phone switches networks. Three choices make this possible.

- MongoDB stores an ordered delivery log and the current scoreboard together.
- Each Node process owns its connected sockets. Redis helps those processes exchange events.
- Gemini chooses among facts the server has already computed. The simulator never waits for the model.

## System overview

```mermaid
flowchart TD
    Fan["Vercel · React client and service worker"] -->|HTTPS and WSS| Edge["Render API and WebSocket endpoint"]
    Edge --> A["Express and ws · A"]
    Edge --> B["Express and ws · B"]
    A <--> R["Redis events and quotas"]
    B <--> R
    A <--> DB[("MongoDB replica set")]
    B <--> DB
    Owner["Simulator leader on A or B"] -->|Delivery transaction| DB
    Owner -->|After commit| Hub["Local relay and Redis publication"]
    Hub --> R
    DB --> Jobs["Commentary, recap and wicket workers"]
    Jobs --> Model["Gemini"]
    Jobs --> Push["Browser push service"]
    Push --> Fan
```

The submitted setup uses a single Render service. The diagram shows the two-process configuration tested locally. Each node runs [server.js](server/server.js) and can accept HTTP and WebSocket traffic. A single node works without Redis. In a cluster, both nodes share a database, Redis namespace, JWT signing secret and optional VAPID keys. The elected leader is a role held by a running Node process. The diagram separates its responsibilities for clarity.

| Responsibility | Start reading here |
| --- | --- |
| HTTP routes and optional static production build | [app.js](server/app.js), [match routes](server/routes/match.routes.js) |
| Simulation, transactions and rules | [clock](server/services/clusterClock.js), [delivery transaction](server/services/match.service.js), [engine](server/services/matchEngine.service.js) |
| WebSocket replay and peer coordination | [socket hub](server/services/websocket.service.js), [history cursor](server/services/matchStream.js), [Redis relay](server/services/redisHub.js) |
| Client reconciliation | [useMatch](client/src/useMatch.js), [score updates](client/src/score.js) |
| Prediction race and settlement | [prediction service](server/services/prediction.service.js), [rules](server/services/predictionRules.js) |
| Browser persistence and notifications | [offline storage](client/src/offline.js), [worker template](client/sw-template.js), [push jobs](server/services/wicketPush.js) |

## One delivery from clock to phone

1. **Claim the tick.** The clock uses a renewable MongoDB lease for `demo`. A candidate checks the owner, expiry and due time against MongoDB server time inside the delivery transaction. A stale leader cannot use an expired lease to commit an automatic delivery.
2. **Compute the outcome.** The engine reads the match. If the previous game finished, it advances the cycle and resets playing state. One random draw is captured outside the transaction callback so a retry reuses it.
3. **Commit the score.** The update checks the previous `lastSeq`, writes the new match state, inserts the ball, settles eligible predictions and queues any recap or wicket work. The transaction uses majority write concern. A failed write leaves no half-updated scoreboard.
4. **Publish.** After commit the local relay forwards the ball to the room and sends the event through Redis. Peer processes forward it to their own fans. Leaderboard updates are separate events. An authenticated admin simulation explicitly requests an additional delivery.
5. **Enrich.** Commentary is processed asynchronously and merged by sequence. The UI can render the ball before the sentence arrives.

### Scorekeeping example

At 41/1 after 5.5 overs there have been 35 legal balls. A wide gives 42/1, leaves the display at 5.5 and increments the delivery sequence. A legal single makes it 43/1 after 6.0. The run rate is now `43 × 6 / 36 = 7.17` rounded to two decimals. Treating 5.5 as a decimal number of overs would give the wrong answer.

`seq` increases on every delivery across cycles. `cycle` identifies one game in the loop. `innings` and `over` identify a prediction window within that game. These identifiers serve different purposes.

## Reconnecting without losing a ball

A fresh page fetches the current match and connects with its `lastSeq`. A disconnected page keeps the last contiguous sequence it actually applied. Suppose that cursor is 120 and the database has reached 123.

```mermaid
sequenceDiagram
    participant C as Browser
    participant H as Socket hub
    participant D as MongoDB
    participant L as Live relay
    C->>H: Connect with since=120
    H->>H: Join room in replay mode
    H->>D: Read lastSeq
    D-->>H: 123
    H->>D: Read 120 < seq <= 123 in order
    L-->>H: Ball 124 arrives during replay
    H->>H: Buffer 124
    D-->>H: Balls 121, 122, 123
    H-->>C: Send 121, 122, 123
    H-->>C: Flush 124
    H->>H: Switch to live mode
    L-->>H: Ball 125
    H-->>C: Send 125
```

Joining before reading the upper bound closes the race between history and live traffic. A delivery can appear in both sources. Sequence checks remove duplicates. The server uses a sorted MongoDB cursor with batches of 250 and verifies it reached the upper bound before draining the buffer.

- **Duplicate or stale ball** — The browser ignores `seq <= cursor`.
- **Gap** — If the next sequence exceeds `cursor + 1`, the browser closes the socket and reconnects from the unchanged cursor.
- **Invalid cursor** — A sequence ahead of the database causes a policy close. The browser clears the cursor on code 1008 and loads a fresh snapshot.
- **Slow reader** — The hub bounds outgoing buffers at 1 MiB and pending replay entries at 500. Slow connections can be disconnected and resume later.
- **Auxiliary events** — Chat, leaderboard, commentary and recap events never advance the ball cursor. On recovery the client refreshes supporting data separately.

Redis Pub/Sub has no durable event history. Each relay checks the demo sequence against MongoDB every 450 ms and can fetch missing deliveries. This also covers a process dying after commit but before publication. Auxiliary events can remain stale until the next refresh. The polling interval alone cannot guarantee end-to-end latency during outages.

## Data model

| Record | Identity or index | State and purpose |
| --- | --- | --- |
| User | Unique email | Display name, bcrypt hash and role. Authentication middleware resolves the user before privileged operations. |
| Match | Unique `matchId` | Current cycle, last sequence, innings, player IDs, legal balls, runs, wickets, player statistics and completed innings. Optimizes initial page loads. |
| Ball | Unique `(matchId, seq)` | Cycle, innings, over, delivery, batter, bowler, outcome, extras, legal flag, post-ball score and commentary state. Supports ordered replay. |
| Prediction | Unique `(matchId, cycle, innings, over, userId)` | Bucket, actual outcome, points, scored and voided flags. Prevents duplicate picks across tabs and servers. |
| ChatMessage | Match and cycle ordered by time | Author and approved text. History returns the latest 50 in chronological order. |
| Innings recap | Unique `(matchId, cycle, innings)` | Captured facts and options, then selected summary, source and highlights. |
| simulationClocks | Match identifier | Lease owner, expiry and next due time for automatic delivery. |
| WicketDevice and DemoWicket | Browser endpoint and wicket sequence respectively | Push subscription keys and short-lived work for committed wickets. Treat subscription data as private. |
| Redis | Namespaced channel and quota keys | Transient broadcasts and expiring sorted sets for sliding windows. |

### Why store both the match and its balls?

Replaying every historical delivery for a new viewer becomes expensive as the demo loops. The match snapshot gives a bounded starting point. The log answers historical questions and repairs missing ranges. This costs extra writes and storage and requires transaction support to keep both views consistent.

## Predictions and the first-ball race

The client reads the next target. The server recalculates eligibility in the write transaction. Once any delivery has started an over, even a wide, the current over is locked. The optional cycle field lets the client reject a stale target from a previous game.

Suppose two tabs predict over 7 just as its first ball arrives. The prediction transaction increments the match version, forcing a write conflict with a concurrent delivery update. If the delivery wins, a retried prediction sees a closed window. If a prediction wins, the compound unique index still prevents the second tab from duplicating it.

For an eight-run over the actual bucket is `6-10`. A matching pick earns 10 and either neighbor earns 3. For an over worth 12, a `0-5` pick earns 0. Settlement updates pending rows in the delivery transaction. An innings ending mid-over settles the played over and voids later unplayed targets. Rankings sort by points, then exact picks, then user ID for a stable tie-break.

## AI boundaries

| Path | Model authority | Failure behavior |
| --- | --- | --- |
| [Commentary](server/services/commentary.service.js) | Select one of three strings derived from that ball, using a zero-based index. | Invalid selection or timeout uses the first factual line. No delay to ball publication. |
| [Ask](server/services/ask.service.js) and [history](server/services/history.service.js) | Known patterns use direct calculations. For other supported questions the model can select a key in a computed fact map. | Unavailable facts and unknown keys return a refusal. A valid but irrelevant key can still answer the wrong question. |
| [Recaps](server/services/recap.service.js) | Pick one lead and three distinct highlights from the completed innings. | Invalid or missing choices use local selections. |
| [Moderation](server/services/gemini.service.js) | Classify a message as ALLOW or BLOCK before storage. | A blocked message receives 422. During an outage a local classifier checks familiar messages. Uncertain text returns 503. |

For **Who is bowling right now?**, the server resolves `currentBowlerId` against the current innings bowling stats. The last ball's bowler can be different immediately after an over. For **What happened on ball 0.1?**, the history service uses stored delivery data. The server controls the numbers in both answers.

### How Gemini capacity is shared

[AI budget](server/services/aiBudget.js) reserves each attempt before dispatch. One Redis script checks both the rolling minute and the task-specific 24-hour counter using Redis time. The minute ceiling is 12 requests. Chat, Ask, recaps and commentary have separate daily maxima of 250, 80, 96 and 24. Counters are process-local in standalone mode. The limiter is a best-effort application budget. A provider rejection overrides it. HTTP 429 creates a shared pause of at least five minutes.

The commentary worker keeps just the selected style index per event type in memory. For example, two fours by different players can use the same wording pattern. Each uses its own batter, bowler and score. No previous sentence is copied. The cache expires after 24 hours and errors delay retries for that event. The trade-off is less variety in return for preserving capacity for interactive features. Local templates continue during outages.

[Local moderation](server/services/localModeration.js) normalizes input and rejects explicit abuse and spam before Gemini. Provider blocks and safety refusals are final. On an error or invalid verdict, a small multinomial Naive Bayes classifier trained on synthetic examples can approve familiar English and transliterated cricket phrases. Vocabulary checks limit what can pass. It can misclassify context and refuse benign unfamiliar language. Uncertain requests never reach storage or WebSocket publication.

### Identity and quotas

Public signup accepts name, email and password. The server assigns the fan role. Bearer tokens reside in browser session storage. Protecting the client against script injection matters because scripts on that origin can access the token. Admin creation is an explicit seed operation.

Chat allows five attempts per fan in ten seconds. Ask allows ten per IP per minute. The limiter runs before moderation, so rejected attempts count. A single process uses an in-memory window. Redis mode uses an atomic script and the Redis clock across instances. A failed shared quota check returns 503. Behind a reverse proxy, verify how Express obtains the client IP before relying on per-IP quotas. An unconfigured proxy can group many fans under one address.

## Offline and notification behavior

The Vite build generates a versioned service worker and shell asset list. The browser stores a separate public match snapshot, up to six recent deliveries and a save time in local storage. The offline view can display stale data with a timestamp. Authenticated API responses and chat are excluded from the shell cache. Browser storage can be cleared or unavailable, so first-time offline visitors have no saved match.

A fresh socket wicket can trigger an in-page banner only with a signed-in fan, explicit session consent, a verified subscription and browser permission. Push records are scoped to the fan and expire with the registering token. Legacy devices without expiry are excluded from delivery. Sign-out stops the banner immediately and attempts both local and server unsubscription. Web Push is a separate path through a stored subscription, VAPID-authenticated request and browser service worker. A push provider's acceptance confirms only the handoff. Permissions, device settings and worker failures can still prevent display. A worker crash after claiming a job can lose that alert.

## What changes at 100,000 fans?

At one 1 KB message every 2.5 seconds, 100,000 clients need roughly **40 MB/s of aggregate payload**, about 320 Mb/s before TLS, framing, commentary or chat. Every broadcast also produces a burst of roughly 100 MB. A local 50-client test cannot predict that burst's tail latency.

| Pressure point | What to measure | Next change |
| --- | --- | --- |
| Socket fan-out | Event-loop delay, buffered bytes, disconnects and p99 receipt time | Separate socket gateways from simulation and distribute connections across healthy nodes. |
| Reconnect burst | Concurrent cursors, replay lag and database reads | Cache immutable recent ranges and stagger reconnects with jitter. Keep MongoDB for older history. |
| Over boundary | Match write conflicts, prediction retries and transaction duration | Benchmark the shared match write first. Consider a separate authoritative window per over with equivalent lock guarantees. |
| AI and chat | Model latency, quota errors, pending commentary and rejected messages | Budget model calls, isolate worker capacity and keep moderation failure explicit. |
| Long-running demo | Ball collection growth, index size and recovery duration | Partition historical data while preserving the required sequence replay contract. |

## Operational checks

1. Verify `/api/health`, then `/api/ready`. Readiness checks database and configured Redis connectivity. It does not test model availability or confirm score progression.
2. Sample `/api/matches/demo` twice. Verify the cursor advances and only one process reports simulator leadership in steady state.
3. Run the cluster test with synchronized clocks. Record the maximum delivery age, arrival spread, cadence and replay result.
4. In a staging environment stop the leader and watch the peer take over. Inspect sequences for gaps and duplicates. A leadership transition can temporarily increase the interval.
5. Test guest access in incognito, then test device push separately in a regular profile. Review the [test commands](README.md#testing) before running any write-enabled checks.
