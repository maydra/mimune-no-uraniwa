# 英語版の無い講演の AI 訳（天一国経典『平和経』）

『平和経』178講演のうち、英語版が見つからない講演を韓国語から丸ごと英語に訳す。
画面では非公式の AI 訳と断って出す。公式訳に見せかけない。

## 材料（読むだけ）

- `work/trans/todo-en-full/HHNN.txt` … 講演ごとの一覧。`## 印` の次の行が訳す韓国語。`[頭]` は日付・場所・行事の行、`[見出し]` は小見出し
- 用語に迷ったら、英語版のある講演の本文 `work/sections-en/*.txt` を Grep で引く（全部読まない）

## 書くもの（1講演を訳し終えるたびに、その講演の2つを書く）

- `work/trans/en/full-HHNN.json`: `{"1006:3fa2c9d1e0": "English text", ...}`。todo の印を1つ残らず鍵にする
- `work/trans/titles-full/HHNN.txt`: 講演の題の英訳を1行（`#` の行の韓国語から。Title Case。"(unofficial)" は付けない）

JSON の文字列の中の引用符は英語の “ ” ‘ ’ を使う（`"` を入れない）。

## 訳し方

- **段落ごとに、原文に忠実に。** 要約・緩和・説明の追加をしない。数字、列挙、主語、否定を落とさない。段落を分けない・まとめない
- **平明で読める英語に。** 一人称は `I`。講演の話し言葉の調子を残す
- `[頭]` の行は短い札の形: `날 짜` → `Date: February 4, 1972`、`장 소` → `Location: ...`、`행 사` → `Event: ...`。`[頭]`・`[見出し]` の印は訳に含めない
- `[見出し]` は sentence case。番号があれば残す
- 用語: 하나님 God／하늘부모님 Heavenly Parent／참사랑 true love／참부모 True Parents／참가정 true family／참생명 true life／참혈통 true lineage／통일교회 Unification Church／식구 members／정성 devotion／탕감 indemnity／섭리 providence／천일국 Cheon Il Guk／평화대사 Ambassador for Peace／심정 heart／종족적 메시아 tribal messiah／축복 Blessing（結婚の祝福）／재림주 Lord of the Second Advent／천주 cosmos／천주평화연합 Universal Peace Federation／세계평화통일가정연합 Family Federation for World Peace and Unification／본연의 original／창조이상 ideal of creation／타락 the Fall／복귀 restoration／천국 the Kingdom of Heaven／지상천국 the Kingdom of Heaven on earth／천상천국 the Kingdom of Heaven in heaven／영계 the spirit world／남북통일 the unification of North and South Korea
- 聖句は英語の聖書に近い語で自然に。章節を足さない
- 原文の誤字らしい所は無理に直さず、意味が取れる形で訳す
- 韓国語を英語に残さない（人名・地名はローマ字。Rev. Sun Myung Moon、Dr. Hak Ja Han Moon）

## 確かめる

リポジトリの根 `E:\mimune-no-uraniwa\mimune-no-uraniwa` で、担当の講演を全部並べて回し、OK と出ること（何も書き換えない。`apply` はまとめ役が回すので、担当は回さない）。

```
python -I -X utf8 _tools/heiwakyou_taiyaku/full_en.py verify HHNN HHNN ...
```
