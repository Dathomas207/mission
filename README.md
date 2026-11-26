# Thanksgiving Secret Missions

A small Node server with one page. Each player enters a first name to see a secret mission, reports a score, and the family reveal lists everyone.

- `npm install` then `npm start`
- Set `REDIS_URL` to keep missions and scores across restarts. Without it, state lives in memory only.
- Links: `/#score` opens score entry, `/#scoreboard` the standings, `/#master` the mission editor.
