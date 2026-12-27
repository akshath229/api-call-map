---
name: api-call-map
description: Use when the user asks for a map, diagram or overview of API calls, which API a page or screen calls, who uses an endpoint, call order, or unused or unwanted API params, whether an API change breaks app versions that people still use, whether a new endpoint is needed, and before changing an endpoint or field, in Flutter, React, Next.js or Vue projects whose API is Laravel or has an OpenAPI (Swagger) file.
---

# api-call-map

Reads code only. Run the matching command instead of searching and opening files.

| The user wants | Run |
|---|---|
| A visual map, diagram or overview of API calls | `api-call-map map` |
| The API calls of one page or screen, and their order | `api-call-map page HomeScreen` |
| Who calls an endpoint, its params and response fields | `api-call-map who POST /orders` |
| Unwanted or unused params, response fields or endpoints | `api-call-map unused` |
| What breaks if a response field is renamed or removed | `api-call-map impact OrderResource total` |
| Whether older app versions still work with the changed API, or a new endpoint is needed | `api-call-map old-app` |
| What the current changes break, compared with a branch | `api-call-map diff main` |
| Wrong routes, missing or misnamed fields | `api-call-map check` |

- Not installed? Use `npx api-call-map` in place of `api-call-map`. It needs Node 20 or newer.
- If the API and the apps are in separate folders, add every folder at the end: `api-call-map check ../api ../mobile ../web`. Without the API there is nothing to compare with.
- API not in Laravel? Name its OpenAPI or Swagger file in place of the API folder: `api-call-map check openapi.json ../web`. If there is none, ask the user to export one. `map` and `page` work without it.
- With an API file, a finding means that the app and the file disagree. Check the backend code before you decide which one is wrong.
- Add `--json` for machine-readable output (not for `map`).
- `map` writes `api-call-map.html`. Give the file to the user and do not read it yourself, because it is large. Run it only when they ask for something visual.
- Run `check` after changing routes, requests, resources or API calls, and fix the errors your change caused.

For `old-app`, the version is a Git tag, a version from `pubspec.yaml`, a commit or a date. Without a version, the latest 3 releases are checked, so there is no need to ask for one. `map --old-app` adds the result to the full map. Add `--html` when they want a page. The verdict covers fields and routes, not meaning: read the handlers listed under "Code changed" before you say that a change is safe.

`unknown` means the fields could not be worked out, so read that handler. "Nothing was found" is not proof that something is unused: `api-call-map stats` lists what could not be read. Confirm a finding in the code before you delete anything.
