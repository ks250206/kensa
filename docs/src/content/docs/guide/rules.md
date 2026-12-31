---
title: 検証ルールとスキーマ設計
description: Kensa の Schema・TextRule・IntRule・Relation・Field でデータ構造と制約を表現する方法。
---

Kensa の検証規則はすべて `kensa.Schema` の値として組み立てます。スキーマ自体が公開データ構造であるため、検証の実行だけでなく、外部ツールからのメタデータ参照にもそのまま利用できます。

## スキーマの基本型

| スキーマ定義 | 対象の値 | 備考 |
| --- | --- | --- |
| `Schema.Text(rules)` | 文字列 | `Array[TextRule]` で文字数・選択肢を制約 |
| `Schema.Integer(rules)` | 整数 | `Array[IntRule]` で下限・上限を制約 |
| `Schema.Flag` | 真偽値 | `Bool` 値を受け取る |
| `Schema.Items(item)` | 配列 | 全要素に同じ `Schema` を適用 |
| `Schema.Record(fields, relations)` | オブジェクト | 名前付きフィールド列と項目間制約を持つ。入れ子可 |

## 文字列ルール（`Schema.Text` / `TextRule`）

`Schema.Text` には `TextRule` の配列を渡します。規則は配列の**宣言順**にすべて評価され、複数に違反した場合はすべて `Issue` として報告されます。

```shiki
let city = kensa.Schema.Text([
  kensa.TextRule.MinLength(1),
  kensa.TextRule.MaxLength(8),
  kensa.TextRule.OneOf(["東京", "大阪"]),
])
```

- `TextRule.MinLength(n)`：文字列長が `n` 未満なら `code: "min_length"`、`args: [n.to_string()]`
- `TextRule.MaxLength(n)`：文字列長が `n` を超えるなら `code: "max_length"`、`args: [n.to_string()]`
- `TextRule.OneOf(options)`：`options` のいずれとも完全一致しなければ `code: "one_of"`、`args: options`

:::tip[文字数の数え方]
`MinLength` と `MaxLength` は UTF-8 のバイト長ではなく、**Unicode スカラー値の個数**（`String.len()`）で判定します。たとえば `"北海道"` は 3 文字として数えられます。
:::

## 整数ルール（`Schema.Integer` / `IntRule`）

`Schema.Integer` には `IntRule` の配列を渡します。上下限はいずれも**境界を含みます**（`Minimum(1)` は `1` を許可、`Maximum(10)` は `10` を許可）。

```shiki
let count = kensa.Schema.Integer([
  kensa.IntRule.Minimum(1),
  kensa.IntRule.Maximum(10),
])
```

- `IntRule.Minimum(n)`：`value < n` なら `code: "minimum"`、`args: [n.to_string()]`
- `IntRule.Maximum(n)`：`value > n` なら `code: "maximum"`、`args: [n.to_string()]`

制約を付けずに整数であることだけを確かめたい場合は、空配列 `kensa.Schema.Integer([])` を指定します。

## 真偽値（`Schema.Flag`）

`Schema.Flag` は真偽値を受け取ります。JSON では `true` / `false` のみを許可し（`1` や `"true"` は型エラー）、フォーム入力では `true` / `1` / `on` と `false` / `0` / `off` を真偽値へ変換します。

```shiki
import std.serde
import kensa

let notify = kensa.field("notify", kensa.Schema.Flag).with_default(serde.Bool(false))
```

## 配列とネスト構造（`Schema.Items` / `Schema.Record`）

`Schema.Items(item)` は配列の各要素を添字順（`0`, `1`, ...）に同じスキーマ `item` で検証します。`Schema.Record` と自由に組み合わせることで、オブジェクトの配列や入れ子のオブジェクトを表現できます。

```shiki
let list_spec = kensa.Schema.Items(
  kensa.Schema.Record([
    kensa.field("name", kensa.Schema.Text([kensa.TextRule.MinLength(1)])),
    kensa.field("count", kensa.Schema.Integer([kensa.IntRule.Minimum(1)])),
  ], []),
)
```

配列の 2 番目（添字 `1`）の `name` に違反があった場合、`Issue.path` は `/1/name` のように位置を特定できる JSON Pointer になります。

レコードに宣言されていない未知のキーが含まれている場合、そのキーはキー名の昇順で `code: "unknown"` として報告されます。

## 項目間の比較と時刻・期間の検証（`Relation.After`）

Kensa には独立した日時専用スキーマ型はなく、時刻や日付の前後関係は**整数フィールド**（時間帯・分単位のオフセット・Unix タイムスタンプなど）としてモデル化し、`Relation.After(later, earlier)` で比較します。

```shiki
fn booking_schema() -> kensa.Schema {
  kensa.Schema.Record([
    kensa.field("name", kensa.Schema.Text([kensa.TextRule.MinLength(1)])),
    kensa.field("count", kensa.Schema.Integer([kensa.IntRule.Minimum(1)])),
    kensa.field("start", kensa.Schema.Integer([])),
    kensa.field("end", kensa.Schema.Integer([])),
  ], [kensa.Relation.After("end", "start")])
}
```

`Relation.After(later, earlier)` の振る舞いは次の通りです。

- 同じレコード内の有効な整数フィールド同士で **`later > earlier`** を要求します。同値（`end == start`）も違反になります。
- 違反時は `later` 側のパス（例：`/end`）に `code: "after"`、`args: ["/start"]`（比較相手のパス）を報告します。
- `later` または `earlier` が欠落・`null`・型エラーや範囲エラーだった場合は、その比較だけを自動的に省略します（関係のない連鎖エラーを防ぎます）。
- 指定したフィールド名が未宣言、または `Schema.Integer` 以外の型だった場合は、レコード自身のパスで `code: "schema"`、`args: [later, earlier]` を報告します。

## 必須・任意・既定値・`null` 許容（`Field` / `Presence`）

`kensa.field(name, schema)` で作った `Field` は、既定で**必須（`Presence.Required`）かつ `null` 不可（`nullable: false`）**です。メソッドチェーンで欠落時と `null` の扱いを個別に指定できます。

| メソッド | 変更される設定 | 振る舞い |
| --- | --- | --- |
| `.optional()` | `presence: Presence.Optional` | キーが欠落していてもエラーにせず、出力にもキーを追加しない |
| `.with_default(value)` | `presence: Presence.DefaultValue(value)` | キーが欠落しているときだけ `value` を補い、補った値もスキーマで検証する |
| `.allow_null()` | `nullable: true` | 明示的な `null` をエラーにせずそのまま通す |

### 独立した 2 つの軸と `Option[Option[T]]`

- `.optional()` と `.with_default(value)` はどちらも `presence` を書き換えるため、**最後に呼んだ方**が有効になります。
- `.allow_null()` は `presence` とは**独立したフラグ**（`nullable`）を設定します。したがって「欠落なら既定値を入れるが `null` は拒否する」「欠落も `null` も許して両者を区別する」といった組み合わせが可能です。
- 既定値に対しても通常の検証が走るため、スキーマの制約に反する既定値（例：`Minimum(1)` に `serde.Int(0)`）を設定すると検証時にエラーが返ります。

欠落と明示的な `null` を出力型で読み分けるには、`Option[Option[T]]` を使います。

```shiki
import std.serde
import kensa

pub struct Options {
  pub alias: Option[Option[String]],
  pub active: Bool,
}

fn options_schema() -> kensa.Schema {
  kensa.Schema.Record([
    kensa.field("alias", kensa.Schema.Text([])).optional().allow_null(),
    kensa.field("active", kensa.Schema.Flag).with_default(serde.Bool(true)),
  ], [])
}
```

- `{}` の場合：`alias` は `None`（欠落）、`active` は既定値 `true`
- `{"alias": null, "active": false}` の場合：`alias` は `Some(None)`（明示的 `null`）、`active` は `false`
- `{"active": null}` の場合：`active` に `.allow_null()` がないため `code: "null"` エラー

## スキーマメタデータの読み取り

`Schema`・`Field`・`Presence`・`TextRule`・`IntRule`・`Relation` はすべて公開型です。[keiyaku](https://github.com/ks250206/keiyaku) などの生成ツールやフォームビルダーは、定義済みのスキーマをパターンマッチで走査して制約情報を取り出せます。

```shiki
let kensa.Schema.Record(fields, relations) = booking_schema() else {
  return ()
}
// fields[0].name == "name"
// fields[0].nullable == false
// fields[0].presence は kensa.Presence.Required
// relations[0] は kensa.Relation.After("end", "start")
```
