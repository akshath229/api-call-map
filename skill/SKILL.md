---
name: api-call-map
description: Use before changing an API endpoint, a request or response field, or client code that calls the API in a Laravel project with Flutter or TypeScript apps.
---

# api-call-map

Use these commands instead of searching or opening files to learn how the apps and the API connect.

- `api-call-map who POST /orders`: handler, accepted fields (`*` means required), returned fields, and every caller.
- `api-call-map impact OrderResource total`: client code that uses a field. Run it before renaming or removing the field.
- `api-call-map page HomeScreen`: the API calls of one screen, in code order, with what sets them off.
- `api-call-map check`: run it after any change to routes, requests, resources or API calls. Fix the errors your change caused.
- `api-call-map map`: writes `api-call-map.html`, a visual map for people. Run it only when the user asks for a map, diagram or overview. Add `--app=<name>` when they ask about one app. Give the user the file and do not read it yourself, because it is large.

If the project is split across folders, add them at the end or list them under `roots` in `api-call-map.json`.

`unknown` means the tool could not work out the fields, so read that handler. "Nothing was found" is not proof that an endpoint is unused: check `api-call-map stats` for places it could not read.
