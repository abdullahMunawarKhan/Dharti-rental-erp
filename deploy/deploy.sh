#!/usr/bin/env bash
# Build the website and put it and the API on the server. Run from the repo root in Git Bash:
#   DHARTI_HOST=ubuntu@<server ip> DHARTI_KEY=~/.ssh/<key> bash deploy/deploy.sh
# First time only: copy the server's secrets to /opt/dharti/server.env, and add our address to the front Caddy.
set -euo pipefail
: "${DHARTI_HOST:?}" "${DHARTI_KEY:?}"
(cd web && npm run build)
tar czf - --exclude=__pycache__ deploy/docker-compose.yml deploy/Caddyfile server/Dockerfile server/.dockerignore \
    server/requirements.txt server/app web/dist |
  ssh -i "$DHARTI_KEY" "$DHARTI_HOST" 'set -e; cd /opt/dharti; rm -rf next; mkdir next; tar xzf - -C next
    cp next/deploy/docker-compose.yml .; cat next/deploy/Caddyfile > Caddyfile
    rm -rf server; mv next/server server
    mkdir -p web; rm -rf web/*; cp -r next/web/dist/. web/; rm -rf next
    sudo docker compose up -d --build --remove-orphans
    sudo docker compose exec -T web caddy reload --config /etc/caddy/Caddyfile
    sudo docker compose ps'
