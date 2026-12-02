# React islands

React powers **only the new features** (media attachments, co-code doubts, code
answers, live sessions). Every existing page stays vanilla and untouched.

```
react/src/main.jsx   island bootstrap: creates its own host element, mounts Shell
react/src/Shell.jsx  island host — renders nothing until a feature activates
react/src/lib/bridge.js  re-exports the legacy api.js/store.js (no duplicated logic)
react/src/styles/island.css  styles scoped under #studnt-react-root only
```

The build writes a single file into `frontend/react/dist/`:

```bash
cd react
npm install       # once
npm run build     # one-shot
npm run watch     # rebuild on change while developing
```

Existing pages load the result with one tag:

```html
<script type="module" src="react/dist/studnt-react.js"></script>
```

There is no Vite dev server on purpose. The islands mount into vanilla pages, so
the real workflow is `npm run watch` here plus the normal static server for
`frontend/` (`python -m http.server 5500`).

`frontend/react/dist/` is committed so the site keeps working with plain static
hosting and needs no build step on deploy.
