---
name: api-call-map
description: Use when the user asks for a map, diagram or overview of API calls, which API a page or screen calls, who uses an endpoint, call order, or unused or unwanted API params, and before changing an endpoint or field, in Laravel projects with Flutter, React, Next.js or Vue apps.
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
| Wrong routes, missing or misnamed fields | `api-call-map check` |

- Not installed? Use `npx github:akshath229/api-call-map` in place of `api-call-map`. It needs Node 20 or newer.
- If the API and the apps are in separate folders, add every folder at the end: `api-call-map check ../api ../mobile ../web`. Without the API folder there is nothing to compare with.
- Add `--json` for machine-readable output (not for `map`).
- `map` writes `api-call-map.html`. Give the file to the user and do not read it yourself, because it is large. Run it only when they ask for something visual.
- Run `check` after changing routes, requests, resources or API calls, and fix the errors your change caused.

`unknown` means the fields could not be worked out, so read that handler. "Nothing was found" is not proof that something is unused: `api-call-map stats` lists what could not be read. Confirm a finding in the code before you delete anything.
