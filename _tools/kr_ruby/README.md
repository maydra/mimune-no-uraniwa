# 韓国の人名・地名のルビ（2026-12-02）

ユーザー「韓国人の人名とか、地名（ポムネッコル）とか、カンヒョンシル先生とかが難しいから、そういう所だけあればいい」。
総ルビではなく、韓国の人名・地名だけに読みを付ける。表示は theme/reader.js の `krRuby()`（1ページで同じ語は最初の1回だけ。すぐ後ろに括弧の読みがある所は付けない。読みは `<rt data-r>` の疑似要素なのでコピー・検索・字数に入らない）。

作り方（作業は E:\mimune-no-uraniwa\ruby-work\kr、venv は ruby-work\.venv に hanja・sudachipy）:
1. `cands.py <サイト>` → cands.json（本が「漢字（カタカナ）」で添えた読み、苗字＋2字＋敬称の人名、行政区画などの地名）
2. 人が見て残す語を keep.txt に、読みを直す語を fix.txt に書く
3. `build_dict.py` → kr-ruby.json と kr-src.json（読みの出どころ: 本／自動／直した）
4. `python -I -X utf8 _tools/kr_ruby/embed.py kr-ruby.json` で reader.js の `KR` に埋め込み、theme/script.js の `R` を1つ上げる

読みの優先: fix.txt → 本が括弧で添えた読み（いちばん多い形）→ hanja で作った読み（金・李・柳・劉・林・盧・羅・梁・呂の苗字は頭音を直す、崔はチェ）。
入れていない語: 平安（平安時代）・天安（天安門）・大田・松島・李太白・林子平・金丸 のような日本や中国の語と重なるもの。
