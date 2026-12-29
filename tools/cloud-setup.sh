#!/bin/bash
# One-time setup in a Linux cloud session: deps, a browser for tools/shot.mjs, and the dev server on :5199.
cd "$(dirname "$0")/.."; npm ci --no-audit --no-fund || npm i --no-audit --no-fund
if ! ls /usr/bin/google-chrome* /usr/bin/chromium* ~/.cache/ms-playwright/chromium* >/dev/null 2>&1; then npx playwright-core install --with-deps chromium || npx playwright-core install chromium || (apt-get update && apt-get install -y chromium); fi
(curl -s -o /dev/null localhost:5199 || nohup npx vite > /tmp/vite.log 2>&1 &) ; sleep 4; curl -s -o /dev/null -w "dev server: %{http_code}\n" localhost:5199
