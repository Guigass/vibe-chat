#!/bin/sh
# Corre a suite dentro do container oficial do Playwright, contra a stack do
# Compose, sem toolchain no host (.cursor/rules/docker-runtime.mdc).
#
#   docker run --rm --network vibechat_default \
#     -v "<repo>/tests/e2e:/e2e" -w /e2e \
#     -e E2E_AUTH_MODE=devauth -e CI=1 \
#     mcr.microsoft.com/playwright:v1.62.1-noble \
#     ./correr.sh specs/incidents.spec.ts --reporter=line
#
# A ponte tem de subir antes: ver ponte.mjs para o porque.
node ponte.mjs &
sleep 1
npx playwright test "$@"
