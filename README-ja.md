[English](README.md)

# school.snkisk.com

school.snkisk.comは通信制高校のスクーリング時間や放送視聴課題を管理するためのWebアプリケーションです。

## ローカル試作版

1学期分の架空の科目を100件まで登録し、科目ごとに[初期課題数を試算](src/domain/calculation/README.md)できます。[ローカルD1 API](src/server/README.md) はこのPCの `.wrangler/local` に学期のデータを保存します。更新前に旧版のサーバーを止め、このフォルダーをバックアップしてください。初回起動時に旧版の科目を一度だけ取り込み、元のデータも残します。認証は未実装で、一般公開していません。サーバーはこのPCからのみ接続できる設定のまま、架空データだけで試してください。

1. Node.js 24 と npm を用意し、`npm ci --ignore-scripts` を実行します。
2. `npm run dev` で表示されたローカルURLを開きます。「科目を追加」で科目名、必要10、実施7を入力すると3枚と表示されます。保存して再読み込みし、実施を8に変更すると2枚になります。もう1科目を追加し、一覧の行を選んで編集や削除を試せます。免除上限が不明なら空欄のままにします。0は免除なしです。
3. `npm run verify` で Biome、型チェック、Vitest、Vite による画面のビルドを実行します。テストのみの場合は `npm test` を使います。[GitHub Actions](.github/workflows/verify.yml) でも main 向けのPRと main へのpushで同じ検証を実行します。

`dist/` には画面だけが出力されます。保存を試すときは開発サーバーを使ってください。
