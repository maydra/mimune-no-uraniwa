# -*- coding: utf-8 -*-
"""韓英の対応表を claude -p に作らせ、check_align.py に通るまで直させる（2026-12-25、AI 訳だった105講演を公式の英語に置き換えたとき）。

    python -I -X utf8 _tools/heiwakyou_taiyaku/align_en_run.py new   [--jobs 5] [HHNN …]   # 丸ごと AI 訳だった講演（対応表の full_ai）
    python -I -X utf8 _tools/heiwakyou_taiyaku/align_en_run.py extra [--jobs 5] [HHNN …]   # 連載の73講演に、PDF から足した文（"x": 1）を入れる

合格したものだけ work/align-en/HHNN.json に書く。だめなものは前の対応表のまま残り、work/align-en-fail/ に最後の返事が残る。work/STOP で止まる。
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

SEC, AL = HERE / 'work' / 'sections', HERE / 'work' / 'align-en'
FAIL = HERE / 'work' / 'align-en-fail'
SYSTEM = ('あなたは韓国語の原文と英語版の対応表を作る係です。渡された決まりに従い、対応表の JSON だけを出力します。'
          '前置き・説明・コードブロックの印は書きません。道具は使えないので、材料は渡された文だけです。番号の抜けと重なりが無いことを、出力の前に自分で確かめます。')
OUT = ('\n\n# 今回の出し方\nファイルには書かず、対応表の JSON 全体を返事としてそのまま出力する（1組1行）。check_align.py はこちらで回し、誤りがあれば知らせる。\n'
       '韓国語のかたまり全体が英語に無いときは、{"ko": "*"} と書けばよい（全文を写さなくてよい。その組の ko が1つのときだけ）。\n')
EXTRA = ('\n\n# 今回すること\n下に、今の対応表がある。英語の材料に、前は無かった公式の文（番号 E{a}〜E{b}）が足された。これを今の対応表の正しい組に入れ、対応表の JSON 全体を出力する。\n'
         '- 足した文が訳している韓国語の {{"ko": "…"}} は、その文の番号に置き換える（一部だけなら、残りを {{"ko"}} で残す）\n'
         '- それ以外の組・番号・diff・note・en_only は変えない\n'
         '- 足した文が、もうある文の言い直し（同じ韓国語の訳が2つになる）なら、組に入れずに "en_drop": [番号] を JSON の一番上の段に書く\n')


def ask(prompt, model):
    env = {k: v for k, v in os.environ.items() if k != 'CLAUDECODE'}
    r = subprocess.run(['claude', '-p', '--model', model, '--effort', 'medium', '--tools', '', '--system-prompt', SYSTEM],
                       input=prompt, capture_output=True, text=True, encoding='utf-8', errors='replace',
                       cwd=tempfile.gettempdir(), env=env, shell=sys.platform == 'win32')
    return r.stdout, r.stderr


def run(no, mode, model):
    t0 = time.time()
    sec = json.loads((SEC / f'{no}.json').read_text(encoding='utf-8'))
    ko = {x['n']: x['t'] for x in sec['ko']}
    base = (HERE / 'TASK-align-en.md').read_text(encoding='utf-8') + OUT
    if mode == 'extra':
        ex = [x['s'] for x in sec['en'] if x.get('x')]
        old = json.loads((AL / f'{no}.json').read_text(encoding='utf-8'))
        base += EXTRA.format(a=ex[0], b=ex[-1])
    base += '\n\n# 材料\n' + (HERE / 'work' / 'sections-en' / f'{no}.txt').read_text(encoding='utf-8')
    if mode == 'extra':
        base += '\n\n# 今の対応表\n{"key": "%s", "groups": [\n%s\n]}' % (no, ',\n'.join(json.dumps(g, ensure_ascii=False) for g in old['groups']))
    prompt, errs = base, ['まだ']
    for n in range(4):
        if (HERE / 'work' / 'STOP').exists():
            return no, 'STOP'
        out, err = ask(prompt, model)
        m = re.search(r'\{.*\}', out, re.S)
        try:
            al = json.loads(m.group(0))
            assert isinstance(al['groups'], list)
        except Exception as e:
            errs = [f'JSON として読めない: {e}']; al = None
        if al:
            for g in al['groups']:
                for x in g.get('en', []):
                    if isinstance(x, dict) and x.get('ko') == '*':
                        x['ko'] = '\n'.join(ko.get(k, '') for k in g['ko'])
            drop = set(al.get('en_drop', []))
            errs = C.check_obj(al, sec, drop)
            if mode == 'new' and drop:
                errs.append('en_drop は使わない')
            if mode == 'extra':
                if drop - set(ex):
                    errs.append('en_drop に前からある文が入っている')
                keep = lambda a: [(g['ko'], [x for x in g['en'] if isinstance(x, int) and x not in ex]) for g in a['groups']]
                if keep(al) != keep(old):
                    errs.append('前からある組か番号が変わっている（足した文と {"ko"} だけを変える）')
        if not errs:
            (AL / f'{no}.json').write_text('{"key": "%s", %s"groups": [\n%s\n]}\n' % (
                no, f'"en_drop": {sorted(drop)}, ' if drop else '', ',\n'.join(json.dumps(g, ensure_ascii=False) for g in al['groups'])), encoding='utf-8', newline='\n')
            miss = sum(len(x['ko']) for g in al['groups'] for x in g['en'] if isinstance(x, dict))
            return no, f'OK {n + 1}回目 {int(time.time() - t0)}秒 組{len(al["groups"])} 英語に無い韓国語{miss}字 diff{sum(len(g.get("diff", [])) for g in al["groups"])} en_only{sum(len(g.get("en_only", [])) for g in al["groups"])}'
        FAIL.mkdir(exist_ok=True)
        (FAIL / f'{no}.txt').write_text('\n'.join(errs) + '\n----\n' + out + '\n' + err, encoding='utf-8')
        prompt = base + '\n\n# 前の返事\n' + out + '\n\n# check_align.py の誤り（ここを直して、JSON 全体をもう一度出力する）\n' + '\n'.join(errs[:40])
    return no, 'NG ' + ' / '.join(errs)[:300]


def main():
    a = argparse.ArgumentParser()
    a.add_argument('mode', choices=['new', 'extra']); a.add_argument('nos', nargs='*')
    a.add_argument('--jobs', type=int, default=5); a.add_argument('--model', default='opus')
    a = a.parse_args()
    todo = []
    for p in sorted(SEC.glob('*.json')):
        al = json.loads((AL / p.name).read_text(encoding='utf-8'))
        ex = {x['s'] for x in json.loads(p.read_text(encoding='utf-8'))['en'] if x.get('x')}
        used = {x for g in al['groups'] for x in g['en'] if isinstance(x, int)} | set(al.get('en_drop', []))
        if a.nos and p.stem not in a.nos:
            continue
        if (a.mode == 'new' and al.get('full_ai')) or (a.mode == 'extra' and not al.get('full_ai') and ex - used):
            todo.append(p.stem)
    print(a.mode, len(todo), '講演', flush=True)

    def safe(no):
        try:
            return run(no, a.mode, a.model)
        except Exception as e:
            return no, f'NG 例外 {e!r}'
    with ThreadPoolExecutor(a.jobs) as ex:
        for r in ex.map(safe, todo):
            print(*r, flush=True)
    print('ALL DONE', flush=True)


if __name__ == '__main__':
    main()
