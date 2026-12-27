# Changelog

## 0.4.0 (beta)

- `old-app`: do the app versions that people still have work with today's API? Finds the latest released versions by itself, or checks the one you name. Says for each endpoint whether a small fix, a new field name, the old route or a new endpoint is needed. `--html` writes it as a page, and `map --old-app` adds it to the map
- `diff <branch>`: what your changes break
- Reads required fields when a Laravel request keeps its rules in a variable
- A wrong method is no longer missed when the start of the URL is held in a variable

## 0.3.0 (beta)

- Works with any API that has an OpenAPI 3 or Swagger 2 file, not only Laravel
- Reads more calling styles: `useSWR`, `request({ url, method })`, `$.ajax`, Nuxt's `$get`, generated clients, and wrappers that take the method or a part of the URL
- Follows both sides of a URL such as `isMovie ? '/movie/1' : '/tv/1'`
- Leaves out server code that sits in the same package as the app
- Fewer wrong findings for URLs whose start could not be read

## 0.2.0 (beta)

- `unused`: params the API ignores, response fields nobody reads, endpoints nobody calls
- Clearer instructions for AI coding agents

## 0.1.0 (beta)

First public version: `check`, `who`, `impact`, `page`, `map` and `stats` for Laravel APIs with Flutter and TypeScript apps.
