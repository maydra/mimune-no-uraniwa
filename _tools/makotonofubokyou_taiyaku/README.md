# 真の父母経の韓日英対訳を作る

| 順 | 台本 | すること |
|---|---|---|
| 1 | `extract.py` | 材料を `src/` に書く（韓国語は会員のみの掲示板、英語は公式 PDF、日本語はサイトのページ） |
| 2 | `parse.py` | 節・み言の番号で3か国語をそろえる（直しは `fix.json`） |
| 3 | `fine.py prep` | 番号の中を文に分けて `work/units/` に書く。**組んだあとは作り直さない**（文の番号がずれる） |
| 4 | `fine.py run` | 文の組を作る → `work/fine/`（決まりは `TASK-fine.md`。済みは飛ばす） |
| 5 | `audit.py` | 別の回に読み合わせさせて直す（直す前は `work/fine-before/`） |
| 6 | `typo.py judge` → `merge` | 見つかった字の誤りを確かめて `work/typo.json` にする |
| 7 | `apply_ja.py --write` | 日本語の直しをサイトのページにも当てる（2026-12-28 に済み。もう一度は要らない） |
| 8 | `build.py` | `taiyaku/makotonofubokyou/` を作る |
| 9 | `verify.py` | 番号の抜け・こぼれ・長さの外れ（`work/outliers.txt`）を見る |

- 字を1か所直すとき: 日本語はサイトのページと `work/typo.json` の両方、韓国語・英語は `work/typo.json` だけ → 8 → 9
- 「み意」は「み旨」の誤りではない（本全体で使われている）
