# インターバルタイマー PWA

GitHub Pages の `https://freedom5860-star.github.io/interval_timer/` 向けです。

## 配置方法
このフォルダ内のファイル・`icons` フォルダを、GitHub リポジトリ `interval_timer` の公開ルートへ配置してください。
既存のHTMLは `index.html` に置き換えます。

## 更新時
`service-worker.js` の `CACHE_NAME` の末尾バージョンを `v2`, `v3` のように上げると、次回アクセス時に新しいキャッシュへ切り替わります。

## 確認
デプロイ後、次のURLが開けることを確認します。
- `/interval_timer/`
- `/interval_timer/manifest.webmanifest`
- `/interval_timer/service-worker.js`
- `/interval_timer/icons/icon-192.png`

初回はオンラインでページを開き、Service Worker の登録とキャッシュ完了後にオフライン起動を確認してください。
