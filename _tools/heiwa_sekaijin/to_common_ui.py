# -*- coding: utf-8 -*-
"""『平和を愛する世界人として』を、ほかの本と同じ作り（『平和経』の型・theme/ の共通の CSS と JS）に組み直した台本（2026-12-29、1回きり）。
ユーザー「平和を愛する世界人としてのUIは、他の書籍と完全に同じようにしたいな」

読むのは git の中の古い版（OLD）。本文の字は1字も変えない。
<main>・article.article-section（id つき）・h1／h2・article.preface-card は残す: 音声の台本（i18n-work/tts.py）と prepare.py がこれで節を拾う。
"""
import html, pathlib, re, subprocess
ROOT = pathlib.Path(__file__).resolve().parents[2]; D = ROOT / 'heiwa_sekaijin'; OLD = '0dbec5aec'; BOOK = '平和を愛する世界人として'; V = '202610282236'
old = lambda f: subprocess.run(['git', 'show', f'{OLD}:heiwa_sekaijin/{f}'], cwd=ROOT, capture_output=True, check=True).stdout.decode('utf-8')
ref = (ROOT / 'heiwakyou/0101.html').read_text(encoding='utf-8'); refi = (ROOT / 'heiwakyou/index.html').read_text(encoding='utf-8')
BOOT = re.search(r'<script id="theme-boot">.*?</script>', ref, re.S)[0]
TYPO = re.search(r'<details class="typo-box dark-theme" id="typo-report">.*?</details>', ref, re.S)[0]
TJS = re.search(r'<script>\s*\(\(\) => \{\s*const root = document.getElementById\("typo-report"\).*?</script>', ref, re.S)[0]
KAN = '一二三四五六七'; PAGES = ['preface'] + [f'chapter-0{i}' for i in range(1, 8)]
name = lambda p: '序文' if p == 'preface' else f'第{KAN[int(p[-1]) - 1]}章'
STYLE = '''<style>
.chapter-head h1 { font-size: clamp(1.5rem, 5vw, 2.2rem); line-height: 1.6; letter-spacing: 0.06em; margin: 0; }
.content-card h2 { font-size: 1.4rem; font-weight: 700; line-height: 1.6; margin: 0 0 1.2rem; padding-left: 0.7em; border-left: 6px solid rgba(102, 126, 234, 0.7); scroll-margin-top: 5rem; }
.article-section + .article-section { margin-top: 3.5rem; }
.editor-note { margin: 2rem 0; padding: 1rem 1.2rem; border: 1px solid rgba(128, 128, 128, 0.3); border-radius: 15px; font-size: 0.95rem; }
.editor-note summary { cursor: pointer; font-weight: 700; }
.editor-note-body { margin-top: 1rem; }
.editor-note-body ul { padding-left: 1.4em; }
</style>'''

def head(s, css):
    h = re.search(r'<head>(.*?)</head>', s, re.S)[1]
    h, n = re.subn(r'<link rel="stylesheet" href="style\.css[^>]*>', '', h); assert n == 1
    return '<head>' + h.strip() + '\n' + f'<link href="../theme/style.css?v={V}" rel="stylesheet"/>\n' + css + '\n</head>'
def words(s):    # 本文の字だけ（目次・注の外の飾りは除く）
    s = s[s.index('<main'):s.index('id="typo-report"')]; s = s[:s.rindex('<')]
    s = re.sub(r'(?s)<details class="chapter-toc".*?</details>|<div class="(?:eyebrow|section-no|toc)".*?</div>|<nav\b.*?</nav>', '', s)
    return re.sub(r'\s', '', html.unescape(re.sub('<[^>]+>', '', s)))

for k, p in enumerate(PAGES):
    s = old(p + '.html'); m = s[s.index('<main'):s.index('id="typo-report"')]; m = m[:m.rindex('<')]
    m = re.sub(r'(?s)<div class="(?:eyebrow|section-no)">.*?</div>', '', m); toc = ''
    if p == 'preface':
        h1 = re.search(r'<h1>.*?</h1>', m)[0]; body = m[m.index('<article'):].replace(h1, '', 1)
    else:
        h1 = re.search(r'<h1>.*?</h1>', m)[0]; body = m[m.index('<article'):]
        li = re.findall(r'<li>(<a href="#section-\d+">.*?</a>)</li>', m)
        toc = '<div class="toc" id="toc"><h3>この章の目次</h3><ul>\n' + '\n'.join(f'<li class="t1">{x}</li>' for x in li) + '\n</ul></div>\n'
    body = re.sub(r'(</p>|</h2>|</details>)(?=<)', r'\1\n', body).replace('<article', '\n<article')
    a = PAGES[k - 1] if k else None; b = PAGES[k + 1] if k + 1 < len(PAGES) else None
    gap = '<span class="nav-btn" style="visibility:hidden"></span>'
    nav = '<nav class="page-nav">\n' + (f'<a class="nav-btn" href="{a}.html"><span>←</span> {name(a)}</a>' if a else gap) + '\n<a class="nav-btn" href="index.html">目次</a>\n' + (f'<a class="nav-btn" href="{b}.html">{name(b)} <span>→</span></a>' if b else gap) + '\n</nav>\n'
    css = f'<link rel="stylesheet" href="../theme/pages/2ff57fbdb7.css?v={V}">\n<link rel="stylesheet" href="../theme/pages/58e6c1460d.css?v=202610311738">' + STYLE
    out = f'''<!DOCTYPE html>
<html lang="ja">
{head(s, css)}
<body class="dark-mode">
{BOOT}
<div class="container">
<h1><a href="index.html">{BOOK}</a></h1>
<main>
<div class="chapter-head">{h1}</div>
{nav}{toc}<div class="content-card">{body}
</div>
</main>
{TYPO}
{nav}</div>
{TJS}
<script src="../theme/script.js?v={V}"></script>
</body>
</html>
'''
    assert words(s) == words(out), p
    (D / f'{p}.html').write_text(out, encoding='utf-8', newline='\n'); print(p, len(words(out)), '字 一致')

s = old('index.html'); items = '<div class="chapter-item"><a class="chapter-link" href="preface.html">序文</a></div>\n'
for h2, ul in re.findall(r'(?s)<article class="chapter-card">.*?<h2>(.*?)</h2></a><ul>(.*?)</ul>', s):
    li = re.findall(r'<a class="toc-link" (href="[^"]+")>(.*?)</a>', ul)
    items += f'<div class="chapter-item">\n<details>\n<summary>{h2}</summary>\n<div class="details-content">\n<ul class="section-list">\n' + '\n'.join(f'<li class="section-item"><a class="section-link" {h}>{t}</a></li>' for h, t in li) + '\n</ul>\n</div>\n</details>\n</div>\n'
search = re.search(r'<div class="book-search">.*?</div>', s, re.S)[0]
css = f'<link rel="stylesheet" href="../theme/pages/76d76f241a.css?v={V}">\n<link rel="stylesheet" href="../theme/pages/58e6c1460d.css?v=202610311738">'
page = f'''<!DOCTYPE html>
<html lang="ja">
{head(s, css)}
<body class="dark-mode" data-pagefind-ignore>
{BOOT}
<div class="container">
<h1>{BOOK}</h1>
<p class="lead">文鮮明先生の自叙伝です。章の名前を押すと節の一覧が開きます。</p>
{search}
<div class="index-list">
{items}</div>
<div class="nav-links">
<a href="../index.html">トップページへ戻る</a>
<a href="preface.html">最初から読む</a>
<a href="heiwa_sekaijin.txt" download>全文テキスト</a>
</div>
</div>

<script src="../theme/script.js?v={V}"></script>
<script src="../offline.js?v={V}" defer></script>
</body>
</html>
'''
assert page.count('class="section-item"') == s.count('class="toc-link"') == 67
(D / 'index.html').write_text(page, encoding='utf-8', newline='\n'); print('index 67節')
