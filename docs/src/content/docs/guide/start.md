---
title: 導入とはじめの一歩
description: Kensa をプロジェクトに追加し、JSON とフォームの最初の入力検証を動かす手順。
---

**Kensa（検査）** は、Shiki で JSON とフォームに同じ入力規則を適用するための検証ライブラリです。標準ライブラリの `std.serde` と `Json.decode` のみを使い、外部依存はありません。

- **入力の統一**：1 つの `kensa.Schema` から `from_json` と `from_form` の両方を実行できます。
- **型安全な出力**：検証と既定値の補完を通過した値だけを、指定した型 `T: Codec` として受け取れます。
- **欄ごとのエラー**：失敗時はすべての違反を `Array[kensa.Issue]` として JSON Pointer 付きで返します。

:::note
Kensa は Shiki CLI **v0.15.2**（Edition 2026、Linux x86_64）で動作確認されています。
:::

## インストールと `shiki.toml` の設定

隣のディレクトリに `kensa` をチェックアウトしている場合、利用側のプロジェクトで次のコマンドを実行して依存関係を追加します。

```sh
shiki add kensa --path ../kensa
```

`shiki.toml` には次のように `[dependencies]` が記述されます。

```toml
[package]
name = "my_app"
version = "0.1.0"
edition = "2026"

[dependencies]
kensa = { path = "../kensa" }
```

## 最初のバリデーション

名前（1 文字以上）と人数（1 以上）を受け取る `Guest` 構造体を定義し、JSON とフォームの両方から同じスキーマで検証する例です。

```shiki
import kensa

pub struct Guest {
  pub name: String,
  pub count: Int,
}

fn guest_schema() -> kensa.Schema {
  kensa.Schema.Record([
    kensa.field("name", kensa.Schema.Text([kensa.TextRule.MinLength(1)])),
    kensa.field("count", kensa.Schema.Integer([kensa.IntRule.Minimum(1)])),
  ], [])
}

fn main() effects { Console } {
  let spec = guest_schema()
  let json = kensa.from_json[Guest](spec, "{\"name\":\"葵\",\"count\":2}")
  let form = kensa.from_form[Guest](spec, [("name", "葵"), ("count", "2")])
  println(json.unwrap().name)
  println(form.unwrap().count)
}
```

### 出力型 `T: Codec` についての注意点

`from_json[T]` と `from_form[T]` の戻り値は `Result[T, Array[kensa.Issue]]` です。型引数 `T` には `Json.decode` が扱える `Codec` 実装型を指定します。

- 別パッケージで定義する構造体と、デコード対象となる各フィールドには **`pub`** を付けてください。
- スキーマと出力型の整合性は、検証が通った後のデコード時に確認されます。型が合わない場合は `code: "decode"`（`IssueKind.Misconfigured`）のエラーになります。
- 構造体へデコードせず、検証と既定値の補完だけを `std.serde.Value` のまま行いたい場合は `kensa.validate(spec, value)` を使います。

## リポジトリ付属のサンプルを試す

リポジトリのルートでは、会議室予約を題材にした `examples/booking` をそのまま実行できます。

```sh
shiki run examples/booking
```

このサンプルは、まず正常な予約を JSON とフォームの両方から読み込んで結果が一致することを検証し、続いて「氏名が空・人数が負・終了時刻が開始時刻より前」という 3 つの誤りを含むフォーム入力を検査して日本語と英語のメッセージを表示します。

```text
葵 2名
/name 氏名を入力してください。 Enter your name.
/count 人数は1人以上にしてください。 Enter at least 1 guest.
/end 終了は開始より後にしてください。 End must be after start.
```

書式・型チェック・lint・テスト・サンプル出力の検証をまとめて実行するには `scripts/check.sh` を使います。

```sh
./scripts/check.sh
```

## 次に読むページ

- [検証ルールとスキーマ設計](../rules/)：`Schema`・`TextRule`・`IntRule`・`Relation`・`Field` の全機能
- [JSON とフォームの共通検証](../forms-and-json/)：入力ごとの変換仕様とカスタム検証の考え方
- [エラー表現と分類](../errors/)：JSON Pointer、エラーコード、`IssueKind` による処理分岐
