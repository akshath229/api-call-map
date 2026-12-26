# Changelog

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
