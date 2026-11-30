# ChronoAnchor build brief

React single-page app for GitHub Pages at `https://axelau.github.io/chrono-anchor/` (base path `/chrono-anchor/`).

## Shape

- Vite + React + TypeScript. `vite.config.ts` sets `base: '/chrono-anchor/'`.
- `src/ChronoAnchorApp.tsx` is the full prototype UI: Apple monotone palette, 時間軸 / 記憶遊樂場, dark and light theme, keyword search, decade and pillar filters, year-dot timeline, 年份事件配對 (both directions), 啤牌滑動重溫, spaced-repetition mastery, XP, and streak.
- Event copy is not part of the bundle. The app fetches `data/index.json`, then `data/YYYY.json`, at runtime.
- Canonical JSON lives in `data/`. `npm run build` copies it to `public/data/` so Vite emits `dist/data/`. Do not keep a second edited copy.
- Pending years (status other than `ready`, or a failed fetch) render as 待補. Do not invent events.
- Only theme, mastery, XP, and streak use `localStorage`. Content does not.

## Pages

`.github/workflows/pages.yml` installs Node, runs `npm ci` and `npm run build`, and uploads `dist/` with `actions/upload-pages-artifact` and `actions/deploy-pages`. Triggers: push to `main`, and `workflow_dispatch`. Concurrency group `pages`, `cancel-in-progress: false`. No Jekyll build. `.nojekyll` is included via `public/`.
