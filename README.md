# Local Judge0 on Windows and Ubuntu WSL2

## What is running

The Windows API accepts requests on loopback port 4000. A separate Node process runs the existing BullMQ worker against the same PostgreSQL database and Redis instance. Only the worker reads the private Judge0 settings. An Nginx container publishes HTTPS on 127.0.0.1:9443. Its upstream is the Judge0 Compose service at server:2358. Port 2358 is not published. Both Windows and Ubuntu WSL can reach the TLS listener.

The proxy allows only config_info, languages, workers and submissions/batch. Each request has to pass Judge0's POST /authorize with both X-Auth-Token and X-Auth-User. The proxy forwards no cookies or arbitrary headers. Access logging is off. The Compose override disables runner logging, pins the tested image digests, and removes privilege from the HTTP server.

The community execution worker still runs privileged with host cgroup visibility inside Docker Desktop. Use this installation only for local development. A successful isolation test establishes the behavior of these fixtures on this host. It cannot certify the image against sandbox escapes. Keep public traffic off this machine. For production use dedicated runner compute and the [staging checklist](../../api/src/judge/README.md).

## Start the existing installation

In Ubuntu WSL, from the existing Judge0 directory, run the following. If the existing data containers are stopped, start them without recreating them.

```bash
cd ~/judge0-v1.13.1
docker compose start db redis
docker compose up -d --no-deps server workers judge-tls
docker compose ps
curl --cacert /mnt/d/AlgoArena/.local/judge0.crt -s -o /dev/null -w '%{http_code}\n' https://127.0.0.1:9443/config_info
```

Expect 401 without credentials. Docker must show only 127.0.0.1:9443 published for Judge0. Do not start the base file by itself, as that publishes HTTP.

In PowerShell from D:\AlgoArena, build once before starting the Node processes. Run the worker in this terminal.

```powershell
docker compose --env-file api/.env up -d
npm.cmd --prefix api run build
$env:NODE_EXTRA_CA_CERTS = (Resolve-Path .local/judge0.crt).Path
npm.cmd --prefix api run worker
```

Node reads its additional TLS trust at process startup. Set the PowerShell variable **before** launching Node. The public self-signed certificate covers localhost and 127.0.0.1. Its private key stays inside WSL. No machine-wide trust settings are required. Never turn off certificate verification.

In two other PowerShell terminals run the API and web application respectively.

```powershell
npm.cmd --prefix api run start
```

```powershell
npm.cmd --prefix web run dev -- --hostname 127.0.0.1
```

Check the result in PowerShell.

```powershell
Invoke-RestMethod http://localhost:4000/v1/health
docker exec algoarena-cache-1 redis-cli ttl algoarena-judge-v1:online
```

The API reports ready only after the worker publishes a fresh heartbeat and the administrator pause is clear. The worker checks Judge0 every seven seconds and refreshes a 15-second Redis TTL. Allow for expiry when testing a shutdown. A negative TTL means the heartbeat is missing or has no expiry. The worker logs a short probe status when it changes. An HTTP 200 from Judge0 alone does not establish queue readiness.

| API judgeStatus | Meaning |
| --- | --- |
| disabled | API grading is off, closed or lacks a usable Redis URL |
| paused | Administrative pause |
| worker_unavailable | No usable Redis heartbeat. Check the worker, gateway probe and shared Redis configuration |
| ready | Heartbeat present and admissions open |

## Configuration

Use the existing values. These examples contain placeholders only. Do not copy placeholders into active files. Back up files before edits.

**api/.env** for the local API and worker

```ini
DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:55432/arena
LOCAL_DB_PASSWORD=<existing-compose-password>
REDIS_URL=redis://127.0.0.1:56379
INVITE_SECRET=<existing-secret-at-least-32-characters>
WEB_ORIGIN=http://localhost:3000
HOST_BIND=127.0.0.1
PORT=4000
JUDGE_ENABLED=false
```

**api/.env.worker** for the worker only

```ini
JUDGE0_URL=https://127.0.0.1:9443
JUDGE0_TOKEN=<Judge0-AUTHN_TOKEN>
JUDGE0_AUTHORIZATION=<Judge0-AUTHZ_TOKEN>
JUDGE_CONCURRENCY=2
```

The concurrency setting is optional. Keep all other existing application variables. Use a fresh worker process for credential changes. The separate worker file and the backup directory are ignored by Git.

## Reinstall or verify after infrastructure changes

The initial installation is complete. Reinstall only for a new runner or to repair the overlay. The installer assumes this existing Compose project's server, workers, db and redis services, WSL UID 1000, Compose with !reset support, and OpenSSL. Run from the Judge0 directory with the application flag off. The script backs up judge0.conf in the private arena-tls directory, installs docker-compose.override.yml and the proxy configuration and recreates only server, workers and judge-tls. It reuses existing TLS material. For renewal before the 365-day expiry, securely archive the old key and certificate outside the mounted paths, rerun the installer, and restart the worker with the new certificate after verification.

```bash
cd ~/judge0-v1.13.1
bash /mnt/d/AlgoArena/ops/judge0/install.sh
```

For verification, leave the live API disabled and use the existing migrated, empty arena_engine_test database and dedicated Redis database 14. Do not run other suites on that database simultaneously. The test launches a separate worker for this queue only. It removes only its fixtures. Wait at least 15 seconds between runs for its heartbeat to expire.

```powershell
$env:NODE_EXTRA_CA_CERTS = (Resolve-Path .local/judge0.crt).Path
npm.cmd --prefix api run judge:verify
```

The command tests authentication, network override denial, IPv4 and IPv6 routing, restricted environment, CPU, wall time, memory with a control, Python, C++, failures, a live queue and a two-player private match. It never submits user content. Set JUDGE_ENABLED=true only after verification, then start the worker and API. To disable new admissions, use the admin pause or set JUDGE_ENABLED=false and restart the API and worker. Private invitations remain available.
