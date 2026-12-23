# 売上トレンドサイト 自動更新

TikTok Shop Partner Center の動画売上を取り、パスワード付きのページ2つ（社内用＝クリエイター別＋商品別、公開用＝商品別のみ）を作って Vercel に公開します。

## 必要なもの
- Mac、Node.js 20 以上
- Partner Center（MCNロール）にログインした Google Chrome。「表示 → 開発 / 管理 → Apple Events からの JavaScript を許可」をオン
- Vercel アカウント（一度 `npx vercel login`）
- 名簿を使う場合: Google のサービスアカウントの鍵（`discord-role-bot/google-service-account.json`）。名簿シートをそのアドレスに「閲覧者」で共有する。鍵は各自で作る

## 設定
`discord-role-bot/trend-update.js` の次の2つを自分の値にする。
- `PARTNER_ID`: Partner Center のパートナーID（画面を開いたときの通信の partner_id）
- `CAP_SHEET`: 名簿のスプレッドシートID。「クリエイター別」タブの A5 以下にハンドルを並べる（読めない・100人未満のときは、名簿を使わず全員が対象）

公開先の名前は同じファイルの `SITES` の `project`。自分の名前に変える。

## 動かし方
```bash
cd discord-role-bot
npm install
npm test
node trend-update.js --dry --force
node trend-update.js --force
```
`--dry` は公開せずページ作成まで。パスワードは初回に自動で作られ、`output/creator-pages/_src/` の `.internal-password`（社内用）と `.public-password`（公開用）に入ります。変えるときは中身を書き換えて再実行します。

## 定時実行（月・水・金 15:05〜19:05）
`discord-role-bot/launchd/com.example.discord-trend-update.plist` の `YOUR_NAME` と node の場所を自分の環境に直し、`~/Library/LaunchAgents/` に置いて `launchctl bootstrap gui/$(id -u) そのファイル`。

## 注意
- 社内用ページには個人ごとの売上が載ります。共有先を社内に限ってください。
- Partner Center の画面や内部APIが変わると動かなくなることがあります。
