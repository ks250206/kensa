# 変更履歴

0.x の間は、公開 API を互換性なく変更することがあります。

## 未リリース

最初のリリース 0.1.0 に含める変更です。

### 追加

- JSON とフォームを同じスキーマで検証し、型付きの値または項目ごとのエラーを返す `from_json`・`from_form`・`validate` ([#2](https://github.com/ks250206/kensa/pull/2))
- 失敗を設定不備・読み取り不正・制約違反に分ける `Issue.kind()` と `classify` ([#4](https://github.com/ks250206/kensa/pull/4))

### 変更

- 対応する Shiki CLI を v0.14.1 に更新
- MIT ライセンスを明記
