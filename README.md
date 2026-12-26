# api-call-map

A visual map of every API call in your project: which page or screen calls which endpoint, in what order, and with which params. It also finds missing, misnamed and unused fields. For Flutter, React, Next.js and Vue apps, with a Laravel API or **any API that has an OpenAPI (Swagger) file**, such as FastAPI, NestJS, Spring, .NET or Go.

![Map of screens, endpoints and Laravel code](docs/map.png)

It only reads code. It does not run your project, connect to a server, upload anything or use AI.

**This is a beta.** Projects are written in many styles, so some results may be wrong. Check a finding before you change code, and please open an issue with a small sample when one is wrong.

## Quick start

Needs Node 20 or newer. Try it without installing:

```
npx api-call-map map
```

Or install it:

```
npm install -g api-call-map

api-call-map check ../api ../mobile ../web     # find mismatches
api-call-map map ../api ../mobile ../web       # visual map, as one HTML file
```

If everything is in one repository, run the commands there without the folder names.

### Not using Laravel?

Give it your OpenAPI or Swagger file in place of the API folder:

```
api-call-map check openapi.json ../web
```

Files with a usual name, such as `openapi.yaml` or `swagger.json`, are found without naming them. Many frameworks can write the file. While your API runs, save it from one of these addresses:

| Framework | Usual address |
|---|---|
| FastAPI | `/openapi.json` |
| NestJS, with its Swagger module at `/api` | `/api-json` |
| Spring Boot, with springdoc | `/v3/api-docs` |
| ASP.NET Core, with Swashbuckle | `/swagger/v1/swagger.json` |

For example: `curl http://localhost:8000/openapi.json -o openapi.json`

Without a Laravel API or an API file, `map` and `page` still show what your app calls, but there is nothing to compare with.

```
$ api-call-map check
error   mobile/lib/data/order_repository.dart:6
        API requires "item_count", but it is not sent (it sends "count")
        POST /api/orders  [StoreOrderRequest api/app/Http/Requests/StoreOrderRequest.php:5]
```

## Commands

| Command | Answers |
|---|---|
| `check` | Where do the apps and the API disagree? |
| `map` | How does it all connect? |
| `who POST /orders` | Who calls this endpoint, and which fields does it take and return? |
| `page HomeScreen` | Which calls does this screen make, in what order? |
| `impact OrderResource total` | What breaks if this response field goes? |
| `unused` | Which params does the API ignore, which response fields does nobody read, and which endpoints does nobody call? |
| `stats` | What was found, and what could not be read? |

`check` exits with code 1 when it finds errors, so it works in CI and Git hooks. `--strict` also fails on warnings, and `--json` gives machine-readable output.

## What it checks

- Calls to routes that do not exist, or that use the wrong method
- Required fields that are not sent, and sent fields that the API ignores
- Response fields that are read or typed, but not returned
- Routes that point to a missing controller method

## The map

![The API calls of one screen, in order](docs/screen.png)

`map` writes `api-call-map.html`, which works offline. Search for a screen, URL, function or field, choose a screen to see its calls in order, or show problems only.

- `--app=mobile` maps one app
- `--all` includes endpoints that no app calls
- `--out=docs/map.html` and `--title=Shop` set the file and its title

The file lists your endpoints, fields and file paths, so share it as you would share your code.

## Use it with an AI coding agent

Works with Claude Code, Cursor, Codex, Copilot and any other agent that can run a command. One short answer replaces opening files in several projects.

| Ask your agent | It runs |
|---|---|
| "Make a visual map of our API calls" | `api-call-map map` |
| "Which APIs does the home page call, and in what order?" | `api-call-map page HomeScreen` |
| "Who uses POST /orders, and which params does it take?" | `api-call-map who POST /orders` |
| "Find unwanted API params and unused endpoints" | `api-call-map unused` |
| "Can I rename this response field?" | `api-call-map impact OrderResource total` |
| "Do the app and the backend match?" | `api-call-map check` |

Add `--json` for machine-readable output.

**Claude Code:** copy the `skill` folder to `.claude/skills/api-call-map/` in your project. **Other agents:** add this line to `AGENTS.md`, or to your agent's own rules file:

```
For questions about API calls, params, endpoints or an API map, run `npx api-call-map --help` and use the matching command.
```

## What it reads

| Side | Supported |
|---|---|
| Any API | OpenAPI 3 and Swagger 2, JSON or YAML, one file or several |
| Laravel | Routes, groups, resources, form requests, `validate()`, JSON responses, response helpers such as `Respond::success($data)` |
| Flutter | Dio, `http`, Retrofit, wrapper functions and classes, BLoC events, `fromJson` models |
| TypeScript, JavaScript, Vue | `fetch`, axios, SWR, ky-style clients, `request({ url, method })`, generated clients that keep the URL in the code, wrapper functions and classes, Next.js proxy routes, interfaces |

Calls linked to a route in public projects during development:

| Project | Linked |
|---|---|
| Koel, web client (Laravel) | 168 of 168 |
| Pixelfed, web client (Laravel) | 359 of 362 |
| Invoice Ninja, Flutter app (Laravel) | 219 of 230 |
| Overseerr, React client (OpenAPI) | 271 of 283 |
| listmonk, admin client (OpenAPI) | 82 of 86 |
| Semaphore UI, Vue client (OpenAPI) | 132 of 199. Its API file leaves out most of the others |

## Settings

Optional `api-call-map.json`, in the folder where you run the command:

```json
{ "roots": ["../api", "../mobile", "../web"], "hosts": ["api.example.com"], "ignore": ["GET /health"] }
```

## Limits

- With an API file, a finding means that the app and the file disagree. The file may be the one that is out of date. A field that is read but not listed is therefore a warning, not an error.
- When a Laravel API is found, an API file is used only if you name it.
- When a value is only known at run time, the tool says "unknown" or "not read" and does not guess. `stats` lists these places.
- It compares field names, not types. A number sent as text is not caught.
- Call order and counts come from the code, not from running the app. "From 2 places" means two places in that screen's code.
- `unused` is a list to check, not a list to delete. Another app, a webhook or code that could not be read may still need it.
- Screens are found from function calls, imports and class names, so the map can miss one or list one that only includes the component.
- Not supported yet: raw Eloquent models as responses, Fractal transformers, Spatie Data, freezed and json_serializable models, GraphQL, Inertia.
- Angular, Svelte and React Native have only been tried on small samples.

## Development

```
npm install
npm test
```

`src/laravel.js` and `src/openapi.js` read the API, `src/dart.js` and `src/js.js` read the apps, and `src/core.js` matches and compares them. Every fix for a wrong result should come with a sample in `test/fixture`.

## License

MIT
