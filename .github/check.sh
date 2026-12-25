# Everything that has to work on each system. `npm start` fails where the wall does not work, so its tests cannot be skipped unseen.
set -eux
npm ci
npm run typecheck
npm start < /dev/null
curl -fsS http://127.0.0.1:20100/api/health
kill "$(cat ~/.seraphim/seraphim.pid)"
npm test
# As a package: built, installed somewhere else, and started from there.
to=$(mktemp -d)
npm install -g --prefix "$to" "./$(npm pack --silent | tail -1)"
"$to/bin/seraphim-ai" < /dev/null
curl -fsS http://127.0.0.1:20100/app.js > "$to/app.js"
kill "$(cat ~/.seraphim/seraphim.pid)"
