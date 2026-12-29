# -*- coding: utf-8 -*-
"""data/offline-manifest.json を作り直す。

「この本をオフライン保存」(offline.js) が読む、書籍ごとの全ページ一覧。
data/gacha.json はガチャ用に本文ページだけを選んだものなので使わない
(聖書・聖歌などが丸ごと抜けている)。

ページを足したり消したりしたら、リポジトリの根からこれを回して commit:
    python _tools/root/build_offline_manifest.py
"""
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'data' / 'offline-manifest.json'

SKIP_DIRS = {'_tools', 'data', 'theme', 'icons', 'music', '.git', 'Index', 'library',
             'download'}  # download/ は build_downloads.py が書き出す1ファイル版

IMAGES = {'.gif', '.jpg', '.jpeg', '.png', '.webp', '.svg'}

# まだ git に入れていない対訳（未公開の en/ko）は一覧に入れない。2026-12-20 に一度公開してしまった
untracked = set(subprocess.run(['git', '-c', 'core.quotepath=off', 'ls-files', '-o', '--', 'taiyaku'], cwd=ROOT,
                               capture_output=True, check=True).stdout.decode('utf-8').splitlines())
if untracked:
    print('  未公開なので外した:', ' '.join(sorted(untracked)))

books = {}
for d in sorted(ROOT.iterdir()):
    if not d.is_dir() or d.name in SKIP_DIRS or d.name == 'taiyaku':   # 対訳は下で1冊ずつ
        continue
    idx = d / 'index.html'
    # 引っ越したあとの転送だけが残っているフォルダは、保存しても仕方がない
    if idx.exists() and 'location.replace(' in idx.read_text(encoding='utf-8', errors='ignore'):
        continue
    files = sorted(str(f.relative_to(ROOT)).replace('\\', '/')
                   for f in d.rglob('*.html')
                   if str(f.relative_to(ROOT)).replace('\\', '/') not in untracked)
    # 原理講論の図（dp/charts.js と dp/charts/*.json）。図は「図」を ON にしたときだけ読むので、
    # 開いただけでは保存されない（2026-10-30）
    extra = [d / 'charts.js'] + sorted((d / 'charts').glob('*.json'))
    # 図の字のフォント（dp/fonts、2026-10-31）。BIZ UDPゴシックの無い端末で、オフラインでも図の字がずれないように
    extra += sorted((d / 'fonts').glob('*.woff2'))
    # 韓国語版と書き方が違う語の印（dp/ko-note.js、2026-12-05）
    extra.append(d / 'ko-note.js')
    # 本文の図（統一思想要綱の img/*.jpg、訪韓修練会御言集の *.gif、2026-12-19）
    extra += sorted(f for f in d.rglob('*') if f.suffix.lower() in IMAGES
                    and f.parent != ROOT / 'touitusisou' / 'img')   # 元のスキャン。ページは fig/ の SVG を使う
    # 本が自分で持っている CSS・JS（平和を愛する世界人として・聖歌など、2026-12-25）
    extra += sorted(f for f in d.iterdir() if f.suffix in {'.js', '.css'} and f not in extra)
    files += [str(f.relative_to(ROOT)).replace('\\', '/') for f in extra if f.exists()]
    if files:
        books[d.name] = files

# 対訳（taiyaku/<本>/、2026-12-27）。1冊を「taiyaku/<本>」という名前の本として扱う。本文は data/*.js に入っている。
# data.js（全部を1つにまとめた古い形）はページが読まないので入れない。en.html・ko.html はリンクのプレビュー用の転送だけ
for d in sorted((ROOT / 'taiyaku').iterdir()):
    if not (d / 'index.html').exists():
        continue
    files = [d / 'index.html'] + [f for f in (d / 'book.js', d / 'books.js') if f.exists()]
    files += sorted((d / 'data').glob('*.js'))
    files += sorted((d / 'charts' / 'art').glob('*.png'))   # 原理本体論のチャートの中の絵
    files = [str(f.relative_to(ROOT)).replace('\\', '/') for f in files]
    books['taiyaku/' + d.name] = [f for f in files if f not in untracked]

# どの本のページからも読む共有ファイル（ページの <link> は本ごとに違うので、全部まとめて渡す）。
# ?v= は付けない。オフラインのときの SW は ?v= を無視して探す
shared = sorted(str(f.relative_to(ROOT)).replace('\\', '/')
                for f in (ROOT / 'theme' / 'pages').glob('*.css'))
shared += ['theme/reader.js', 'theme/gacha.js', 'data/gacha.json']  # 本ごとのランダム（random.html）が読む
shared += ['theme/app-back.js']  # アプリで開いたときの左下の「←」（2026-11-30）

shared += ['taiyaku/marks.js', 'taiyaku/ui.css']  # 対訳7冊が読む。1冊を消してもほかの対訳が使うので、本の側には入れない
shared += ['theme/audio.js', 'theme/audio-dl.js', 'theme/audio.css', 'theme/audio-map.json']  # 「このページを聴く」（2026-12-27）。音声そのものは audio.js が別に保存する
shared += ['theme/offline-status.js']  # 「オフラインで表示中」の帯（2026-12-25）

# ホームの「オフラインで読む」の一覧（theme/offline-home.js）: 本の名前と大きさ。ホームに並んでいる順。
# 保存ボタンのある本と、対訳（式次第などは、保存しても電波なしでは動かない）
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from build_downloads import link_names  # noqa: E402
info = {}
for name, title in link_names(ROOT / 'index.html').items():
    idx = ROOT / name / 'index.html'
    if name in books and idx.exists() and 'id="offline-save-btn"' in idx.read_text(encoding='utf-8'):
        if name.startswith('tenseikyou') and '天聖' not in title:
            title = '天聖経 ' + title      # 篇の名前が単行本（真の父母・真の愛など）と同じなので
        info[name] = {'title': title, 'bytes': sum((ROOT / f).stat().st_size for f in books[name])}
# 対訳はホームの「対訳」の欄に並んでいる順で、本のあとに並べる
home = (ROOT / 'index.html').read_text(encoding='utf-8')
for name, title in re.findall(r'<li><a href="(taiyaku/[^"/]+)/index\.html">([^<]+)</a></li>', home):
    if name in books and name not in info:
        title = re.sub(r'（(韓日英|韓日|韓日対訳)）$', lambda m: f'（{m[1].removesuffix("対訳")}対訳）', title)
        info[name] = {'title': title, 'bytes': sum((ROOT / f).stat().st_size for f in books[name])}
for name in books:
    if name.startswith('taiyaku/') and name not in info:
        print(f'  ホームにリンクが無いので一覧に出ない: {name}')
for name in books:
    idx = ROOT / name / 'index.html'
    if name not in info and idx.exists() and 'id="offline-save-btn"' in idx.read_text(encoding='utf-8'):
        print(f'  ホームにリンクが無いので一覧に出ない: {name}')

OUT.parent.mkdir(exist_ok=True)
OUT.write_text(json.dumps({'books': books, 'shared': shared, 'info': info}, ensure_ascii=False,
                          separators=(',', ':')), encoding='utf-8')
total = sum(len(v) for v in books.values())
print(f'{OUT.name}: {len(books)} books, {total} pages, '
      f'{OUT.stat().st_size:,} bytes')
