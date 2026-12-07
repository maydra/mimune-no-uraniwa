# -*- coding: utf-8 -*-
"""『平和経』: 英語版の無い講演を、韓国語から丸ごと AI 訳で英語にする。

    python -I -X utf8 _tools/heiwakyou_taiyaku/full_en.py list              # work/trans/todo-en-full/HHNN.txt と work/batches-en-full.json を書く
    python -I -X utf8 _tools/heiwakyou_taiyaku/full_en.py verify HHNN ...   # 訳がそろったか確かめる（何も書かない）
    python -I -X utf8 _tools/heiwakyou_taiyaku/full_en.py apply             # 訳がそろった講演だけ work/align-en/HHNN.json を作り、題を en-titles.json に足す

対応表は全部の訳がそろってから作るので、途中で止めても、未完の講演は「英語版が無い」の断りのまま残る。
どの講演が丸ごと AI 訳かは、対応表の "full_ai": true で分かる（build.py が画面に断りを出す）。
訳は work/trans/en/full-HHNN.json、題は work/trans/titles-full/HHNN.txt（1行）。手順は TASK-translate-en-full.md。
"""
import json
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))   # python -I はスクリプトの置き場を見ない
import frags


SEC = HERE / 'work' / 'sections'
ALIGN = HERE / 'work' / 'align-en'
TRANS = HERE / 'work' / 'trans'
TODO = TRANS / 'todo-en-full'
TITLES = TRANS / 'titles-full'
MARK = {'meta': '[頭] ', 'head': '[見出し] '}
BATCH_CHARS = 50000
HANGUL = re.compile(r'[가-힣]')


def targets():
    """まだ対応表の無い講演"""
    return [p for p in sorted(SEC.glob('*.json')) if not (ALIGN / p.name).exists()]


def problems(sec, have):
    no = sec['key']
    keys = [frags.key(no, x['t']) for x in sec['ko']]
    miss = [k for k in keys if not have.get(k, '').strip()]
    hangul = [k for k in keys if HANGUL.search(have.get(k, ''))]
    tf = TITLES / f'{no}.txt'
    title = tf.read_text(encoding='utf-8').strip() if tf.exists() else ''
    return miss, hangul, title


def cmd_list():
    TODO.mkdir(parents=True, exist_ok=True)
    TITLES.mkdir(parents=True, exist_ok=True)
    batches, cur, size = [], [], 0
    for p in targets():
        sec = json.loads(p.read_text(encoding='utf-8'))
        no = sec['key']
        lines = [f'# {no}  {sec["title"]["ko"]}', '']
        n = 0
        seen = set()
        for x in sec['ko']:
            k = frags.key(no, x['t'])
            if k in seen:
                continue
            seen.add(k)
            n += len(frags.flat(x['t']))
            lines += [f'## {k}', MARK.get(x['kind'], '') + x['t'], '']
        (TODO / f'{no}.txt').write_text('\n'.join(lines), encoding='utf-8')
        if size + n > BATCH_CHARS and cur:
            batches.append(cur)
            cur, size = [], 0
        cur.append(no)
        size += n
    if cur:
        batches.append(cur)
    (HERE / 'work' / 'batches-en-full.json').write_text(json.dumps(batches), encoding='utf-8')
    print(f'{sum(map(len, batches))} 講演・{len(batches)} 組')


def cmd_verify(nos):
    have = frags.done('en')
    bad = 0
    for no in nos:
        sec = json.loads((SEC / f'{no}.json').read_text(encoding='utf-8'))
        miss, hangul, title = problems(sec, have)
        if miss or hangul or not title:
            bad += 1
            print(f'{no}: NG 訳が無い {len(miss)} {miss[:4]}・ハングル {hangul[:4]}・題 {"有" if title else "無"}')
    print('OK' if not bad else f'NG {bad} 講演')


def cmd_apply():
    have = frags.done('en')
    titles_path = TRANS / 'en-titles.json'
    titles = json.loads(titles_path.read_text(encoding='utf-8'))
    done, rest = [], []
    for p in targets():
        sec = json.loads(p.read_text(encoding='utf-8'))
        no = sec['key']
        miss, hangul, title = problems(sec, have)
        if miss or hangul or not title:
            if len(miss) < len(sec['ko']) or title:
                print(f'{no}: 未完（訳が無い {len(miss)}・ハングル {len(hangul)}・題 {"有" if title else "無"}）')
            rest.append(no)
            continue
        groups = [{'ko': [x['n']], 'en': [{'ko': x['t']}]} for x in sec['ko']]
        (ALIGN / p.name).write_text(json.dumps({'key': no, 'full_ai': True, 'groups': groups}, ensure_ascii=False), encoding='utf-8')
        titles[no] = title
        done.append(no)
    titles_path.write_text(json.dumps(dict(sorted(titles.items())), ensure_ascii=False, indent=0), encoding='utf-8')
    print(f'今回そろった {len(done)} 講演 / 残り {len(rest)} 講演')


if __name__ == '__main__':
    if sys.argv[1] == 'verify':
        cmd_verify(sys.argv[2:])
    else:
        {'list': cmd_list, 'apply': cmd_apply}[sys.argv[1]]()
