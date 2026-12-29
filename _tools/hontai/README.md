# 原理本体論 韓日対訳（taiyaku/genri_hontairon）

- 本文: 『原理本体論』（2011年12月、世界平和統一家庭聯合）の全文126節と、講義用チャート339枚。日本語は非公式訳
- 本文・チャートの元は、このリポジトリの外の作業フォルダ `../hontai-work`（本の画像があるので git に入れない）。状態と道具は、そこの STATUS.md

## 直し方

1. 本文は `hontai-work/out/*.txt`、チャートは `hontai-work/charts/svg/`（日本語）・`charts/svg-ko/`（韓国語）を直す
2. `hontai-work` で `python -I -X utf8 tools/build_hontai.py`（viewer/ ができる）
3. ここで `python -I -X utf8 _tools/hontai/build_site.py`（viewer/ から taiyaku/genri_hontairon/ を作る）

- 画面は原理原本の対訳（`taiyaku/genri_genbon/index.html`）を写す。ほかの対訳の見た目を直したら、3 を回せば届く
- 段落を足したり分けたりすると、読む人のマーカー・しおりがずれる。字の直しだけにする
