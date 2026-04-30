#!/bin/zsh

set -euo pipefail

REMOTE="root@178.104.55.41"
WEBROOT="/var/www/ordinalswall.com"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

require_local_file() {
  local path="$1"
  if [[ ! -e "$path" ]]; then
    echo "Missing required path: $path" >&2
    exit 1
  fi
}

verify_live() {
  local urls=(
    "https://ordinalswall.com/"
    "https://ordinalswall.com/avatar.html"
    "https://ordinalswall.com/data/parser-state.json"
    "https://ordinalswall.com/cycles/0/utterances.jsonl"
    "https://ordinalswall.com/pact-v1-spec.pdf"
  )

  echo
  echo "Verifying live endpoints..."
  for url in "${urls[@]}"; do
    local status
    status="$(curl -sI -L "$url" | head -n 1 | tr -d '\r')"
    echo "$status  $url"
    if [[ "$status" != *"200"* ]]; then
      echo "Verification failed for $url" >&2
      exit 1
    fi
  done
}

set_permissions() {
  echo
  echo "Setting remote ownership and permissions..."
  ssh "$REMOTE" "
    set -e
    chown -R www-data:www-data '$WEBROOT'
    find '$WEBROOT' -type d -exec chmod 755 {} +
    find '$WEBROOT' -type f -exec chmod 644 {} +
  "
}

create_backup() {
  echo
  echo "Creating remote backup..."
  ssh "$REMOTE" "
    set -e
    backup_path='${WEBROOT}.backup-\$(date +%Y-%m-%d-%H%M)'
    cp -a '$WEBROOT' \"\$backup_path\"
    ls -ld \"\$backup_path\"
  "
}

deploy_site() {
  require_local_file "$SCRIPT_DIR/index.html"
  require_local_file "$SCRIPT_DIR/namespace.html"
  require_local_file "$SCRIPT_DIR/world.html"
  require_local_file "$SCRIPT_DIR/avatar.html"
  require_local_file "$SCRIPT_DIR/transition.html"
  require_local_file "$SCRIPT_DIR/about.html"
  require_local_file "$SCRIPT_DIR/object.html"
  require_local_file "$SCRIPT_DIR/data/parser-state.json"
  require_local_file "$SCRIPT_DIR/pact-v1-spec.pdf"
  require_local_file "$SCRIPT_DIR/cycles"

  create_backup

  echo
  echo "Syncing local OrdinalsWall to $REMOTE:$WEBROOT ..."
  rsync -avz --delete \
    --exclude 'archive/' \
    --exclude '*.md' \
    --exclude '.git/' \
    --exclude 'deploy.sh' \
    --exclude '.DS_Store' \
    "$SCRIPT_DIR/" \
    "$REMOTE:$WEBROOT/"

  set_permissions
  verify_live
}

rollback_site() {
  local latest_backup
  latest_backup="$(ssh "$REMOTE" "ls -1dt ${WEBROOT}.backup-* 2>/dev/null | head -1")"

  if [[ -z "$latest_backup" ]]; then
    echo "No backup folders found on the VPS." >&2
    exit 1
  fi

  echo "Latest backup: $latest_backup"
  printf "Rollback live OrdinalsWall to this backup? [y/N] "
  read -r confirm

  if [[ ! "$confirm" =~ ^[Yy]$ ]]; then
    echo "Rollback cancelled."
    exit 0
  fi

  echo
  echo "Restoring backup to live webroot..."
  ssh "$REMOTE" "
    set -e
    rollback_stamp=\$(date +%Y-%m-%d-%H%M%S)
    current_backup='${WEBROOT}.rollback-current-'\$rollback_stamp
    if [ -d '$WEBROOT' ]; then
      mv '$WEBROOT' \"\$current_backup\"
    fi
    cp -a '$latest_backup' '$WEBROOT'
    ls -ld '$WEBROOT' \"\$current_backup\"
  "

  set_permissions
  verify_live
}

case "${1:-deploy}" in
  deploy)
    deploy_site
    ;;
  rollback)
    rollback_site
    ;;
  *)
    echo "Usage: $0 [deploy|rollback]" >&2
    exit 1
    ;;
esac
