# 英語版で省かれた所の AI 訳（天一国経典『平和経』）

英語版の『平和経』（Pyeong Hwa Gyeong）は、日付・場所・行事の行、講演の頭の
あいさつ、小見出しなどを所々省いている。対訳では、その省かれた韓国語を英語に
訳し、英語版の文のあいだの元の位置に入れる。画面では “AI translation from
Korean — not the official text” の札を付け、公式の英語版と見分けられるようにする。

## 材料（読むだけ）

- `work/trans/todo-en/HHNN.txt` … 訳す所の一覧。1か所ごとに、印、訳す韓国語、
  その組の韓国語全文、直前と直後の英語、対応付けのメモがある
- `work/sections-en/HHNN.txt` … その講演の韓国語と英語版の全文。人名・地名・
  用語の英語表記はここで確かめる
- `work/align-en/HHNN.json` … 韓英の対応表。訳す位置を確かめるときだけ参照する

## 書くもの: `work/trans/en/<担当の名前>.json`

```json
{"0101:3fa2c9d1e0": "Date: February 4, 1972",
 "0101:9b1e04c2aa": "Location: Lincoln Center, New York, United States"}
```

- 印は todo の `## ` の行をそのまま鍵にする。担当した印を1つ残らず訳す
- ファイル名は担当した講演の番号を入れ、ほかの担当と重ならない名前にする

## 訳し方

- **英語版の文体に合わせる。** 一人称は `I`。語りは平明な英語にする。前後の
  英語版の文と自然につながる時制・代名詞を選ぶ
- **日付・場所・行事の行は、短い札の形を保つ。** `날 짜` は `Date`、`장 소` は
  `Location`、`행 사` は `Event` とする
- **小見出しは英語版の見出しの形に合わせる。** 韓国語に番号があれば残し、
  Title Case にせず、英語版と同じ sentence case にする
- **固有名詞と用語は同じ講演（なければ前後の講演）の英語版に合わせる。**
  `하나님` = `God`、`참사랑` = `true love`、`참부모` = `True Parents`、
  `참가정` = `true family`、`통일교회` = `Unification Church`、
  `식구` = `members`、`정성` = `devotion`、`탕감` = `indemnity`、
  `섭리` = `providence`、`천일국` = `Cheon Il Guk`、`평화대사` =
  `Ambassador for Peace`
- **原文に忠実に訳す。** 要約・緩和・説明の追加をしない。数字、列挙、主語、
  否定を落とさない
- 韓国語が文の途中から始まる、または途中で終わるときは、直前・直後の公式英語を
  繰り返さず、つながる完結した英語にする
- 公式の英語版は直さない。訳すのは todo にある韓国語だけ

## 確かめる

リポジトリの根で次を回す。

```
python -I -X utf8 _tools/heiwakyou_taiyaku/frags.py check --lang en
```

自分の担当の印が「訳が無い」「ハングルが残っている」に出なくなればよい。
ほかの担当分は残っていてかまわない。
