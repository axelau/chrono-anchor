# ChronoAnchor 時間錨點

1990–2027 嘅時間軸同記憶遊樂場。介面係 React 單頁應用；事件內文喺 `data/index.json` 同 `data/YYYY.json`，由瀏覽器即時讀取，唔會寫死喺程式入面。

線上：https://axelau.github.io/chrono-anchor/

本地：

```bash
npm ci
npm run dev
```

`npm run build` 會將 `data/` 複製去 `public/data/`，再用 Vite 打包。GitHub Pages 由 `.github/workflows/pages.yml` 建置 `dist/` 後發佈，網站根路徑係 `/chrono-anchor/`。
