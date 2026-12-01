# Refinement regression checks

Run with Node.js 24 or later. The Canvas test uses `@napi-rs/canvas` as a development-only dependency; the browser application remains dependency-free.

```sh
npm install --no-save --package-lock=false @napi-rs/canvas
node --test tests/*.test.mjs
```

The checks cover transparent passes, added and erased boundaries, preservation of both fill colors after a merge, separate detail lines, brush history, lower-pass isolation, the two-pass limit, exact save/reload compositing, and same-ID atomic saves with stale-tab rejection. Storage uses an IndexedDB transaction test double. These are not iPad or browser layout tests.
