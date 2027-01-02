# kensa（検査）

[Shiki](https://github.com/ks250206/shiki-lang) で JSON とフォームに同じ入力規則を適用するライブラリです。成功時は指定した型の値を、失敗時は入力欄ごとのエラーをまとめて返します。外部依存はありません。

## 試す

Shiki CLI [v0.15.2](https://github.com/ks250206/shiki-lang/releases/tag/v0.15.2)（Edition 2026、Linux x86_64）で確認しています。このリポジトリのルートで実行してください。

```sh
shiki run examples/booking
```

[予約のサンプル](examples/booking/src/main.shiki) は、正常な予約を JSON とフォームの両方から読み込み、結果が一致することを確認します。次に、氏名が空、人数が負、終了時刻が開始時刻より早い入力を検査します。

```text
葵 2名
/name 氏名を入力してください。 Enter your name.
/count 人数は1人以上にしてください。 Enter at least 1 guest.
/end 終了は開始より後にしてください。 End must be after start.
```

## アプリに組み込む

隣のディレクトリに kensa をチェックアウトした場合、利用側のプロジェクトで `shiki add kensa --path ../kensa` を実行します。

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

両関数の戻り値は `Result[T, Array[kensa.Issue]]` です。型引数 `T: Codec` は `Json.decode` が扱える型を指定します。別パッケージで定義する構造体とデコード対象のフィールドには `pub` を付けてください。スキーマと出力型の整合性はデコード時に確認します。検査と既定値の補完だけなら `kensa.validate(spec, value)` で `std.serde.Value` を直接扱えます。

## スキーマと制約

| 定義 | 検査内容 |
| --- | --- |
| `Schema.Text(rules)` | `TextRule.MinLength(n)`、`MaxLength(n)` は Unicode スカラー値の個数を検査します。`OneOf(["A", "B"])` は完全一致です。 |
| `Schema.Integer(rules)` | `IntRule.Minimum(n)`、`Maximum(n)` は境界を含みます。 |
| `Schema.Flag` | 真偽値を受け取ります。 |
| `Schema.Items(item)` | 配列の全要素を同じスキーマで検査します。 |
| `Schema.Record(fields, relations)` | 入れ子にできます。`Relation.After("end", "start")` は同じレコード内の有効な整数同士で `end > start` を検査します。 |

`field` は既定で必須かつ null 不可です。`.optional()` は欠落を許し、`.with_default(value)` は欠落時だけ値を補い、補った値も検査します。この2つは最後に指定した方が有効です。`.allow_null()` はこれらとは独立して明示的な null を許します。欠落と null を読み分けるには出力型で `Option[Option[T]]` を使います。

### 入力ごとの変換

- JSON は `std.serde.parse_json` で読み込みます。整数欄には整数値が必要で、`"2"` や `2.0` は型エラーです。重複キーと構文エラーは入力全体のエラーになります。
- フォームはデコード済みの名前と値のペアを受け取ります。最上位はレコードです。文字列は空白も含めて保ち、整数は `String.to_int()` で変換します。真は `true`、`1`、`on`、偽は `false`、`0`、`off` を受け取ります。
- 配列は同名のペアを送信順に並べます。配列以外の項目の重複はエラーです。入れ子のレコードや配列の中の配列は、各値を JSON 文字列で渡します。通常の文字列欄では `null` も文字列です。

### エラー表示と外部連携

`Issue.path` は JSON Pointer です。ルートは空文字列、配列の2要素目は例えば `/guests/1/name` です。宣言順に項目と規則を検査し、配列は添字順に進みます。各レコードではその後に未知のキーを名前順、項目間の制約を宣言順に報告します。比較対象が欠落、null、または不正なときはその比較だけを省略します。

| `Issue.code` | `Issue.args` |
| --- | --- |
| `min_length` / `max_length` / `minimum` / `maximum` | 境界値の文字列 |
| `one_of` / `type` / `after` | 順に、選択肢の一覧、期待する型名、比較相手のパス |
| `required` / `null` / `unknown` / `duplicate` | 空配列 |
| `json` / `decode` | JSON 解析失敗、または出力型への変換失敗。引数は空配列 |
| `schema` | 宣言が重複した項目名、不正な比較対象の名前、またはフォームで必要な型名 |

`std.schema` は JSON Schema の検証に使えますが、既定値の挿入、フォーム変換、項目別のエラーコードは kensa で扱います。[keiyaku](https://github.com/ks250206/keiyaku) などの生成ツールは公開された `Schema`、`Field`、`Presence`、各規則をパターンマッチで参照できます。[テスト](tests/validation.shiki) にメタデータの読み取り例があります。

## 開発

`scripts/check.sh` でライブラリとサンプルの書式・型・lint、テスト、サンプル出力と期待値の比較を実行します。

## 失敗の種類を判定する

`from_json` と `from_form` が返す各 `Issue` には `kind()` があります。全体は `kensa.classify(issues)` で判定できます。空なら `None`、複数の種類が混在する場合は次の表の上から優先します。

| IssueKind | 例 |
| --- | --- |
| Misconfigured | スキーマの定義不備、検証後の出力型への変換失敗 |
| Malformed | JSON の構文不正、配列以外の項目の重複 |
| Violation | 必須項目の欠落、型・範囲・項目間の制約違反 |

フォームは解析済みのキーと値を受け取ります。本文自体の解析と HTTP ステータスの選択はアプリ側が担当します。[JSON とフォームの例](tests/validation.shiki) では、分類後も `/name`、`/count`、`/end` の順に `path`、`code`、`args` を参照します。

## ライセンス

[MIT](LICENSE)。変更点は [CHANGELOG.md](CHANGELOG.md) に記録します。
