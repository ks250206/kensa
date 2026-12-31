---
title: JSON とフォームの共通検証
description: 同じ Schema で JSON とフォームを検証する仕組み、型変換ルール、ネスト入力、およびカスタム検証の組み立て方。
---

Kensa の核となる設計は、**API 向けの JSON** と **Web フォームのキー・値ペア** を同じ `kensa.Schema` で検証し、同一の型付き値または同一形式の `Array[kensa.Issue]` を返すことです。

## 同じスキーマから同じ結果を得る

次の例では、JSON 文字列とフォームのペア配列のそれぞれから `Booking` を組み立て、検証結果が完全に一致することを確認しています。

```shiki
import kensa

pub struct Booking {
  pub name: String,
  pub count: Int,
  pub start: Int,
  pub end: Int,
}

fn booking_schema() -> kensa.Schema {
  kensa.Schema.Record([
    kensa.field("name", kensa.Schema.Text([kensa.TextRule.MinLength(1)])),
    kensa.field("count", kensa.Schema.Integer([kensa.IntRule.Minimum(1)])),
    kensa.field("start", kensa.Schema.Integer([])),
    kensa.field("end", kensa.Schema.Integer([])),
  ], [kensa.Relation.After("end", "start")])
}

fn demo() {
  let spec = booking_schema()
  let raw = "{\"name\":\"葵\",\"count\":2,\"start\":9,\"end\":10}"
  let pairs = [("name", "葵"), ("count", "2"), ("start", "9"), ("end", "10")]

  let api = kensa.from_json[Booking](spec, raw).unwrap()
  let form = kensa.from_form[Booking](spec, pairs).unwrap()
  assert Json.encode(api).unwrap() == Json.encode(form).unwrap()
}
```

入力のキー順序が異なっていても、エラーは常にスキーマの宣言順で返るため、JSON とフォームのどちらで送信されても同じ順序・同じ `path`・同じ `code` でエラーを扱えます。

## JSON 入力の扱い（`from_json`）

`kensa.from_json[T](spec, source)` は、入力文字列を `std.serde.parse_json` で厳密に解析したうえで検証し、既定値を補った結果を `Json.decode[T]` で型 `T` に変換します。

- **暗黙の型変換は行いません**：`Schema.Integer` に対して `"2"`（文字列）や `2.0`（小数）を渡すと `code: "type"`、`args: ["integer"]` になります。`Schema.Flag` に `1` を渡した場合も `code: "type"`、`args: ["boolean"]` です。
- **構文エラーと重複キー**：JSON として解析できない文字列や重複キーを含むオブジェクトは、`std.serde.parse_json` が失敗するため、ルートパス `""` で `code: "json"`（`IssueKind.Malformed`）が返ります。
- **最上位スキーマは自由**：レコードだけでなく、`Schema.Items` や `Schema.Integer` などを最上位に指定して検証することもできます。

## フォーム入力の変換ルール（`from_form`）

`kensa.from_form[T](spec, pairs)` は、URL デコードやマルチパート解析が終わった後の `Array[(String, String)]` を受け取ります。HTTP リクエスト本文のパース自体はサーバー側（[Michi](https://ks250206.github.io/michi/) など）が担当します。

:::caution[最上位は `Schema.Record` が必要]
`from_form` は名前付きフィールドの集合を扱うため、最上位スキーマは `Schema.Record` である必要があります。それ以外のスキーマを渡すと `Issue { path: "", code: "schema", args: ["object"] }`（`IssueKind.Misconfigured`）を返します。
:::

各フィールドのスキーマに応じて、フォームの文字列値は検証前に次のように変換されます。

| フィールドのスキーマ | フォーム文字列からの変換ルール | 変換できない場合 |
| --- | --- | --- |
| `Schema.Text(_)` | そのまま文字列として扱う（前後の空白も保持。`"null"` も文字列 `"null"`） | 常に文字列として受理 |
| `Schema.Integer(_)` | `String.to_int()` で整数に変換 | 文字列のまま残し、通常の型検査で `type` (`"integer"`) を報告 |
| `Schema.Flag` | `"true"` / `"1"` / `"on"` → `true`、`"false"` / `"0"` / `"off"` → `false` | 文字列のまま残し、通常の型検査で `type` (`"boolean"`) を報告 |
| `Schema.Record(_, _)` / `Schema.Items(_)` | 値全体を JSON 文字列として `std.serde.parse_json` で解析 | 文字列のまま残し、通常の型検査で `type` を報告 |

変換に失敗した値をその場で止めず `serde.Text(raw)` のまま残すことで、配列要素 `/ids/1` を含め、後続の型検査がすべての誤りを正しい JSON Pointer でまとめて報告できるようになっています。

### 配列と入れ子レコードの送信

フォームでは次のように複数値と入れ子構造を表現します。

- **配列（`Schema.Items`）**：同じ名前のペアを複数回渡すと、送信順に配列へまとめられます。各要素は要素スキーマに従って個別変換されるため、途中の 1 要素だけが不正でも `/ids/1` のように添字付きのエラーが返ります。
- **配列以外の重複キー**：`Schema.Items` 以外のフィールド名が 2 回以上現れた場合、そのフィールドは `code: "duplicate"`（`IssueKind.Malformed`）となり、以降の値検査は省略されます。
- **入れ子のレコードや配列の中の配列**：値として JSON 文字列を渡します。

```shiki
import kensa

pub struct Group {
  pub ids: Array[Int],
  pub lead: Booking,
}

fn group_schema() -> kensa.Schema {
  kensa.Schema.Record([
    kensa.field("ids", kensa.Schema.Items(kensa.Schema.Integer([]))),
    kensa.field("lead", booking_schema()),
  ], [])
}

fn parse_group() -> Result[Group, Array[kensa.Issue]] {
  let lead_json = "{\"name\":\"Ada\",\"count\":1,\"start\":9,\"end\":10}"
  kensa.from_form[Group](group_schema(), [
    ("ids", "7"),
    ("lead", lead_json),
    ("ids", "2"),
  ])
}
```

この例では `g.ids` は `[7, 2]` にデコードされ、`lead` の内部の既定値補完や `Relation.After` 検証も JSON と同様に適用されます。

## `std.serde.Value` を直接検証する（`validate`）

型 `T` へのデコードを行わず、すでに解析済みの `std.serde.Value` を検査して既定値を補完したい場合は `kensa.validate` を使います。

```shiki
import std.serde
import kensa

let raw = serde.parse_json("[{\"name\":\"東京\"}]").unwrap()
let normalized: Result[serde.Value, Array[kensa.Issue]] = kensa.validate(spec, raw)
```

`validate` は欠落フィールドと明示的 `null` の違いを保持したまま、既定値の挿入と再帰検証を行った `serde.Value` を返します。

## アプリ独自のカスタム検証を組み立てる

Kensa の `Schema` は、JSON / フォーム間の共通化とメタデータ公開（[Keiyaku](https://ks250206.github.io/keiyaku/) などからの参照）を重視して、固定されたデータ構造として設計されています。クロージャやデータベース参照を伴う業務固有の検証は、Kensa で型安全な値を受け取った**後段**に重ねるのが自然な構成です。

独自の検証エラーも `kensa.Issue` で表現すれば、フロントエンドや API レスポンスのエラー形式を完全に統一できます。

```shiki
import kensa

fn validate_booking(
  pairs: Array[(String, String)],
  max_capacity: Int,
) -> Result[Booking, Array[kensa.Issue]] {
  let booking = kensa.from_form[Booking](booking_schema(), pairs)?
  let mut extra: Array[kensa.Issue] = []
  if booking.count > max_capacity {
    extra = extra.push(kensa.Issue {
      path: "/count",
      code: "capacity_exceeded",
      args: [max_capacity.to_string()],
    })
  }
  if extra.is_empty() { Ok(booking) } else { Err(extra) }
}
```

独自の `code` を付けた `Issue` は、`Issue.kind()` において自動的に `IssueKind.Violation` と判定されます。

### `std.schema` との使い分け

Shiki 標準ライブラリの `std.schema` は JSON Schema の仕様に沿った検証に利用できます。一方、既定値の挿入・フォーム入力の型変換・入力欄ごとの安定したエラーコードと失敗分類が必要な場面では Kensa を使います。
