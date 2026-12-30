# -*- coding: utf-8 -*-
"""対訳8冊に共通の見た目（taiyaku/ui.css）を当てる（2026-12-29）。
ユーザー「対訳ページがめっちゃAI臭かった　マテリアルデザインかAPPLEノデザインに準拠してリニューアルしたい」

- <style> のあとに ui.css を読む行を足す
- 絵文字（リンク・コピー・地球・⚠・◀▶）をやめ、アイコンは ui.css が線で描く

何度回しても同じ結果になる。各本の build は syuku_risoutengoku / genri_kouron を写すので、作り直しても残る。
ui.css・marks.js を直したら V・MARKS を上げて回す。
    python -X utf8 _tools/taiyaku_apple_ui.py
"""
import pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
V, MARKS = '202612301', '202612301'
LINK = f'<link rel="stylesheet" href="../ui.css?v={V}">'
SWAP = [
    ('🔗 ${esc(t.link)}', '${esc(t.link)}'),
    ('📋 ${esc(t.copy)}', '${esc(t.copy)}'),
    ('">🔗</button>', '"></button>'),
    ('">📋</button>', '"></button>'),
    ('"📋 " + t.copyBrk', 't.copyBrk'),
    ('btn("\\u{1F517}"', 'btn("link"'),
    ('btn("\\u{1F4CB}"', 'btn("copy"'),
    ('b.textContent = icon;', 'b.dataset.i = icon;'),
    # コピーできたら marks.js の tkCopied() で、押したボタンを ✓ にする
    ('() => toast(T().copied),', '() => { toast(T().copied); if (window.tkCopied) tkCopied(); },'),
    ('() => toast(T().copiedText),', '() => { toast(T().copiedText); if (window.tkCopied) tkCopied(); },'),
    ('.then(() => toast(okMsg), byExec)', '.then(() => { toast(okMsg); if (window.tkCopied) tkCopied(); }, byExec)'),
    ('toast(ok ? okMsg : failMsg);', 'toast(ok ? okMsg : failMsg), ok && window.tkCopied && tkCopied();'),
    ('>🌐 ', '>'),
    # 最初の節に「前の節」、最後の節に「次の節」を出さない
    ('nav.append(mk("prev", t.prev), mk("next", t.next));',
     'if (idx > 0) nav.append(mk("prev", t.prev));\n    if (idx < data.length - 1) nav.append(mk("next", t.next));'),
    ('b.textContent = label;\n      b.onclick = () => { $("#" + id).click()',
     'b.textContent = label; b.className = id;\n      b.onclick = () => { $("#" + id).click()'),
    ('"◀ " + t.prev', 't.prev'),
    ('t.next + " ▶"', 't.next'),
    ('wTag: "⚠ shorter', 'wTag: "Shorter'),
    ('" hard" : ""}">${esc(w)}</span>', '" hard" : ""}">${esc(w.replace(/^⚠\\s*/, ""))}</span>'),
]
for f in sorted((ROOT / 'taiyaku').glob('*/index.html')):
    s = old = f.read_bytes().decode('utf-8')
    nl = '\r\n' if '\r\n' in s else '\n'
    if '../ui.css' in s:
        s = re.sub(r'<link rel="stylesheet" href="\.\./ui\.css[^>]*>', LINK, s)
    else:
        s = s.replace('</style>', '</style>' + nl + LINK, 1)
    for a, b in ((x.replace("\n", nl), y.replace("\n", nl)) for x, y in SWAP):
        s = s.replace(a, b)
    s = re.sub(r'(\$\("#theme"\)\.textContent = \{[^}]*\}\[theme\];)(?! \$\("#theme"\)\.dataset)',
               r'\1 $("#theme").dataset.i = theme;', s)
    s = re.sub(r'marks\.js\?v=\d+', 'marks.js?v=' + MARKS, s)
    assert s.count(LINK) == 1 and s.count('$("#theme").dataset.i') == 1 and 'btn("link"' in s and s.count('tkCopied();') == 2, f
    left = [l for l in s.splitlines() if re.search('[\U0001F300-\U0001FAFF]|u\\{1F', l)]
    assert not left, (f, left[:3])
    if s != old:
        f.write_bytes(s.encode('utf-8'))
    print(f.parent.name, '更新' if s != old else '変更なし')
