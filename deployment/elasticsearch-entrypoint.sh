#!/bin/sh
set -eu
# Docker Desktop file mounts do not preserve Unix secret modes. Copy privately;
# Linux deployments also use an owner-readable 0400 source secret.
umask 077
cat /run/secrets/elasticsearch_password > /tmp/outreachos-elasticsearch-password
chmod 600 /tmp/outreachos-elasticsearch-password
export ELASTIC_PASSWORD_FILE=/tmp/outreachos-elasticsearch-password
exec /bin/tini -- /usr/local/bin/docker-entrypoint.sh "$@"
