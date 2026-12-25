#!/usr/bin/env bash
# Builds the landing page, checks it and copies it to the server.
# Usage: LANDING_HOST=user@server [LANDING_KEY=~/.ssh/key] ./deploy.sh
# The web server reads /opt/postiz/landing (mounted as /srv/landing, see Caddyfile): no restart is needed.
set -euo pipefail
cd "$(dirname "$0")"
: "${LANDING_HOST:?set LANDING_HOST=user@server}"
# The payment provider requires the seller's name and tax number on the site; the files are not in git.
for file in requisites.ru.txt requisites.en.txt; do
  [ -s "$file" ] || { echo "$file is missing: create it (name, tax number, one per line)" >&2; exit 1; }
done
python3 build.py
python3 check.py
chmod -R u=rwX,go=rX dist
# tar instead of rsync: the one shipped with macOS lacks options, and old files must stay until every page is new
COPYFILE_DISABLE=1 tar -C dist -cf - . | ssh -o ConnectTimeout=10 ${LANDING_KEY:+-i "$LANDING_KEY" -o IdentitiesOnly=yes} "$LANDING_HOST" \
  'mkdir -p /opt/postiz/landing && tar -C /opt/postiz/landing --no-same-owner -xf -'
echo "landing copied"
