#!/bin/sh
# Signal AI: pull the latest main from GitHub and publish site/ to public_html.
# Lives in /domains/signalai.com.ng/deploy/ (outside the web root). Run from cron every 5 minutes.
# Never touches app/config.php, app/data/*.json, uploaded files, or anything outside this domain.
REPO="peteslimmy/SIGNAL-AI-Website"
BRANCH="main"
BASE="$(cd "$(dirname "$0")" && pwd)"
TARGET="${TARGET:-$BASE/../public_html}"
STATE="$BASE/last-deployed.sha"
LOG="$BASE/deploy.log"
LOCK="$BASE/.lock"

log() { echo "$(date -u '+%Y-%m-%d %H:%M:%S') $*" >> "$LOG"; }

# Only one run at a time (stale locks older than 20 minutes are ignored).
if [ -d "$LOCK" ] && [ -z "$(find "$LOCK" -mmin +20 2>/dev/null)" ]; then exit 0; fi
rm -rf "$LOCK"; mkdir "$LOCK" || exit 1
TMP="$(mktemp -d "$BASE/tmp.XXXXXX")" || exit 1
trap 'rm -rf "$TMP" "$LOCK"' EXIT

NEW="$(curl -fsS --max-time 30 -H 'Accept: application/vnd.github.sha' "https://api.github.com/repos/$REPO/commits/$BRANCH" 2>/dev/null)"
case "$NEW" in [0-9a-f]*) [ "${#NEW}" -eq 40 ] || { log "bad sha reply"; exit 0; } ;; *) log "could not read latest commit"; exit 0 ;; esac
OLD="$(cat "$STATE" 2>/dev/null)"
[ "$NEW" = "$OLD" ] && exit 0

curl -fsSL --max-time 120 -o "$TMP/src.tgz" "https://codeload.github.com/$REPO/tar.gz/$NEW" || { log "download failed for $NEW"; exit 0; }
tar -xzf "$TMP/src.tgz" -C "$TMP" || { log "extract failed"; exit 0; }
SRC="$(ls -d "$TMP"/*/site 2>/dev/null | head -n1)"
[ -f "$SRC/index.php" ] && [ -d "$SRC/app" ] || { log "site/ missing in $NEW, aborting"; exit 0; }

# Never let the repo overwrite server-only files.
rm -f "$SRC/app/config.php" "$SRC/app/data/"*.json "$SRC/app/data/"*.lock "$SRC/app/data/.secret"

cp -R "$SRC"/. "$TARGET"/ || { log "copy failed for $NEW"; exit 0; }
echo "$NEW" > "$STATE"
log "deployed $NEW"
