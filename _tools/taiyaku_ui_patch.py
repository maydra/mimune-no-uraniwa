# -*- coding: utf-8 -*-
"""対訳ビューア（taiyaku/*/index.html）の上のバーを軽くする（2026-12-07）。
ユーザー「文字サイズ変更、ダークとライトは使わん人はずっと使わんのにお邪魔やな」
「言語も、ハングゴのハン、日本語の日、イングリュのENGだけとかでいいかもね」

- 本文の言語ボタンを 한・日・EN の1〜2字にする（元の名前は title に残す）
- A−・A＋・配色・画面の言語を「Aa」ボタンの小窓にしまう（id はそのままなので元の JS が動く）

何度回しても同じ結果になる。heiwakyou・heiwa_sekaijin・genri_genbon の build は
syuku_risoutengoku / genri_kouron を写すので、元を直せば作り直しても残る。
    python -X utf8 _tools/taiyaku_ui_patch.py
"""
import pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
MARK = '<button id="view"'

CSS = """
  /* 「Aa」の小窓（文字の大きさ・配色・画面の言語）。使わない人の邪魔にならないようしまう */
  #viewpop{position:absolute;right:var(--pad);top:100%;margin-top:6px;z-index:40;
    background:var(--panel);border:1px solid var(--line);border-radius:10px;
    box-shadow:0 6px 24px rgba(0,0,0,.18);padding:10px;display:flex;flex-direction:column;gap:8px}
  #viewpop[hidden]{display:none}
  #viewpop .vrow{display:flex;gap:6px;align-items:center}
  #view{font-weight:700;letter-spacing:.02em}
  #langs button{min-width:2.6em}
"""

JS_BOX = """
  // ---- 「Aa」の小窓。外を押すか Esc で閉じる ----
  const viewBtn = $("#view"), viewPop = $("#viewpop");
  const closeView = () => { viewPop.hidden = true; viewBtn.setAttribute("aria-expanded", "false"); };
  viewBtn.onclick = (e) => {
    e.stopPropagation();
    viewPop.hidden = !viewPop.hidden;
    viewBtn.setAttribute("aria-expanded", String(!viewPop.hidden));
  };
  document.addEventListener("click", (e) => {
    if (!viewPop.hidden && !viewPop.contains(e.target) && e.target !== viewBtn) closeView();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !viewPop.hidden) closeView(); });
"""


def patch(p):
    s = p.read_text(encoding="utf-8")
    if MARK in s:
        return "済"
    # 1) 文字・配色のボタンを元の並びから抜く
    s, n1 = re.subn(r'\s*<button id="small">A−</button>\s*<button id="big">A＋</button>\s*<button id="theme">◐</button>', "", s)
    # 2) 画面の言語の欄を「Aa」と小窓に置き換える
    m = re.search(r'(\s*)<div class="grp uigrp">\s*(<select id="ui">.*?</select>)\s*</div>', s, re.S)
    if n1 != 1 or not m:
        return f"形が違う（{n1}, {bool(m)}）"
    ind = m.group(1)
    sel = m.group(2)
    new = (f'{ind}<div class="grp">{ind}  <button id="view" aria-expanded="false" aria-haspopup="true">Aa</button>{ind}</div>'
           f'{ind}<div id="viewpop" hidden>'
           f'{ind}  <div class="vrow"><button id="small">A−</button><button id="big">A＋</button><button id="theme">◐</button></div>'
           f'{ind}  <div class="vrow">{sel}</div>'
           f'{ind}</div>')
    s = s[:m.start()] + new + s[m.end():]
    # 3) 本文の言語ボタンの字を短く
    old = "b.textContent = L.label;"
    if s.count(old) != 1:
        return "言語ボタンの形が違う"
    s = s.replace(old, 'b.textContent = ({ ko: "한", ja: "日", en: "EN" })[L.id] || L.label;\n    b.title = L.label;')
    # 4) CSS と JS
    s = s.replace("  .spacer{flex:1}", CSS.rstrip("\n").lstrip("\n") + "\n  .spacer{flex:1}", 1)
    anchor = '  const langBox = $("#langs");'
    if s.count(anchor) != 1:
        return "langBox が無い"
    s = s.replace(anchor, JS_BOX.strip("\n") + "\n\n" + anchor)
    ui_line = '    $("#ui").value = ui;'
    if s.count(ui_line) == 1:
        s = s.replace(ui_line, ui_line + '\n    $("#view").title = { ja: "文字の大きさ・配色・画面の言語", ko: "글자 크기·색·화면 언어", en: "Text size, theme, interface language" }[ui] || "";')
    p.write_text(s, encoding="utf-8", newline="\n")
    return "直した"


MARK2 = "/* 2026-12-07 小さめのバー */"
CSS2 = """
  /* 2026-12-07 小さめのバー */
  /* ユーザー「ページ間移動の◀▶もあまり使わなそう」「最小状態で三言語表示非表示できるように」
     「uiぜんたいをもうすこしちっちゃく」。◀▶は隠すだけ（← → のキーと章の選択で動ける）。
     言語のボタンはたたんだときも見える上の段に移す */
  #prev,#next{display:none}
  header .bar{gap:6px;padding:6px var(--pad)}
  header .bar + .bar{padding-top:0}
  header .bar button,header .bar select,header .bar input{font-size:13.5px;padding:4px 9px;border-radius:7px}
  #langs button{min-width:2.3em;padding:4px 7px}
  #viewpop button,#viewpop select{font-size:13.5px;padding:4px 9px}
  @media (max-width:760px){
    header .bar{gap:5px;padding:6px var(--pad)}
    header .bar button,header .bar select,header .bar input{font-size:14px;padding:6px 9px}
    #langs button{padding:6px 7px}
    #sec{flex:1 1 110px}
  }
  @media (max-width:480px){ .pos{display:none} }
  /* 上の◀▶の代わりに、本文の終わりに前後の節へのボタン */
  .secnav{display:flex;justify-content:space-between;gap:10px;max-width:1600px;margin:18px auto 40px;padding:0 var(--pad)}
  .secnav button{font:inherit;font-size:14px;padding:8px 14px;border-radius:8px}
</style>"""

JS_NAV = """
  // ---- 本文の終わりに「◀ 前の節 / 次の節 ▶」（上の◀▶は隠したので） ----
  const addSecNav = () => {
    const main = $("#body");
    if (!main || main.querySelector(":scope > .secnav") || !main.children.length) return;
    const t = T(), nav = document.createElement("div");
    nav.className = "secnav";
    const mk = (id, label) => {
      const b = document.createElement("button");
      b.textContent = label;
      b.onclick = () => { $("#" + id).click(); window.scrollTo({ top: 0 }); };
      return b;
    };
    nav.append(mk("prev", "◀ " + t.prev), mk("next", t.next + " ▶"));
    main.appendChild(nav);
  };
  new MutationObserver(addSecNav).observe($("#body"), { childList: true });
"""


def patch2(p):
    s = p.read_text(encoding="utf-8")
    if MARK2 in s:
        return "済"
    langs = '<div class="grp" id="langs"></div>'
    nxt = '<button id="next">▶</button>'
    if s.count(langs) != 1 or s.count(nxt) != 1 or s.count("</style>") < 1:
        return "形が違う"
    s = re.sub(r'\n[ \t]*' + re.escape(langs), "", s, count=1)
    s = s.replace(nxt, nxt + '\n    ' + langs, 1)
    i = s.index("</style>")
    s = s[:i] + CSS2.lstrip("\n") + s[i + len("</style>"):]
    anchor = '  const langBox = $("#langs");'
    if s.count(anchor) != 1:
        return "langBox が無い"
    s = s.replace(anchor, JS_NAV.strip("\n") + "\n\n" + anchor)
    # 案内の「◀ ▶ で節を移動」を消す
    s = re.sub(r'(hintTouch: "[^"]*?)\s*[／/]\s*◀ ▶[^"]*"', r'\1"', s)
    p.write_text(s, encoding="utf-8", newline="\n")
    return "直した"


for p in sorted((ROOT / "taiyaku").glob("*/index.html")):
    print(p.parent.name, patch(p), patch2(p))
