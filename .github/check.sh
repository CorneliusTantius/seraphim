# Everything that has to work on each system. `npm start` fails where the wall does not work, so its tests cannot be skipped unseen.
set -eux
npm ci
npm run typecheck
npm start < /dev/null
curl -fsS http://127.0.0.1:20100/api/health
kill "$(cat ~/.seraphim/seraphim.pid)"
npm test
