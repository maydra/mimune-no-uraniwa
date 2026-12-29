# -*- coding: utf-8 -*-
"""韓英の対応表と、無い所の非公式訳・点線の語を claude -p に作らせ、検査に通るまで直させる（2026-12-29）。

    python -I -X utf8 _tools/peacemessage_taiyaku/align_en_run.py [--jobs 4] NN …

合格したものだけ work/align-en/NN.json と work/trans/en/NN.json に書く。使った量は work/align-en-usage.jsonl。だめなものは最後の返事を work/align-en-fail/ に残す。
"""
import argparse
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import check_align as C  # noqa: E402
import frags  # noqa: E402

AL, TR, FAIL = HERE / 'work' / 'align-en', HERE / 'work' / 'trans' / 'en', HERE / 'work' / 'align-en-fail'
SYSTEM = ('あなたは韓国語の原文と英語版の対応表を作る係です。渡された決まりに従い、対応表の JSON だけを出力します。'
          '前置き・説明・コードブロックの印は書きません。道具は使えません。')
TAG = {'head': '見出し', 'meta': '頭'}


def material(sec):
    k = [f'K{x["n"]}' + (f' [{TAG[x["kind"]]}]' if x['kind'] in TAG else '') + f': {x["t"]}' for x in sec['ko']]
    e = [f'E{x["s"]} [p{x["p"]}' + (' 見出し' if x['kind'] == 'head' else '') + f']: {x["t"]}' for x in sec['en']]
    return '## 韓国語\n' + '\n'.join(k) + '\n\n## 英語\n' + '\n'.join(e)


def ask(prompt, model):
    env = {k: v for k, v in os.environ.items() if not k.startswith('CLAUDECODE')}
    r = subprocess.run(['claude', '-p', '--model', model, '--effort', 'medium', '--tools', '', '--strict-mcp-config',
                        '--output-format', 'json', '--system-prompt', SYSTEM],
                       input=prompt, capture_output=True, text=True, encoding='utf-8', errors='replace',
                       cwd=tempfile.gettempdir(), env=env)
    d = json.loads(r.stdout)
    d = d if isinstance(d, dict) else next(x for x in d if x.get('type') == 'result')
    return d.get('result', ''), d.get('usage', {})


def finish(al, sec, tr):
    """"*" を全文に広げ、付けた英訳を抜き出し、words を確かめる。誤りの一覧を返す"""
    errs = []
    ko = {x['n']: x['t'] for x in sec['ko']}
    en = {x['s']: x['t'] for x in sec['en']}
    for i, g in enumerate(al.get('groups', []), 1):
        for x in g.get('en', []):
            if isinstance(x, dict):
                if x.get('ko') == '*' and len(g['ko']) == 1:
                    x['ko'] = ko.get(g['ko'][0], '')
                t = x.pop('en', '')
                if not t.strip() or re.search(r'[가-힣]', t):
                    errs.append(f'組{i}: {{"ko": "{x.get("ko", "")[:20]}…"}} に英訳 "en" が無い（かハングルが残る）')
                tr[frags.key(sec['key'], x.get('ko', ''))] = t.strip()
        whole = '\n'.join(en.get(x, '') for x in g.get('en', []) if isinstance(x, int))
        for w in g.get('words', []):
            n = len(re.findall(rf'(?<!\w){re.escape(w)}(?!\w)', whole))
            if n != 1:
                errs.append(f'組{i}: words の「{w}」が、その組の英語に {n} 回（ちょうど1回になる形で、字のとおりに）')
    return errs


def run(no, model):
    t0, use = time.time(), {}
    sec = frags.load_sec(HERE / 'work' / 'sections' / f'{no}.json')
    base = (HERE / 'TASK-align-en.md').read_text(encoding='utf-8') + f'\n\n# 材料（key は "{no}"）\n' + material(sec)
    prompt = base
    for n in range(3):
        out, u = ask(prompt, model)
        for k, v in u.items():
            if isinstance(v, int):
                use[k] = use.get(k, 0) + v
        tr = {}
        try:
            al = json.loads(out[out.index('{'):out.rindex('}') + 1])
            errs = finish(al, sec, tr)
            errs += C.check(no, 'en', obj=(al, sec))[0]
        except (ValueError, KeyError, TypeError) as e:
            errs = [f'JSON が読めない・形が違う: {e}']
        if not errs:
            AL.mkdir(parents=True, exist_ok=True)
            TR.mkdir(parents=True, exist_ok=True)
            (AL / f'{no}.json').write_text('{"key": "%s", "groups": [\n%s\n]}\n' % (no, ',\n'.join(
                json.dumps(g, ensure_ascii=False) for g in al['groups'])), encoding='utf-8', newline='\n')
            if tr:
                (TR / f'{no}.json').write_text(json.dumps(tr, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
            break
        FAIL.mkdir(parents=True, exist_ok=True)
        (FAIL / f'{no}.txt').write_text('\n'.join(errs) + '\n\n' + out, encoding='utf-8')
        prompt = base + '\n\n# 前の返事\n' + out + '\n\n# 検査で出た誤り\n' + '\n'.join(errs) + '\n\n直して、JSON 全体を出し直す。'
    line = {'no': no, 'ok': not errs, 'tries': n + 1, 'sec': round(time.time() - t0), **use}
    with (HERE / 'work' / 'align-en-usage.jsonl').open('a', encoding='utf-8') as f:
        f.write(json.dumps(line) + '\n')
    return line, errs


def main():
    a = argparse.ArgumentParser()
    a.add_argument('nos', nargs='+')
    a.add_argument('--jobs', type=int, default=4)
    a.add_argument('--model', default='opus')
    a = a.parse_args()

    def safe(no):
        try:
            return run(no, a.model)
        except Exception as e:  # noqa: BLE001
            return {'no': no, 'ok': False}, [repr(e)[:300]]
    with ThreadPoolExecutor(a.jobs) as ex:
        for line, errs in ex.map(safe, a.nos):
            print(line, errs[:5], flush=True)


if __name__ == '__main__':
    main()
