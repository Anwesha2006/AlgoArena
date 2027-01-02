#!/usr/bin/env bash
# Run from the existing Judge0 Compose directory inside Ubuntu WSL.
set -euo pipefail
umask 077
src=$(cd "$(dirname "$0")" && pwd)
test -f docker-compose.yml && test -f judge0.conf || exit 1
test "$(id -u)" = 1000 || { echo "Check the judge0.conf owner against the image user"; exit 1; }
if [ -e docker-compose.override.yml ] && ! cmp -s "$src/docker-compose.override.yml" docker-compose.override.yml; then
  echo "Existing override differs. Merge it before applying."
  exit 1
fi
mkdir -p arena-tls
chmod 700 arena-tls
if [ ! -e arena-tls/localhost.crt ]; then
  # A dedicated self-signed leaf is trusted only by the worker process.
  test ! -e arena-tls/localhost.key
  openssl req -x509 -nodes -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -days 365 \
    -subj /CN=localhost -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' \
    -addext 'basicConstraints=critical,CA:FALSE' -addext 'extendedKeyUsage=serverAuth' \
    -keyout arena-tls/localhost.key -out arena-tls/localhost.crt
fi
openssl x509 -in arena-tls/localhost.crt -checkend 86400 -noout
install -m 600 "$src/nginx.conf" arena-tls/nginx.conf
install -m 600 "$src/docker-compose.override.yml" docker-compose.override.yml
docker compose config --quiet
backup=$(mktemp arena-tls/judge0.conf.backup.XXXXXX)
cp judge0.conf "$backup"
chmod 600 judge0.conf
for key in ENABLE_NETWORK ALLOW_ENABLE_NETWORK ENABLE_CALLBACKS ENABLE_ADDITIONAL_FILES ENABLE_COMMAND_LINE_ARGUMENTS ENABLE_COMPILER_OPTIONS ALLOW_ENABLE_PER_PROCESS_AND_THREAD_TIME_LIMIT ALLOW_ENABLE_PER_PROCESS_AND_THREAD_MEMORY_LIMIT; do
  grep -q "^$key=" judge0.conf || exit 1
  sed -i "s/^$key=.*/$key=false/" judge0.conf
done
docker compose up -d --no-deps --force-recreate server workers judge-tls
mkdir -p "$src/../../.local"
cp arena-tls/localhost.crt "$src/../../.local/judge0.crt"
