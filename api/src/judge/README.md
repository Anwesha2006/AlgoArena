# Judge worker

For the Windows and WSL2 installation, follow the [local TLS, startup and verification guide](../../../ops/judge0/README.md). The local proxy requires both authentication headers.

The API persists a submission in PostgreSQL before publication. BullMQ receives only its ID. The separate worker retrieves the participant's source and frozen problem, posts one batch over HTTPS and polls that batch by UUID. It never runs submitted source locally. All tests use separate Judge0 submissions. The worker compares actual output with expected values locally by ASCII whitespace-separated tokens. Expected values and reference solutions are omitted from requests. A scored submission returns only a verdict. Public/custom runs may return up to 8 KiB each of stdout and diagnostics.

## Configuration

Set environment variables through the deployment secret manager. The worker also needs the backend's database and runtime configuration. Never expose runner credentials to the API or web client.

| Variable | Where | Meaning |
| --- | --- | --- |
| `REDIS_URL` | API and worker | Same private Redis instance. Use authenticated TLS outside an isolated private network. Set the eviction policy to `noeviction`. |
| `JUDGE_ENABLED` | API and worker | Only the exact value `true` enables grading. Leave disabled until staging verification. |
| `JUDGE0_URL` | Worker | Private Judge0 CE HTTPS base URL, with no embedded credentials, query parameters or fragments. Redirects fail. |
| `JUDGE0_TOKEN` | Worker | Required `X-Auth-Token` secret. |
| `JUDGE0_AUTHORIZATION` | Worker | Optional `X-Auth-User` secret, only if the gateway requires it. |
| `JUDGE_CONCURRENCY` | Worker | Simultaneous batches per worker process, 1–12, default 2. Each built-in problem currently runs 8 cases per official submission. Size the pool against measured runner throughput. |

The [Judge0 CE API](https://ce.judge0.com/) must serve authenticated GET requests to `/config_info`, `/languages`, `/workers` and GET/POST to `/submissions/batch`. Allow request bodies large enough for batched base64 source and cases. Disable request and response body logging, redact gateway headers, and suppress access-log query strings containing submission tokens. The worker requires network and network overrides disabled, batch size at least 8, active Python 3 ID 71 and C++ GCC ID 54, adequate resource ceilings and available workers. Pin the exact language images in the private runner deployment. Re-run the checks below after changing them.

## Before enabling production

1. Deploy a maintained, pinned Judge0 service on separate isolated compute. Protect control traffic with TLS, authentication and private network controls. Require credential-free requests to be rejected. Ensure submission cleanup and data retention cover Judge0 storage and logs as well as the application's database.
2. Independently verify runner isolation, including disposable execution environments, no inherited secrets, no external or internal network egress, no host socket or cloud metadata access, no shared state across jobs, and enforced cgroup, process, disk, time, memory and output limits for compilation and execution. The adapter requests these limits. The health check cannot attest to the underlying infrastructure.
3. Build the API and run `node dist/judge/smoke.js --staging` with the private staging worker environment. This sends trusted custom, sample, incorrect, compile-error, C++ and Python reference checks to the configured runner. Add `--all` to run every Python reference against every built-in fixture. This explicitly invoked staging command works before enabling API admissions. It makes real execution requests and consumes runner capacity.
4. Set `JUDGE_ENABLED=true` on the worker and run `npm run worker` in the API directory. Enable the same flag on the API after a successful health check. Test two independent sessions, failover, queue recovery, the pause control, and concurrent load before opening access. A successful smoke test alone does not prove isolation.

## Operations and tests

- A worker renews a 15-second Redis heartbeat every 7 seconds after checking the runner. The API uses it to determine availability. The worker rejects unsafe or incomplete configuration. Keep environments on separate Redis instances.
- A batch has a 22-second overall timeout. The [BullMQ job ID](https://docs.bullmq.io/guide/jobs/job-ids) suppresses duplicate publications. Transient errors retry once with a one-second backoff. Only PostgreSQL can accept a final verdict or commit a winner. Uncertain results become infrastructure errors. Terminal tasks must return null on redelivery. Keep the outbox reconciler active.
- Official jobs have higher priority than practice runs. Monitor oldest waiting job, retry rates and runner saturation. Reduce admissions if the backlog threatens the grace period. To stop new judging, pause submissions in administration, disable the flag on both processes and stop the worker. The runner may still have in-flight calls until sandbox timeouts.
- Run `npm test` inside `api` for unit and HTTP contract tests. To include the real BullMQ test, set `JUDGE_TEST_REDIS_URL` to an isolated, disposable local Redis partition, e.g. `redis://127.0.0.1:56379/12`. That test uses controlled HTTP responses and never submits source externally.
- The PostgreSQL suite requires a migrated local database called `arena_engine_test`, `TEST_DATABASE_URL` pointing to it, and reachable Redis via `REDIS_URL`. Use a database without a running application server or worker. It creates unique records and cleans up only its own fixtures. It drives verdict order explicitly to test races and idempotency independently of runner timing.
