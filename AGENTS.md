# Notes for AI agents

## Using this tool in someone's project

See [skill/SKILL.md](skill/SKILL.md) for which command answers which question. In short, from a folder that holds the apps and either a Laravel API or an OpenAPI (Swagger) file:

```
npx api-call-map map
```

If they are in separate folders, list all of them after the command.

## Working on this repository

- Node 20 or newer, plain JavaScript, no build step. `npm install`, then `npm test`.
- `src/laravel.js` and `src/openapi.js` read the API. `src/dart.js` and `src/js.js` read the apps and share `src/client.js`. `src/core.js` matches and compares. `src/git.js` reads old versions from Git, `src/compat.js` compares them, and `src/report.js` prints the result. `src/map.js` and `src/map.html` make the visual map.
- When something cannot be worked out, report it as unknown. A wrong finding is worse than a missing one.
- Every fix needs a small invented sample in `test/fixture` or `test/openapi` and a test. Never copy code from private projects.
- Import paths from `src/path.js`, not from Node's `path`, so that Windows behaves the same.
