---
title: API リファレンス
description: kensa モジュールが公開するすべての型・列挙型・構造体・メソッド・関数のリファレンス。
---

`kensa` パッケージ（`src/lib.shiki`）が公開するすべての `pub` シンボルの一覧です。利用時は `import kensa` を記述します（既定値や `validate` で `serde.Value` を扱う場合は `import std.serde` も併記します）。

## 関数

### `field`

```shiki
pub fn field(name: String, schema: Schema) -> Field
```

必須（`Presence.Required`）かつ `null` 不可（`nullable: false`）のレコード項目 `Field` を生成します。

---

### `validate`

```shiki
pub fn validate(spec: Schema, raw: serde.Value) -> Result[serde.Value, Array[Issue]]
```

解析済みの `serde.Value` を `spec` で検証し、`Presence.DefaultValue` の既定値を補完した新しい `serde.Value` を返します。欠落と明示的 `null` の違いを保持します。1 件でも違反がある場合は `Err(issues)` を返します。

---

### `from_json`

```shiki
pub fn from_json[T: Codec](spec: Schema, source: String) -> Result[T, Array[Issue]]
```

JSON 文字列 `source` を `std.serde.parse_json` で厳密に解析し、`validate` を通した値を `Json.decode[T]` で型 `T` に変換します。

- JSON の構文エラーまたは重複キー：`Err([Issue { path: "", code: "json", args: [] }])`
- 検証エラー：`Err(issues)`（宣言順・添字順・未知キー昇順・関係制約順）
- デコード失敗：`Err([Issue { path: "", code: "decode", args: [] }])`

---

### `from_form`

```shiki
pub fn from_form[T: Codec](spec: Schema, pairs: Array[(String, String)]) -> Result[T, Array[Issue]]
```

デコード済みのフォームのキー・値ペア配列を `spec` に従って型変換・検証し、`Json.decode[T]` で型 `T` に変換します。

- 最上位の `spec` は `Schema.Record` である必要があります。それ以外の場合は `Err([Issue { path: "", code: "schema", args: ["object"] }])` を返します。
- `Schema.Items` 型のフィールドは同名キーを送信順に集約して配列にします。それ以外のフィールドの重複キーは `code: "duplicate"` になります。

---

### `classify`

```shiki
pub fn classify(issues: Array[Issue]) -> Option[IssueKind]
```

失敗した検証の `issues` 配列全体を、要素の並び替えや除外を行わずに分類します。

- 空配列の場合：`None`
- 複数の種類が混在する場合：`Misconfigured` > `Malformed` > `Violation` の優先順位で `Some(IssueKind)` を返します。

---

## スキーマとフィールド型

### `Schema`

```shiki
pub enum Schema {
  Text(Array[TextRule]),
  Integer(Array[IntRule]),
  Flag,
  Items(Schema),
  Record(Array[Field], Array[Relation]),
}
```

検証構造を表す公開列挙型です。

| バリアント | 説明 |
| --- | --- |
| `Text(Array[TextRule])` | 文字列と文字列ルールの列 |
| `Integer(Array[IntRule])` | 整数と整数ルールの列 |
| `Flag` | 真偽値（`Bool`） |
| `Items(Schema)` | 配列の全要素に適用する要素スキーマ |
| `Record(Array[Field], Array[Relation])` | 名前付きフィールド列と項目間制約を持つオブジェクト |

---

### `Field`

```shiki
pub struct Field {
  pub name: String,
  pub schema: Schema,
  pub presence: Presence,
  pub nullable: Bool,
}
```

レコードの 1 項目を表す構造体です。通常は `kensa.field(name, schema)` で生成し、次のメソッドで設定を変更します。

#### `Field` のメソッド

```shiki
impl Field {
  pub fn optional(self: Self) -> Field
  pub fn with_default(self: Self, value: serde.Value) -> Field
  pub fn allow_null(self: Self) -> Field
}
```

| メソッド | 説明 |
| --- | --- |
| `optional(self)` | `presence` を `Presence.Optional` に設定し、欠落時にエラーにせずキーも追加しない |
| `with_default(self, value)` | `presence` を `Presence.DefaultValue(value)` に設定し、欠落時に `value` を挿入して検証する。`optional()` とは後勝ち |
| `allow_null(self)` | `nullable` を `true` に設定し、明示的な `null` を許可する。`presence` とは独立 |

---

### `Presence`

```shiki
pub enum Presence {
  Required,
  Optional,
  DefaultValue(serde.Value),
}
```

フィールドが欠落したときの挙動を表します。明示的な `null` の可否は `Field.nullable` で独立に管理されます。

| バリアント | 説明 |
| --- | --- |
| `Required` | 欠落時に `code: "required"` を報告 |
| `Optional` | 欠落を許可し、出力にキーを含めない |
| `DefaultValue(serde.Value)` | 欠落時に指定値を補い、その値にもスキーマ検証を適用 |

---

## 制約型

### `TextRule`

```shiki
pub enum TextRule {
  MinLength(Int),
  MaxLength(Int),
  OneOf(Array[String]),
}
```

文字列に対する制約です。配列の宣言順にすべて評価されます。長さは Unicode スカラー値の個数（`String.len()`）で判定します。

| バリアント | 条件 | 違反時の `code` と `args` |
| --- | --- | --- |
| `MinLength(n)` | `value.len() >= n` | `code: "min_length"`, `args: [n.to_string()]` |
| `MaxLength(n)` | `value.len() <= n` | `code: "max_length"`, `args: [n.to_string()]` |
| `OneOf(options)` | `options.contains(value)` | `code: "one_of"`, `args: options` |

---

### `IntRule`

```shiki
pub enum IntRule {
  Minimum(Int),
  Maximum(Int),
}
```

整数に対する制約です。境界を含みます。

| バリアント | 条件 | 違反時の `code` と `args` |
| --- | --- | --- |
| `Minimum(n)` | `value >= n` | `code: "minimum"`, `args: [n.to_string()]` |
| `Maximum(n)` | `value <= n` | `code: "maximum"`, `args: [n.to_string()]` |

---

### `Relation`

```shiki
pub enum Relation {
  After(String, String),
}
```

同一レコード内の項目同士の関係制約です。

| バリアント | 説明 |
| --- | --- |
| `After(later, earlier)` | `later` と `earlier` がどちらも有効な整数フィールドであるとき `later > earlier` を要求します。違反時は `later` のパスに `code: "after"`、`args: [earlier の JSON Pointer]` を報告します。いずれかが未宣言または `Schema.Integer` 以外のときはレコードパスで `code: "schema"`、`args: [later, earlier]` を報告します。いずれかが欠落・`null`・不正値の場合は比較を省略します。 |

---

## エラー型

### `Issue`

```shiki
pub struct Issue {
  pub path: String,
  pub code: String,
  pub args: Array[String],
}
```

入力検証で検出された個別の問題を表します。

- `path`：RFC 6901 JSON Pointer（ルートは `""`、`~` は `~0`、`/` は `~1` にエスケープ）
- `code`：安定したエラーコード文字列
- `args`：メッセージ生成用の引数配列

#### `Issue` のメソッド

```shiki
impl Issue {
  pub fn kind(self: Self) -> IssueKind
}
```

`self.code` に基づいて失敗の種類を返します。

- `"json"`・`"duplicate"` → `IssueKind.Malformed`
- `"schema"`・`"decode"` → `IssueKind.Misconfigured`
- その他すべて → `IssueKind.Violation`

---

### `IssueKind`

```shiki
pub enum IssueKind {
  Malformed,
  Violation,
  Misconfigured,
}
```

トランスポートや UI ポリシーから独立した、検証失敗の原因分類です。

| バリアント | 説明 |
| --- | --- |
| `Malformed` | JSON 構文不正や配列以外の重複キーなど、入力構造の破損 |
| `Violation` | 必須欠落・型不一致・範囲や文字数違反・未知キー・項目間制約違反 |
| `Misconfigured` | スキーマの定義不備（重複フィールド宣言・不正な `Relation` 対象・非レコードのフォーム検証）または出力型へのデコード失敗 |
