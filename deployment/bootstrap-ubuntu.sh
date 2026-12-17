#!/bin/bash
set -euo pipefail
[[ "${1:-}" == --approved && "$EUID" == 0 ]] || { echo 'Root and explicit host setup approval required'; exit 1; }
. /etc/os-release
[[ "$ID" == ubuntu && "$VERSION_ID" == 24.04 && "$(dpkg --print-architecture)" == amd64 ]] || { echo 'Ubuntu 24.04 amd64 required'; exit 1; }
if ! mountpoint -q /srv/outreachos; then
  [[ "${2:-}" == --root-disk ]] || { echo 'Mount the approved data volume first, or explicitly select --root-disk; no formatting performed'; exit 1; }
  mkdir -p /srv/outreachos
  [[ "$(findmnt -n -o TARGET -T /srv/outreachos)" == / && "$(findmnt -n -o FSTYPE -T /srv/outreachos)" =~ ^(ext4|xfs)$ ]] || { echo 'Persistent root filesystem required'; exit 1; }
  [[ "$(df --output=avail -k /srv/outreachos | tail -1)" -ge 26214400 ]] || { echo 'At least 25 GiB free space required'; exit 1; }
  echo 'Using the existing persistent root disk; no separate volume allocated or formatted. Verify EBS encryption in the account console.'
fi
apt-get update
apt-get install -y ca-certificates curl gnupg xz-utils
if ! command -v node >/dev/null; then
  staging=$(mktemp -d /tmp/outreachos-node.XXXXXX)
  curl --proto '=https' --tlsv1.2 -fsS https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt -o "$staging/SHASUMS256.txt"
  node_archive=$(awk '/ node-v22\.[0-9]+\.[0-9]+-linux-x64.tar.xz$/ {print $2; exit}' "$staging/SHASUMS256.txt")
  [[ "$node_archive" =~ ^node-v22\.[0-9]+\.[0-9]+-linux-x64.tar.xz$ ]] || exit 1
  curl --proto '=https' --tlsv1.2 -fsS "https://nodejs.org/dist/latest-v22.x/$node_archive" -o "$staging/$node_archive"
  (cd "$staging"; grep " $node_archive$" SHASUMS256.txt | sha256sum -c -)
  mkdir -p /usr/local/lib/nodejs
  tar -xJf "$staging/$node_archive" -C /usr/local/lib/nodejs
  ln -s "/usr/local/lib/nodejs/${node_archive%.tar.xz}/bin/node" /usr/local/bin/node
fi
node -e 'if(Number(process.versions.node.split(".")[0])<22) process.exit(1)'
install -m 0755 -d /etc/apt/keyrings
curl --proto '=https' --tlsv1.2 -fsS https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo 'deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu noble stable' > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
current_root=$(docker info --format '{{.DockerRootDir}}')
if [[ "$current_root" != /srv/outreachos/docker ]]; then
  [[ -z "$(docker ps -aq)" && -z "$(docker image ls -q)" ]] || { echo 'Existing Docker data detected; automatic relocation refused'; exit 1; }
  systemctl stop docker
  mkdir -p /etc/docker
  node --input-type=module -e 'import fs from "node:fs";const p="/etc/docker/daemon.json";const c=fs.existsSync(p)?JSON.parse(fs.readFileSync(p)):{};c["data-root"]="/srv/outreachos/docker";fs.writeFileSync(p,JSON.stringify(c,null,2));'
fi
echo 'vm.max_map_count=1048576' > /etc/sysctl.d/90-outreachos-elasticsearch.conf
sysctl --system >/dev/null
mkdir -p /etc/systemd/system/docker.service.d
printf '[Unit]\nRequiresMountsFor=/srv/outreachos\n' > /etc/systemd/system/docker.service.d/outreachos-mount.conf
install -m 0600 /opt/outreachos/deployment/outreachos.service /etc/systemd/system/outreachos.service
install -m 0600 /opt/outreachos/deployment/outreachos-backup.service /etc/systemd/system/outreachos-backup.service
install -m 0600 /opt/outreachos/deployment/outreachos-backup.timer /etc/systemd/system/outreachos-backup.timer
systemctl daemon-reload
systemctl enable --now docker
echo 'Host prepared. App/backup units are installed but not enabled or started; review production env and deployment approval first.'
