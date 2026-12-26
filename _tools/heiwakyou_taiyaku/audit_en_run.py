# -*- coding: utf-8 -*-
"""align_en_run.py が作った韓英の対応表を、別の回の claude -p に見直させる。直しがあれば check_align に通ったものだけ書く。
    python -I -X utf8 _tools/heiwakyou_taiyaku/audit_en_run.py [--jobs 6] HHNN …
直した点は work/align-en-audit/HHNN.txt に残る
"""
import json
import pathlib
import re
import sys
from concurrent.futures import ThreadPoolExecutor

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import align_en_run as A  # noqa: E402
import check_align as C  # noqa: E402

A.SYSTEM = 'あなたは、韓国語の原文と英語版の対応表を見直す監査役です。JSON だけを出力します。前置き・説明・コードブロックの印は書きません。'
ASK = '''

# 今回すること
下の対応表は、上の決まりで別の担当が作ったもの。原文と英語を最初から最後まで照らし、次の誤りを探す。
1. 英語の文が、違う韓国語の組に入っている（内容で確かめる。隣の組とのずれが多い）
2. 英語にもう訳がある韓国語を {"ko"} としている／英語に無い文なのに {"ko"} が無い
3. diff の中身が事実と違う（原文か英語版の読み違い）、または言い回しの違いにすぎず書くべきでない。書くべき違い（数・年・人・場所・主語・否定・列挙）が抜けている
4. en_only が、実は韓国語にある文である／その逆
好みの違いでは直さない。はっきりした誤りだけ直す。
出力: {"fixes": ["何をなぜ直したか、日本語で1行ずつ"], "groups": [直した組だけでなく、直した所を含む連続した組]}
直す組は "replace" に、置き換える範囲ごとに書く:
{"fixes": ["…"], "replace": [{"from": 最初の韓国語の番号, "to": 最後の韓国語の番号, "groups": [その範囲の新しい組を全部]}]}
英語の文を別の組へ移すときは、両方の組を replace に入れる。誤りが無ければ {"fixes": [], "replace": []} とだけ出力する。
'''


def one(no):
    try:
        sec = json.loads((A.SEC / f'{no}.json').read_text(encoding='utf-8'))
        path = A.AL / f'{no}.json'
        al = json.loads(path.read_text(encoding='utf-8'))
        ko = {x['n']: x['t'] for x in sec['ko']}
        base = (HERE / 'TASK-align-en.md').read_text(encoding='utf-8') + ASK + '\n\n# 材料\n' + (HERE / 'work' / 'sections-en' / f'{no}.txt').read_text(encoding='utf-8')
        base += '\n\n# 対応表\n' + '\n'.join(json.dumps(g, ensure_ascii=False) for g in al['groups'])
        prompt, errs = base, []
        for _ in range(3):
            if (HERE / 'work' / 'STOP').exists():
                return no, 'STOP'
            out, _e = A.ask(prompt, 'opus')
            try:
                r = json.loads(re.search(r'\{.*\}', out, re.S).group(0))
                if not r.get('replace'):
                    return no, 'OK 直し無し'
                gs = al['groups']
                for x in r['replace']:
                    keep = [g for g in gs if g['ko'] and x['from'] <= g['ko'][0] and g['ko'][-1] <= x['to']]
                    i = gs.index(keep[0])
                    assert gs[i:i + len(keep)] == keep, '範囲が続いていない'
                    for g in x['groups']:
                        for e in g.get('en', []):
                            if isinstance(e, dict) and e.get('ko') == '*':
                                e['ko'] = '\n'.join(ko.get(k, '') for k in g['ko'])
                    gs = gs[:i] + x['groups'] + gs[i + len(keep):]
                new = dict(al, groups=gs)
                errs = C.check_obj(new, sec)
            except Exception as e:
                errs = [f'読めない・当てられない: {e!r}']
            if not errs:
                drop = f'"en_drop": {al["en_drop"]}, ' if al.get('en_drop') else ''
                path.write_text('{"key": "%s", %s"groups": [\n%s\n]}\n' % (no, drop, ',\n'.join(json.dumps(g, ensure_ascii=False) for g in gs)), encoding='utf-8', newline='\n')
                d = HERE / 'work' / 'align-en-audit'
                d.mkdir(exist_ok=True)
                (d / f'{no}.txt').write_text('\n'.join(r.get('fixes', [])) + '\n', encoding='utf-8')
                return no, f'直した {len(r.get("fixes", []))}'
            prompt = base + '\n\n# 前の返事\n' + out + '\n\n# 当てたときの誤り（直してもう一度全部出力する）\n' + '\n'.join(errs[:30])
        return no, 'NG ' + ' / '.join(errs)[:200]
    except Exception as e:
        return no, f'NG 例外 {e!r}'


if __name__ == '__main__':
    a = sys.argv[1:]
    jobs = int(a.pop(a.index('--jobs') + 1)) if '--jobs' in a else 6
    with ThreadPoolExecutor(jobs) as ex:
        for r in ex.map(one, [x for x in a if x != '--jobs']):
            print(*r, flush=True)
    print('ALL DONE', flush=True)
