# -*- coding: utf-8 -*-
"""英語の材料を src/en/NN.txt に書き出す（1行1文、空行が段落の切れ目、「## 」は題、「# 」は見出し）。2026-12-29

    python -I -X utf8 _tools/peacemessage_taiyaku/extract_en.py [NN …]

もと: tparents.org の講演（サイトの外の tp-work/raw）。11・14・16 は tparents にその講演の英文が無いので『平和経』の公式の英語。
"""
import glob
import html
import json
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
RAW = HERE.parents[2] / 'tp-work' / 'raw' / 'moon-talks'
HEI = HERE.parent / 'heiwakyou_taiyaku' / 'work' / 'sections'
# 番号: (ファイル, 題を直すときの題)
SRC = {'01': ('sunmyungmoon-060325', None), '02': ('sunmyungmoon-060316a', None), '03': ('sunmyungmoon-060410', None),
       '04': ('sunmyungmoon-060601', None), '05': ('sunmyungmoon-060613c', None), '06': ('sunmyungmoon-060610', None),
       '07': ('hakjahan-060831', "God's Ideal Family and the Kingdom of the Peaceful, Ideal World"), '08': ('sunmyungmoon-061014', None), '09': ('sunmyungmoon-060912a', None),
       '10': ('sunmyungmoon-061121b', None), '12': ('sunmyungmoon-070223', None), '13': ('sunmyungmoon-070317', None),
       '15': ('sunmyungmoon-070704', None), '17': ('sunmyungmoon-090601', 'Establishing the Truly Peaceful World of the True Parent UN')}
URLS = {
    '01': 'https://www.tparents.org/moon-talks/sunmyungmoon06/sunmyungmoon-060325.htm',
    '02': 'https://www.tparents.org/moon-talks/sunmyungmoon06/sunmyungmoon-060316a.htm',
    '03': 'https://www.tparents.org/moon-talks/sunmyungmoon06/sunmyungmoon-060410.htm',
    '04': 'https://www.tparents.org/moon-talks/sunmyungmoon06/sunmyungmoon-060601.htm',
    '05': 'https://www.tparents.org/moon-talks/sunmyungmoon06/sunmyungmoon-060613c.htm',
    '06': 'https://www.tparents.org/moon-talks/sunmyungmoon06/sunmyungmoon-060610.htm',
    '07': 'https://www.tparents.org/moon-talks/hakjahanmoon/hakjahan-060831.htm',
    '08': 'https://www.tparents.org/moon-talks/sunmyungmoon06/sunmyungmoon-061014.htm',
    '09': 'https://www.tparents.org/moon-talks/sunmyungmoon06/sunmyungmoon-060912a.htm',
    '10': 'https://www.tparents.org/moon-talks/sunmyungmoon06/sunmyungmoon-061121b.htm',
    '12': 'https://www.tparents.org/moon-talks/sunmyungmoon07/sunmyungmoon-070223.htm',
    '13': 'https://www.tparents.org/moon-talks/sunmyungmoon07/sunmyungmoon-070317.htm',
    '15': 'https://www.tparents.org/moon-talks/sunmyungmoon07/sunmyungmoon-070704.htm',
    '17': 'https://www.tparents.org/moon-talks/sunmyungmoon09/sunmyungmoon-090601.htm',
}
HEIWA = {'11': '0919', '14': '0215', '16': '1013'}
ABBR = re.compile(r'(?:\b(?:Dr|Rev|Mr|Mrs|Ms|St|Mt|Matt|Gen|Jn|Rom|Cor|Lk|vs|No|Jr|Sr|cf|D\.C|U\.S|U\.N|Ph\.D|[A-Z]))\.$')


def url(no):
    """画面の英語の題に付けるリンク"""
    if no in HEIWA:
        return f'../heiwakyou/index.html#{HEIWA[no]}'
    return URLS[no]


def sents(par):
    out = []
    for x in re.split(r'(?<=[.?!])\s+(?=["“‘\'(\[]?[A-Z0-9])|(?<=[.?!]["”’)\]])\s+(?=["“‘\'(\[]?[A-Z0-9])', par):
        if out and (ABBR.search(out[-1]) or x.startswith('(')):
            out[-1] += ' ' + x
        else:
            out.append(x)
    return out


def tparents(name):
    f = glob.glob(str(RAW / '**' / f'{name}.htm'), recursive=True)[0]
    b = pathlib.Path(f).read_bytes()
    try:
        s = b.decode('utf-8')
    except UnicodeDecodeError:
        s = b.decode('cp1252', 'replace')
    s = re.sub(r'(?is)<(script|style|title|head)\b.*?</\1>', '', s)
    s = re.sub(r'\s+', ' ', s)
    s = re.sub(r'(?i)</?(p|h\d|div|tr|td|table|center|blockquote|li|ul|hr)\b[^>]*>', '\n', s)
    s = re.sub(r'(?i)<br[^>]*>\s*(?:<br[^>]*>\s*)+', '\n', s)
    s = re.sub(r'(?i)<br[^>]*>', ' ', s)
    t = html.unescape(re.sub(r'<[^>]+>', '', s))
    ps = [re.sub(r'\s+', ' ', x).strip() for x in t.split('\n')]
    return [x for x in ps if x], f


def main():
    todo = sys.argv[1:] or sorted({**SRC, **HEIWA})
    for no in todo:
        if no in HEIWA:
            en = json.loads((HEI / f'{HEIWA[no]}.json').read_text(encoding='utf-8'))
            # 16 は『平和経』では「…Will I」だが、平和神経では Ⅱ なので番号を落とす
            out, p = ['## ' + re.sub(r' I$', '', en['title']['en']), ''], None
            for x in en['en']:
                if x['kind'] == 'meta':
                    continue
                if p is not None and x['p'] != p:
                    out.append('')
                p = x['p']
                out.append(('# ' if x['kind'] == 'head' else '') + x['t'])
            print(no, '平和経', HEIWA[no], len([o for o in out if o]), [o for o in out if o.startswith('#')])
        else:
            ps, f = tparents(SRC[no][0])
            end = next(i for i, x in enumerate(ps) if re.match(r'(Download entire|Table of Contents)', x))
            ps = ps[:end]
            # 頭のサイトの名前・題・日付と場所・編集者の注を落とす。題は「## 」で入れ直す
            start = 1
            title = SRC[no][1] or next(x for x in ps[1:4] if len(x) > 40)
            while (ps[start].startswith(title) or re.match(r"(Hak Ja Han|Sun Myung Moon) .*20\d\d|\[Editor|Note:|This is True|True Mother's Speech|Address to Cong|The Words", ps[start])
                   or (no not in ('07',) and len(ps[start]) > 40 and ps[start] == ps[1] and not ps[start].endswith('.') and start == 1)):
                start += 1
            print(no, SRC[no][0], '捨てた頭:', ps[:start], '| 本文の頭:', ps[start][:90])
            out = []
            for x in ps[start:]:
                if len(x) < 95 and not re.search(r'[.!?:;,"”]$', x) and x != 'Thank you' or (len(x) < 95 and re.match(r'\d+\. ', x)):
                    out += ['# ' + x, '']
                else:
                    out += sents(x) + ['']
            out = ['## ' + title, ''] + out
            print('   見出し:', [o[2:] for o in out if o.startswith('# ')], '文', len([o for o in out if o]), '字', sum(map(len, out)))
        (HERE / 'src' / 'en' / f'{no}.txt').write_text('\n'.join(out).rstrip() + '\n', encoding='utf-8', newline='\n')


if __name__ == '__main__':
    main()
