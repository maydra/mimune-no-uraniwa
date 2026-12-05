# -*- coding: utf-8 -*-
"""原理講論（dp/*.html）の「聖霊」のうち、韓国語版で「성신（聖神）」と書かれている所に印を付ける。

韓国語の原理講論は、聖霊を多くの所で「성신（聖神）」と書き、聖書の引用などでは「성령（聖靈）」と書く。
日本語版はどちらも「聖霊」なので、対訳データ（taiyaku/genri_kouron/data/*.js）で
韓国語の段落に 성신 があり 성령 が無い行を拾い、その日本語の行の「聖霊」を dp のページで探して
<span class="ko-note" data-ko="聖神">聖霊</span> で包む。点線の下線とタップで出る説明は dp/ko-note.js。

何度回しても同じ結果になる（包み済みの所は数えるだけ）。
リポジトリの根から:
    python _tools/dp/mark_seishin.py          # 書き換える
    python _tools/dp/mark_seishin.py --dry    # 見つかった数だけ出す
"""
import glob
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
DATA = ROOT / 'taiyaku' / 'genri_kouron' / 'data'
DP = ROOT / 'dp'
WORD = '聖霊'
OPEN = '<span class="ko-note" data-ko="聖神">'
SCRIPT_TAG = '<script src="ko-note.js?v=1"></script>'

# 節のキー "編-章-節" の "編章" → ページ
PAGES = {
    '11': '11sozo.html', '12': '12daraku.html', '13': '13shuma.html', '14': '14meshia.html',
    '15': '15fukka.html', '16': '16yotei.html', '17': '17kirisu.html', '20': '20sho.html',
    '21': '21kidai.html', '22': '22mose.html', '23': '23kaku.html', '24': '24douji.html',
    '25': '25saiko.html', '26': '26sairi.html',
}

TAG = re.compile(r'<[^>]+>')
SPACE = re.compile(r'\s')


def plain(h):
    return SPACE.sub('', TAG.sub('', h))


def targets():
    """(ページ, [日本語の行の空白抜きの文字列, ...]) を返す。"""
    out = {}
    for f in sorted(glob.glob(str(DATA / '*.js'))):
        s = open(f, encoding='utf-8').read()
        j = json.loads(s[s.index(',') + 1:s.rindex(')')])
        key = pathlib.Path(f).stem
        page = PAGES.get(key.replace('-', '')[:2])
        if not page:
            continue
        ko = {c['r']: plain(c['h']) for c in j['cells']['ko']}
        ja = {c['r']: plain(c['h']) for c in j['cells']['ja']}
        for r, k in ko.items():
            n = len(re.findall(r'(?<![여부모])성신', k))  # 女性神・父聖神・母聖神は数えない
            if n and '성령' not in k and WORD in ja.get(r, ''):
                out.setdefault(page, []).append((key, r, ja[r]))
    return out


def text_map(html, start):
    """本文の空白抜きの文字列と、その1文字ずつの html 上の位置。"""
    chars, pos = [], []
    i = start
    while i < len(html):
        c = html[i]
        if c == '<':
            i = html.index('>', i) + 1
            continue
        if c == '&':
            e = html.find(';', i)
            if 0 < e - i < 10:
                chars.append('?')
                pos.append(i)
                i = e + 1
                continue
        if not c.isspace():
            chars.append(c)
            pos.append(i)
        i += 1
    return ''.join(chars), pos


def main():
    dry = '--dry' in sys.argv
    total_found = total_miss = 0
    for page, rows in targets().items():
        path = DP / page
        html = path.read_text(encoding='utf-8')
        body = html.index('<body')
        text, pos = text_map(html, body)
        hits = set()  # html 上の「聖霊」の位置
        misses = []
        for key, r, ja in rows:
            for m in re.finditer(WORD, ja):
                found = None
                # 前の文脈を長い順に試し、ページで1か所に決まる所を採る。だめなら後ろの文脈
                for side in ('left', 'right'):
                    for n in range(24, 3, -1):
                        if side == 'left':
                            ctx = ja[max(0, m.start() - n):m.end()]
                            off = len(ctx) - len(WORD)
                        else:
                            ctx = ja[m.start():m.end() + n]
                            off = 0
                        if len(ctx) < len(WORD) + 4:
                            continue
                        idx = [x.start() for x in re.finditer(re.escape(ctx), text)]
                        if len(idx) == 1:
                            found = idx[0] + off
                            break
                    if found is not None:
                        break
                if found is None and len(ja) < 40:
                    # 見出しは、ページの頭の目次と本文の見出しの2か所にある。本文の見出し（後ろ）を採る
                    idx = [x.start() for x in re.finditer(re.escape(ja), text)]
                    if idx:
                        found = idx[-1] + m.start()
                if found is None:
                    misses.append(f'{key}#{r}: …{ja[max(0, m.start() - 12):m.end() + 6]}…')
                    continue
                a, b = pos[found], pos[found + 1]
                if html[a:a + 2] != WORD or b != a + 1:
                    misses.append(f'{key}#{r}: 「聖霊」が html で切れている')
                    continue
                hits.add(a)
        # 後ろから包む（前の位置がずれないように）
        new = html
        added = 0
        for a in sorted(hits, reverse=True):
            if new[max(0, a - len(OPEN)):a] == OPEN:
                continue
            new = new[:a] + OPEN + WORD + '</span>' + new[a + 2:]
            added += 1
        if SCRIPT_TAG.split('?')[0] not in new:
            new = new.replace('<script src="color_filter.js', SCRIPT_TAG + '\n    <script src="color_filter.js', 1)
        print(f'{page}: {len(hits)} 所（新たに {added}）' + (f'  見つからない {len(misses)}' if misses else ''))
        for x in misses:
            print('   ', x)
        total_found += len(hits)
        total_miss += len(misses)
        if not dry and new != html:
            path.write_text(new, encoding='utf-8', newline='')
    print(f'計 {total_found} 所、見つからない {total_miss}')


if __name__ == '__main__':
    main()
