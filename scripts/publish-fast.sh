#!/usr/bin/env bash
# Publish the fast-lane health update onto gh-pages without clobbering concurrent publishes.
#
# Race analysis: hourly health / daily prices restore a gh-pages snapshot at job start and
# orphan-force-push the whole dist/ at the end (serialized between themselves by the shared
# `publish` concurrency group). The fast lane runs in its own group every 5 min, so it can
# overlap them. If it published its own start-of-job snapshot the same way, whichever job
# finished last would silently revert the other's update.
# Mitigation here: fetch the CURRENT gh-pages head right before publishing, apply only the
# fast health files onto that tree, and push with --force-with-lease pinned to the fetched
# head. If another publish landed in between, the lease fails and we refetch + reapply
# (up to 5 tries) instead of overwriting it.
# Residual window: an hourly/prices job that started before us and publishes after us still
# overwrites our update with its older snapshot (it force-pushes unconditionally). That is
# self-healing: the next fast run (<=5 min) reapplies fresh values, and state/health-frags.json
# in its snapshot already contains our frags if it restored after our publish. Giving those
# two workflows the same lease+retry publish step would close the window entirely.
set -euo pipefail
cd "$(dirname "$0")/.."
REMOTE="https://x-access-token:${GH_TOKEN:?GH_TOKEN required}@github.com/${GITHUB_REPOSITORY:?GITHUB_REPOSITORY required}.git"

for attempt in 1 2 3 4 5; do
  rm -rf /tmp/pub /tmp/pub.git
  git clone -q --depth=1 --branch gh-pages --single-branch "$REMOTE" /tmp/pub
  expected=$(git -C /tmp/pub rev-parse HEAD)
  node scripts/health-fast.mjs --apply /tmp/pub
  cd /tmp/pub
  git config user.name 'github-actions[bot]'
  git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
  git add data/health-24h.json state/health-frags.json state/health-fast.json state/health-discovery.json
  if git diff --cached --quiet; then echo 'no change, skip publish'; exit 0; fi
  tree=$(git write-tree)
  commit=$(git commit-tree "$tree" -m "health-fast $(date -u +%FT%TZ)")
  if git push -q --force-with-lease="gh-pages:$expected" "$REMOTE" "$commit:refs/heads/gh-pages"; then
    echo "published health-fast (attempt $attempt)"
    exit 0
  fi
  echo "lease lost (concurrent publish), retry $attempt"
  cd - >/dev/null
  sleep 5
done
echo 'publish-fast: could not publish after 5 attempts' >&2
exit 1
