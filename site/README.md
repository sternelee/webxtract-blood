# webxtract-blood website

Static official site. No build step and no external runtime dependencies.

```sh
node site/serve.mjs          # http://127.0.0.1:4173
```

- `index.html` — landing page, live demo, pipeline, API and benchmark sections
- `style.css` — dark Blood theme, Blood Mono type, responsive layout
- `app.js` — browser-side WASM demo (`assets/webxtract/browser.js`)
- `samples.js` + `assets/samples/*.html` — editable example pages
- `assets/webxtract/` — copied from `npm/dist/` (`core.js`, `browser.js`, `webxtract.wasm`, `batch-browser.js`)
- `assets/fonts/` — [Blood Mono](https://robinbraemer.github.io/blood-mono/) by Robin Braemer, SIL Open Font License (`OFL.txt`)

When the npm WASM artifact is rebuilt, refresh the site copies:

```sh
cp npm/dist/core.js npm/dist/browser.js npm/dist/webxtract.wasm npm/dist/batch-browser.js site/assets/webxtract/
```
