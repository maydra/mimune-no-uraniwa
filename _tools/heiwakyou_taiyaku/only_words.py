# -*- coding: utf-8 -*-
"""韓国語の原文に無い「語」に点線の下線を付ける（文まるごとは対応表の en_only / ja_only が受け持つ）。

    python -I -X utf8 _tools/heiwakyou_taiyaku/only_words.py

表は work/only-words.json: {"講演": [[言語, 行, "語", 何か所], ...]}。
できあがった data/*.js に seg の ow を足すだけなので、本文の字は変えない。何度回しても同じ。
build.py で組み立て直したあとも、これを回す（build.py の終わりから呼んでいる）。
"""
import datetime
import json
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parents[1] / 'taiyaku' / 'heiwakyou'
TABLE = HERE / 'work' / 'only-words.json'


def split_seg(seg, word):
    out, n = [], 0
    for g in seg:
        if set(g) - {'t'}:      # 非公式訳・訳書だけの文・印を付け終えた語はそのまま
            out.append(g)
            n += g.get('ow', 0) and g['t'] == word
            continue
        parts = re.split(rf'(?<!\w)({re.escape(word)})(?!\w)', g['t'])
        n += len(parts) // 2
        out += [{'t': p, 'ow': 1} if i % 2 else {'t': p} for i, p in enumerate(parts) if p]
    return out, n


def main():
    changed = total = 0
    for key, items in json.loads(TABLE.read_text(encoding='utf-8')).items():
        p = OUT / 'data' / f'{key}.js'
        s = p.read_text(encoding='utf-8')
        a, b = s.index('{'), s.rindex('}') + 1
        d = json.loads(s[a:b])
        for lang, r, word, want in items:
            c = next(x for x in d['cells'][lang] if x['r'] == r)
            assert not c.get('ai'), f'{key} {r}: 非公式訳の欄'
            seg, n = split_seg(c.get('seg') or [{'t': c['t']}], word)
            assert n == want, f'{key} {r} 「{word}」: {n} か所（表は {want}）'
            assert ''.join(g['t'] for g in seg) == c['t'], f'{key} {r}: 本文の字が変わる'
            c['seg'] = seg
            total += n
        new = s[:a] + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + s[b:]
        if new != s:
            p.write_text(new, encoding='utf-8', newline='\n')
            changed += 1
    if changed:                 # 本文データの読み直し用の番号
        q = OUT / 'book.js'
        s = q.read_text(encoding='utf-8')
        s, n = re.subn(r'"v":"\d+"', f'"v":"{datetime.datetime.now():%Y%m%d%H%M%S}"', s)
        assert n == 1, n
        q.write_text(s, encoding='utf-8', newline='\n')
    print(f'点線の語 {total} か所、書き換えた講演 {changed}')


if __name__ == '__main__':
    main()
