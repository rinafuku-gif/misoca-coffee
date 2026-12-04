---
paths:
  - "src/shared/notion/**/*.ts"
  - "src/features/**/*.ts"
  - "src/app/api/**/*.ts"
---

# 外部API連携ルール（Notion・EmDash・Google カレンダー・Stripe）

- 外部APIのレスポンスは型を確かめてから使う（zod などで検証し、素のキャストに頼らない）
- APIキーはコードに直接書かない。環境変数を使用する
- Notion DB のプロパティ名、EmDash の公開API の項目を変える場合は事前確認を取る
- 価格・合計はサーバー側（EmDash の見積もり）で決める。ブラウザから来た金額を信用しない
