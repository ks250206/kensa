---
title: エラー表現と分類
description: Issue の構造、JSON Pointer、エラーコード一覧、IssueKind による原因分類、UI や API での返し方。
---

Kensa は人間向けの固定エラー文言を埋め込まず、機械可読な `kensa.Issue` の配列を返します。これにより、アプリケーション側で日本語・英語の切り替え、画面ラベルに合わせた文言生成、HTTP ステータスコードの決定を柔軟に行えます。

## `Issue` の構造と JSON Pointer

検証に失敗した各問題は `kensa.Issue` として表されます。

```shiki
pub struct Issue {
  pub path: String,
  pub code: String,
  pub args: Array[String],
}
```

- `path`：**RFC 6901 JSON Pointer** です。
  - ルート自身は空文字列 `""` です。
  - オブジェクトの項目は `/name`、入れ子や配列要素は `/guests/1/name` のように表されます。
  - キー名に `~` や `/` が含まれる場合は RFC 6901 に従ってエスケープされます（`~` → `~0`、`/` → `~1`）。たとえばキー名 `"a/b~"` が配列の添字 `1` にある場合、パスは `"/1/a~1b~0"` になります。
- `code`：エラーの種類を示す安定した識別子文字列です。
- `args`：メッセージ組み立てに必要な補足情報（境界値・選択肢一覧・期待する型名・比較対象のパスなど）の配列です。

## 検査順序と連鎖エラーの抑止

Kensa は入力のキー順序に左右されず、常に決定的な順序で `Issue` を収集します。

1. **レコードのフィールドを宣言順に検査**：各フィールドで、重複宣言チェック → 重複入力チェック → 欠落・既定値処理 → `null` 判定または型・ルール検査の順に進みます。
2. **規則を宣言順に評価**：`TextRule` / `IntRule` は配列に並べた順で全ルールを評価します。
3. **配列要素を添字順に検査**：`0`, `1`, `2`, ... の順に全要素を再帰検査します。
4. **未知のキーを名前昇順で報告**：スキーマに宣言されていないキーをキー名の昇順で `code: "unknown"` として追加します。
5. **項目間の制約（`Relation`）を宣言順に評価**：比較対象のどちらかが欠落・`null`・型エラー・制約違反で有効な整数になっていない場合、その比較だけは自動的に省略されます。

この仕組みにより、たとえば `start` が型エラーのときに `Relation.After("end", "start")` の無意味な二次エラーが連鎖するのを防ぎます。

## エラーコード一覧

| `Issue.code` | `Issue.args` の内容 | `Issue.kind()` | 発生する状況 |
| --- | --- | --- | --- |
| `min_length` | `[下限文字数の文字列]` | `Violation` | 文字列の Unicode スカラー値数が `MinLength(n)` 未満 |
| `max_length` | `[上限文字数の文字列]` | `Violation` | 文字列の Unicode スカラー値数が `MaxLength(n)` 超過 |
| `one_of` | `選択肢の文字列配列` | `Violation` | 文字列が `OneOf(options)` のいずれとも一致しない |
| `minimum` | `[下限値の文字列]` | `Violation` | 整数が `Minimum(n)` 未満 |
| `maximum` | `[上限値の文字列]` | `Violation` | 整数が `Maximum(n)` 超過 |
| `type` | `[期待する型名]`（`"string"` / `"integer"` / `"boolean"` / `"array"` / `"object"`） | `Violation` | 値の型がスキーマと一致しない（フォーム変換失敗を含む） |
| `required` | `[]` | `Violation` | `Presence.Required` のフィールドが欠落している |
| `null` | `[]` | `Violation` | `nullable: false` のフィールド、または非レコード位置に `null` が渡された |
| `unknown` | `[]` | `Violation` | `Schema.Record` に宣言されていないキーが含まれている |
| `after` | `[比較相手の JSON Pointer]`（例：`["/start"]`） | `Violation` | `Relation.After(later, earlier)` で `later <= earlier` となった |
| `duplicate` | `[]` | `Malformed` | 配列（`Schema.Items`）以外のフィールド名が重複して送信された |
| `json` | `[]` | `Malformed` | `from_json` で JSON 構文エラーまたは重複キーが発生した（`path: ""`） |
| `decode` | `[]` | `Misconfigured` | 検証後の値を出力型 `T: Codec` へデコードできなかった（`path: ""`） |
| `schema` | `[重複フィールド名]` / `[later, earlier]` / `["object"]` | `Misconfigured` | レコード内のフィールド名重複、`Relation.After` の対象が未宣言または非整数、`from_form` に `Schema.Record` 以外を渡した |

## 失敗の種類を判定する（`Issue.kind` / `classify`）

各 `Issue` には `issue.kind() -> kensa.IssueKind` があり、エラー配列全体の原因は `kensa.classify(issues) -> Option[kensa.IssueKind]` で判定できます。

```shiki
pub enum IssueKind {
  Malformed,
  Violation,
  Misconfigured,
}
```

| `IssueKind` | 該当する `code` | 意味と対応の目安 |
| --- | --- | --- |
| `Misconfigured` | `"schema"`, `"decode"` | アプリ側のスキーマ定義不備、または出力型との不一致（開発時に直すべきバグ・サーバー設定ミス） |
| `Malformed` | `"json"`, `"duplicate"` | リクエストの構文不正や重複送信など、入力構造の破損 |
| `Violation` | 上記以外すべて | 必須欠落・型違い・範囲外・項目間制約違反などの入力値エラー |

`kensa.classify(issues)` は元の `issues` の並び順や要素を変更せずに全体を判定します。

- `issues` が空配列なら `None` を返します。
- 複数の種類が混在する場合は **`Misconfigured` > `Malformed` > `Violation`** の優先順位で 1 つを返します。

## UI での多言語メッセージ表示

`examples/booking/src/main.shiki` のように、`(problem.path, problem.code)` と `problem.args` を使ってアプリ側で文言を組み立てます。

```shiki
// アプリ側が項目ラベルと言語を選択してメッセージを作る
fn message(problem: kensa.Issue, ja: Bool) -> String {
  match (problem.path, problem.code) {
    ("/name", "min_length") => if ja { "氏名を入力してください。" } else { "Enter your name." },
    ("/count", "minimum") => if ja {
      "人数は" + problem.args[0] + "人以上にしてください。"
    } else {
      "Enter at least " + problem.args[0] + " guest."
    },
    ("/end", "after") => if ja { "終了は開始より後にしてください。" } else { "End must be after start." },
    _ => if ja { "入力を確認してください。" } else { "Check this field." },
  }
}
```

同じ `Issue` 配列から、フォームの各入力欄（例：[Iroha](https://ks250206.github.io/iroha/) のフィールド部品）へ `path` ごとにエラー文言を紐づけて表示できます。

## API レスポンスでの返し方

HTTP ステータスの選択はアプリケーションのポリシーに委ねられていますが、`kensa.classify(issues)` を使うと一貫した分岐が書けます。

```shiki
fn status_for(issues: Array[kensa.Issue]) -> Int {
  match kensa.classify(issues) {
    Some(kensa.IssueKind.Misconfigured) => 500,
    Some(kensa.IssueKind.Malformed) => 400,
    Some(kensa.IssueKind.Violation) => 422,
    None => 200,
  }
}
```

`classify` を呼んだ後も元の `issues` 配列はそのまま保たれるため、`Violation` のときは `issues` の `path`・`code`・`args` をそのまま構造化エラーレスポンスとして返せます。`Misconfigured` のときは内部のスキーマ不備をクライアントへ露出せずログへ記録する、といった切り分けも容易です。
