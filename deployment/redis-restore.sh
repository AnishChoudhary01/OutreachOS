#!/bin/sh
set -eu
[ ! -e /data/appendonlydir ] && [ ! -e /data/dump.rdb ] || { echo 'Redis recovery volume is not empty' >&2; exit 1; }
cp /restore/redis.rdb /data/dump.rdb
password=$(cat /run/secrets/redis_password)
case "$password" in ''|*[!0-9a-f]*) exit 1;; esac
umask 077
printf 'bind 127.0.0.1\nrequirepass "%s"\ndir /data\nappendonly no\n' "$password" > /tmp/recovery.conf
redis-server /tmp/recovery.conf --daemonize yes --pidfile /tmp/recovery.pid
export REDISCLI_AUTH="$password"
trap 'redis-cli shutdown nosave >/dev/null 2>&1 || true' EXIT
ready=false
for count in $(seq 1 30); do
  if redis-cli ping 2>/dev/null | grep -q PONG; then ready=true; break; fi
  sleep 1
done
[ "$ready" = true ] || { echo 'Recovery Redis did not become ready' >&2; exit 1; }
redis-cli CONFIG SET appendonly yes >/dev/null
ready=false
for count in $(seq 1 120); do
  info=$(redis-cli INFO persistence)
  if printf '%s' "$info" | grep -q 'aof_rewrite_in_progress:0' && printf '%s' "$info" | grep -q 'aof_rewrite_scheduled:0' && printf '%s' "$info" | grep -q 'aof_enabled:1' && printf '%s' "$info" | grep -q 'aof_last_bgrewrite_status:ok' && [ -s /data/appendonlydir/appendonly.aof.manifest ]; then ready=true; break; fi
  sleep 1
done
[ "$ready" = true ] || exit 1
redis-cli shutdown save >/dev/null
trap - EXIT
chown -R redis:redis /data
