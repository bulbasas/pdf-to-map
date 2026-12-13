#!/usr/bin/env bash
# Deploy to the server: bash deploy/deploy.sh
# Settings live in deploy/.env (not in git): PDFMAP_HOST=user@server, PDFMAP_KEY=path to the SSH key,
# optionally PDFMAP_URL=https://… for the final line.
# Copies web/, server/, docker-compose.yml to /srv/pdfmap and rebuilds the container.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f deploy/.env ] && . deploy/.env
HOST=${PDFMAP_HOST:?set PDFMAP_HOST in deploy/.env}
SSH="ssh -o BatchMode=yes ${PDFMAP_KEY:+-i $PDFMAP_KEY}"
tar czf - web server docker-compose.yml | $SSH $HOST '
  set -e
  rm -rf /srv/pdfmap/.new && mkdir -p /srv/pdfmap/.new && tar xzf - -C /srv/pdfmap/.new
  chmod -R a+rX /srv/pdfmap/.new
  cd /srv/pdfmap
  for d in web server; do rm -rf $d.old; [ -e $d ] && mv $d $d.old; mv .new/$d $d; rm -rf $d.old; done
  mv .new/docker-compose.yml docker-compose.yml && rmdir .new
  sudo -n docker compose up -d --build
  sleep 3; curl -fsS http://127.0.0.1:8111/api/health'
echo; echo "OK${PDFMAP_URL:+: $PDFMAP_URL}"
