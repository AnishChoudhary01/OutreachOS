#!/bin/sh
set -eu
password=$(cat /run/secrets/redis_password)
case "$password" in ''|*[!0-9a-f]*) echo 'Redis secret must be generated hexadecimal data' >&2; exit 1;; esac
[ ${#password} -ge 32 ] || exit 1
umask 077
# A same-container restart retains /tmp. Root cannot truncate a Redis-owned
# file there when Linux fs.protected_regular is enabled. Keep generated config
# in a private, non-sticky directory, owned by root and readable by Redis.
runtime=/run/outreachos-redis
mkdir -p "$runtime"
chown root:redis "$runtime"
chmod 0750 "$runtime"
printf 'bind 0.0.0.0\nprotected-mode yes\nrequirepass "%s"\nappendonly yes\nappendfsync always\nmaxmemory %s\nmaxmemory-policy noeviction\nsave ""\ndir /data\n' "$password" "${REDIS_MAXMEMORY:-192mb}" > "$runtime/redis.conf"
chown root:redis "$runtime/redis.conf"
chmod 0640 "$runtime/redis.conf"
exec /usr/local/bin/docker-entrypoint.sh redis-server "$runtime/redis.conf"
