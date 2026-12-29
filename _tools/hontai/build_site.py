# -*- coding: utf-8 -*-
"""『原理本体論』韓日対訳を taiyaku/genri_hontairon/ に書き出す（2026-12-29）。

    python -I -X utf8 _tools/hontai/build_site.py

本文とチャートは、このリポジトリの外の作業フォルダ ../hontai-work で作った viewer/（tools/build_hontai.py）をもらう。
画面は原理原本の対訳（taiyaku/genri_genbon/index.html）を写し、題・断り・出典・設定の保存先（wb. → hb.）を替える。
本のスキャン画像と、そこへのリンクは入れない（韓国語のチャートは描き直した SVG だけ）。
"""
import json
import re
import shutil
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT.parent / "hontai-work" / "viewer"
OUT = ROOT / "taiyaku" / "genri_hontairon"
BASE = ROOT / "taiyaku" / "genri_genbon"
SITE = "https://maydra.github.io/mimune-no-uraniwa/"

NOTICE = {
    "ja": "『原理本体論』の公式の日本語訳は見当たりません。このページの日本語訳とチャートの日本語は、韓国語の原文から訳した非公式訳です。原文の意味を正しく受け取りたい方は、韓国語の原文で読むことをおすすめします。",
    "ko": "『원리본체론』의 공식 일본어 번역은 찾지 못했습니다. 이 페이지의 일본어 번역과 차트의 일본어는 한국어 원문에서 옮긴 비공식 번역입니다. 원문의 뜻을 바르게 이해하시려면 한국어 원문으로 읽으시기를 권합니다.",
    "en": "No official Japanese translation of the Wolli Bonche-ron has been found. The Japanese on this page, including the charts, is an unofficial translation from the Korean. To understand what the original means, we recommend reading it in Korean.",
}
FOOT = {
    "ja": "原文: 『原理本体論』（2011年12月、世界平和統一家庭聯合）。〔数字〕は本の頁。韓国語は、本の文字を読み取って頁と照らし合わせたものです。日本語訳: 非公式訳です。チャートは講義用のチャートを描き直したものです。頁をまたぐ段落は、つないで1つにしています。",
    "ko": "원문: 『원리본체론』(2011년 12월, 세계평화통일가정연합). 〔숫자〕는 책의 쪽. 한국어는 책의 글자를 읽어 들여 쪽과 대조한 것입니다. 일본어 번역: 비공식 번역입니다. 차트는 강의용 차트를 다시 그린 것입니다.",
    "en": "Korean text: Wolli Bonche-ron (Family Federation for World Peace and Unification, December 2011); 〔n〕 marks a page of the book. The Korean was read from the book and checked against its pages. Japanese: an unofficial translation. The charts are redrawn from the lecture charts.",
}
CSS = """  .fig{display:inline-block;margin-right:.5em;padding:0 .5em;border:1px solid var(--line);border-radius:5px;
    font-size:.7em;color:var(--muted);user-select:none;-webkit-user-select:none}
  a.bib{color:inherit;text-decoration:underline;text-decoration-color:var(--muted);text-decoration-thickness:1px;text-underline-offset:.2em}
  .chart{margin:.2em 0;padding:0}
  .chart a.bib{text-decoration:none}
  .chart svg{display:block;width:100%;height:auto;max-height:80vh;color:var(--ink)}
  .chart svg .paper,html[data-theme="dark"] .chart svg .paper{fill:transparent}
  .chart figcaption{font-size:.68em;color:var(--muted);user-select:none;-webkit-user-select:none}
  .chart figcaption .cnote{display:block;font-size:1.15em;margin:.2em 0}
"""


def one(s, a, b, n=1):
    if s.count(a) != n:
        raise SystemExit(f"{s.count(a)} 件（{n} のはず）: {a[:70]}")
    return s.replace(a, b)


def names(s):
    s = s.replace("genri_genbon", "genri_hontairon")
    for a, b in (("原理原本", "原理本体論"), ("원리원본", "원리본체론"), ("Wolli Wonbon", "Wolli Bonche-ron")):
        s = s.replace(a, b)
    return s


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "data").mkdir(parents=True)
    (OUT / "charts" / "art").mkdir(parents=True)
    book = json.loads((SRC / "book.js").read_text(encoding="utf-8").split("=", 1)[1].strip().rstrip(";"))
    kan = {c: i for i, c in enumerate("一二三四五六七八九十", 1)}
    for s in book["sections"]:
        ko = re.sub(r"第([一二三四五六七八九十])章", lambda m: f"제{kan[m[1]]}장 ", s["label"])
        en = re.sub(r"第([一二三四五六七八九十])章", lambda m: f"Ch. {kan[m[1]]} ", s["label"])
        for a, k, e in (("総序論", "총서론 ", "Introduction "), ("前編", "전편", "Part 1"), ("後編", "후편", "Part 2"), ("〜", "~", "–")):
            ko, en = ko.replace(a, k), en.replace(a, e)
        s["labels"]["ko"], s["labels"]["en"] = ko, en
        d = (SRC / "data" / f"{s['key']}.js").read_text(encoding="utf-8")
        d = re.sub(r'<figcaption><a href=\\"charts/ko/[^>]*>[^<]*</a></figcaption>', "", d)      # 元のスキャンへのリンク
        d = re.sub(r'(?<=>)c\d{3}[ab]?</figcaption>', "</figcaption>", d).replace("<figcaption></figcaption>", "")  # 作業用の番号
        d = d.replace(SITE, "../../")
        for a in sorted(set(re.findall(r"charts/art/[\w.-]+", d))):
            shutil.copy(SRC / a, OUT / a)
        if "charts/" in d.replace("charts/art/", "") or "workers.dev" in d:
            raise SystemExit(f"入れない物への参照が残る: {s['key']}")
        (OUT / "data" / f"{s['key']}.js").write_text(d, encoding="utf-8", newline="\n")
    (OUT / "book.js").write_text("window.DPBOOK = " + json.dumps(book, ensure_ascii=False) + ";\n", encoding="utf-8", newline="\n")

    t = (BASE / "index.html").read_text(encoding="utf-8")
    for lang in ("ja", "ko", "en"):
        m = re.search(r"\n    " + lang + r": \{\n.*?\n    \}", t, re.S)
        b = m.group(0)
        b, n1 = re.subn(r'\n      notice: ".*?",\n', lambda _: "\n      notice: " + json.dumps(NOTICE[lang], ensure_ascii=False) + ",\n", b)
        b, n2 = re.subn(r"\n      foot: \(links\) => `.*?`,\n", lambda _: "\n      foot: (links) => `" + FOOT[lang] + "`,\n", b, flags=re.S)
        if (n1, n2) != (1, 1):
            raise SystemExit(f"断り・出典が見つからない: {lang} {n1} {n2}")
        t = t[:m.start()] + b + t[m.end():]
    t = names(t)
    t = one(t, '"wb.', '"hb.', t.count('"wb.'))
    t = one(t, 'querySelectorAll("rt, rp, .note, .pg")', 'querySelectorAll("rt, rp, .note, .pg, .fig, .chart")')
    t = one(t, 'querySelectorAll(".note, .pg")', 'querySelectorAll(".note, .pg, .fig, .chart")')
    t = one(t, 'querySelectorAll(".note, .pg, rt, rp")', 'querySelectorAll(".note, .pg, .fig, .chart, rt, rp")')
    # 見出しに付けた注（まえがきの〔1〜4〕の断り）を節の目次に出さない
    t = one(t, 'plainText(c && c.h)', 'plainText(c && c.h && c.h.replace(/<span class="note">[\\s\\S]*?<\\/span>/g, ""))')
    t = one(t, "</style>", CSS + "</style>")
    t, n = re.subn(r"book\.js\?v=\d+", "book.js?v=" + datetime.now().strftime("%Y%m%d%H%M"), t)
    if n != 1 or "daum" in t.lower() or "김현주" in t:
        raise SystemExit("原理原本だけの言葉が残る")
    (OUT / "index.html").write_text(t, encoding="utf-8", newline="\n")
    for f in ("ko.html", "en.html"):
        (OUT / f).write_text(names((BASE / f).read_text(encoding="utf-8")), encoding="utf-8", newline="\n")
    fs = [f for f in OUT.rglob("*") if f.is_file()]
    print("節", len(book["sections"]), "ファイル", len(fs), "MB", round(sum(f.stat().st_size for f in fs) / 1e6, 1))


if __name__ == "__main__":
    main()
