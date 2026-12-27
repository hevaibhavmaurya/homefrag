#!/bin/bash
set -euo pipefail
sha=${SSH_ORIGINAL_COMMAND:-}
[[ $sha =~ ^[0-9a-f]{40}$ ]] || exit 2
exec 9>"$HOME/.homefrag.lock"
flock -w 900 9
cd "$HOME/homefrag"
git fetch origin master:refs/remotes/origin/master
git merge-base --is-ancestor "$sha" origin/master
# A delayed checks run must never replace a newer release.
[[ $(git rev-parse origin/master) == "$sha" ]] || exit 3
docker_cmd() { sudo -n docker "$@"; }
git archive "$sha" | docker_cmd build -t "homefrag:$sha" -
old=$(docker_cmd inspect -f '{{.Image}}' homefrag)
docker_cmd tag "$old" homefrag:rollback
deadline=$((SECONDS+600))
while true; do
  active=$(sudo -n ss -Htn state established "( dport = :3000 )" | wc -l)
  (( active == 0 )) && break
  (( SECONDS < deadline )) || exit 4
  sleep 5
done
restore() {
  trap - EXIT
  if docker_cmd inspect homefrag-previous >/dev/null 2>&1; then
    docker_cmd rm -f homefrag || true
    docker_cmd rename homefrag-previous homefrag
  fi
  docker_cmd start homefrag
  docker_cmd tag "$old" homefrag:latest
  exit 1
}
trap restore EXIT
docker_cmd stop homefrag
docker_cmd rename homefrag homefrag-previous
docker_cmd run -d --name homefrag --restart unless-stopped -v homefrag-data:/app/data \
  -p 127.0.0.1:3000:3000 -e HOMEFRAG_COMMIT="$sha" "homefrag:$sha"
healthy() {
  curl -fsS --max-time 3 http://127.0.0.1:3000/ >/dev/null &&
    [[ $(curl -fsS --max-time 3 http://127.0.0.1:3000/version) == "$sha" ]]
}
for attempt in {1..20}; do
  if healthy; then break; fi
  sleep 1
done
healthy
docker_cmd tag "homefrag:$sha" homefrag:latest
trap - EXIT
docker_cmd rm homefrag-previous
docker_cmd image ls --format '{{.Repository}}:{{.Tag}}' homefrag |
while read -r tag; do
  case "$tag" in
    homefrag:latest|homefrag:rollback) ;;
    homefrag:*) docker_cmd image rm "$tag" ;;
  esac
done
