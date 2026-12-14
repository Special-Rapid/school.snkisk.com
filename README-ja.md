[English](README.md)

# school.snkisk.com

school.snkisk.comは通信制高校のスクーリング時間や放送視聴課題を管理するためのWebアプリケーションです。

## 開発

最初の実装範囲は[初期課題数の試算](src/domain/calculation/README.md)です。登録画面、保存、本番公開は今後の作業です。

Node.js 24 と npm を用意し、`npm ci --ignore-scripts` の後に `npm run verify` を実行します。Biome による書式確認と静的解析、型チェック、Vitest によるテストの後、TypeScript を `dist/` に出力します。計算テストだけを実行する場合は `npm test` を使います。[GitHub Actions](.github/workflows/verify.yml) でも main 向けの PR と main への push で同じ検証を実行します。
