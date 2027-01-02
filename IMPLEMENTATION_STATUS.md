# AlgoArena implementation

Local verification on 27 December 2026

## Completed
Repository inspection and PRD review. Initialized the empty workspace.
Built the Next.js duel, lobby, results and moderation interfaces, NestJS API, Prisma schema and migration, isolated queue worker and Judge0 client. Local PostgreSQL and Redis started. Seeded 20 versioned DSA problems with 160 checks. Implemented transactional joining, rating ledger, submission ordering, adjudication, requeueing, rematches and reconnection snapshots.

The public pages, matchmaking, guest access, friends, tournaments, profiles and history are implemented. Guest sign-in preserves the selected mode, difficulty and time limit. The lobby displays judge availability and blocks readiness while grading is offline.

## Local startup

For a new checkout use Node 22, npm and Docker Compose. Run `npm ci` followed by `npm run setup` from the repository root. Setup creates local secrets only when `api/.env` is absent, starts the data services, installs dependencies, builds the API, migrates and seeds.

On subsequent starts, open Docker Desktop and run `npm run dev:api` from the repository root. It starts PostgreSQL and Redis, waits for both health checks and launches the API. Run `npm --prefix web run dev` in a second terminal. Open [AlgoArena](http://localhost:3000) and check [API health](http://localhost:4000/v1/health). Use localhost for the web origin to match the local API settings. If the API responds with `worker_unavailable`, follow the [Judge0 startup guide](ops/judge0/README.md) to start the grading services and worker.

## Local verification and remaining work

- PostgreSQL and Redis responded on their Compose ports. The local database has no pending migrations and the seed checked 20 problems. Match snapshots now use the database clock for problem visibility and the player timer.
- Clerk returned HTTP 404 on frontend key discovery and backend account checks. Verify the active Clerk instance, its matching development keys and the configured admin ID. Guest sessions can continue after a three-second wait if Clerk fails to load. Verified account access still requires Clerk.
- Gemini confirmed that the configured model supports content generation. A live coaching review with user consent remains untested.
- Local grading is enabled through a loopback-only TLS proxy. The application worker and live sandbox passed authentication, network restrictions, resource limits, C++, Python, failure handling and private-room queue verification. See the [local startup and verification guide](ops/judge0/README.md). The Docker Desktop execution worker is privileged. Keep this setup local and use dedicated compute for any public deployment.
- No staging or production target is linked. Review deployment access, staging data services and provider configuration before release.

## Tests
Both production builds passed. The full Node suite passed 51 checks with local PostgreSQL and Redis enabled, including matchmaking, moderation, rating races, queue retries and coaching consent, privacy and deletion. Gemini and Judge0 responses were simulated in the Node suite. The separate live Judge0 suite used trusted fixtures. The earlier offline reference run checked all 160 Python results.

For the full service suite use `npm run check` with `TEST_DATABASE_URL` pointing to the migrated local `arena_engine_test` database, `REDIS_URL` on local Redis database 11 and `JUDGE_TEST_REDIS_URL` on database 12. The [worker guide](api/src/judge/README.md) describes the test isolation requirements.

All four Playwright tests passed against local production builds in Chrome. In PowerShell, set `$env:LOCAL_ARENA_TEST='1'` and run `npm run e2e` with both servers running. Tests cover mobile navigation, unavailable Clerk scripts, guest settings, live lobby updates, editor persistence, concession and rematch. The duel fixture starts from an active match and does not run or grade submitted code.

## Deployment
No environments linked yet.
