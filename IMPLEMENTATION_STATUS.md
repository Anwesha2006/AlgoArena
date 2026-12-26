# AlgoArena implementation

Target 26 December 2026, 14:30 IST

## Completed
Repository inspection and PRD review. Initialized the empty workspace.
Built the Next.js duel, lobby, results and moderation interfaces, NestJS API, Prisma schema and migration, isolated queue worker and Judge0 client. Local PostgreSQL and Redis started. Seeded 20 versioned DSA problems with 160 checks. Implemented transactional joining, rating ledger, submission ordering, adjudication, requeueing, rematches and reconnection snapshots.

The public pages, matchmaking, guest access, friends, tournaments, profiles and history are implemented. Guest sign-in preserves the selected mode, difficulty and time limit. The lobby displays judge availability and blocks readiness while grading is offline.

## Local startup

For a new checkout use Node 22, npm and Docker Compose. Run `npm ci` followed by `npm run setup` from the repository root. Setup creates local secrets only when `api/.env` is absent, starts the data services, installs dependencies, builds the API, migrates and seeds.

On subsequent starts run `docker compose --env-file api/.env up -d`. Use separate terminals for `npm --prefix api run dev` and `npm --prefix web run dev`. Open [AlgoArena](http://localhost:3000) and check [API health](http://localhost:4000/v1/health). Use localhost for the web origin to match the local API settings.

## Pending
Review the staging environment, validate Clerk, Gemini and isolated Judge0, then deploy. Keep judging disabled until the [worker checks](api/src/judge/README.md) pass. Private invitations work without a runner, but starting duels and submitting code require a healthy worker.

## Blockers and required credentials
Local PostgreSQL and Redis remain active. Clerk development and Gemini credentials are configured in the API. The client uses the matching Clerk publishable key. Provider metadata checks passed. Sign-in with a real account and a consented Gemini review still need validation. The supplied public Judge0 endpoint is not an isolated worker. Staging needs admin Clerk IDs, isolated Judge0 access, validated data services and deployment access. See [API settings](api/.env.example) and [web settings](web/.env.example).

## Tests
Both production builds passed. The full Node suite passed 49 checks with local PostgreSQL and Redis enabled, including matchmaking, moderation, rating races, queue retries and coaching consent, privacy and deletion. Gemini and Judge0 responses were simulated. The earlier offline reference run checked all 160 Python results.

For the full service suite use `npm run check` with `TEST_DATABASE_URL` pointing to the migrated local `arena_engine_test` database, `REDIS_URL` on local Redis database 11 and `JUDGE_TEST_REDIS_URL` on database 12. The [worker guide](api/src/judge/README.md) describes the test isolation requirements.

All three Playwright tests passed against local production builds in Chrome. In PowerShell, set `$env:LOCAL_ARENA_TEST='1'` and run `npm run e2e` with both servers running. Tests cover mobile navigation, guest settings, live lobby updates, editor persistence, concession and rematch. The duel fixture starts from an active match and does not run or grade submitted code.

## Deployment
No environments linked yet.
