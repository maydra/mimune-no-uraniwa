# -*- coding: utf-8 -*-
"""組むときに見つかった字の誤り（work/fine の m）を、文と相手の訳に照らして確かめ、直し（work/typo.json）にする。
    python -X utf8 typo.py judge [--jobs 6]     # 40件ずつ claude -p に判定させる（work/typo/NN.json、済みは飛ばす）
    python -X utf8 typo.py merge                # work/typo.json = {名前: {単位: {"ko|ja|en": {文の番号: [[元, 後]…]}}}}
build.py が work/typo.json を文に当てる。日本語のページへは apply_ja.py
"""
import json, re, sys
from concurrent.futures import ThreadPoolExecutor
import fine as F
TY = F.HERE / 'work/typo'
F.SYSTEM = 'あなたは校正者です。JSON だけを出力します。前置き・説明・コードブロックの印は書きません。'
ASK = '''本の文字（紙面の読み取り）に見つかった誤りらしい所を、1件ずつ確かめる。`S` がその文、`相手` が対応する別の言語の文、`覚え` が見つけた人の書き付け。
- 読み取り・打ち間違いとして確かなもの（字形の似た字の取り違え、濁点の違い、字の脱け・重なり、句点の脱け、余分な記号、柱や見出しの混入、語の途中のハイフンや引用の印の脱け）だけを直す
- 訳し方・言葉選び・事実の誤り・表記の好み・原典がそう書いていそうな所は直さない。元の字が推測でしか分からないときも直さない
- 直しは `S` の中にちょうど1回だけ出てくる短い語句 → 直した語句。前後の字を足して1回だけになるようにする。覚えに無い所は直さない
出力: {"r":[{"i":番号,"f":[["元の語句","直した語句"]]}, …]}。直さない件は "f":[] とする。全件を出す。

'''
LL = {'K': 'ko', 'J': 'ja', 'E': 'en'}


def items():
    out, seen = [], set()
    for f in sorted(F.FI.glob('*.json')):
        U = {u['u']: u for u in json.loads((F.UN / f.name).read_text(encoding='utf-8'))}
        for x in json.loads(f.read_text(encoding='utf-8')):
            for m in x.get('m', []):
                h = re.match(r'\s*([KJE])(\d+)', str(m))
                if not h or (f.stem, x['u'], str(m)) in seen:
                    continue
                seen.add((f.stem, x['u'], str(m)))
                L, n = LL[h[1]], int(h[2])
                if n > len(U[x['u']][L]):
                    continue
                fld = {'ko': 'k', 'ja': 'j', 'en': 'e'}[L]
                g = next((g for g in x['g'] if n in g.get(fld, [])), {})
                o, of = ('ja', 'j') if L == 'ko' else ('ko', 'k')
                other = ' '.join(U[x['u']][o][y - 1][0] for y in g.get(of, []) if isinstance(y, int))
                out.append({'name': f.stem, 'u': x['u'], 'L': L, 'n': n, 's': U[x['u']][L][n - 1][0], 'other': other[:500], 'm': str(m)})
    return out


def judge(jobs):
    TY.mkdir(exist_ok=True)
    A = items()
    (F.HERE / 'work/typo-items.json').write_text(json.dumps(A, ensure_ascii=False), encoding='utf-8')
    def one(b):
        p = TY / f'{b:03d}.json'
        if p.exists():
            return b, '済'
        part = list(enumerate(A))[b * 40:(b + 1) * 40]
        prompt, errs = ASK + '\n\n'.join(f'[{i}]\nS: {a["s"]}\n相手: {a["other"]}\n覚え: {a["m"]}' for i, a in part), []
        q = prompt
        for _ in range(3):
            txt, _u, bad = F.ask(q, 'opus')
            if bad:
                return b, 'NG ' + txt[:150]
            try:
                r = {x['i']: x['f'] for x in json.loads(re.search(r'\{.*\}', txt, re.S).group(0))['r']}
                errs = [f'{i} が無い' for i, _a in part if i not in r]
                errs += [f'{i}: 「{o}」は S に {a["s"].count(o)} 回' for i, a in part for o, _n in r.get(i, []) if a['s'].count(o) != 1]
            except Exception as e:
                errs = [repr(e)]
            if not errs:
                p.write_text(json.dumps([[A[i], f] for i, f in r.items() if i < len(A)], ensure_ascii=False, indent=0), encoding='utf-8')
                return b, f'OK 直す{sum(map(bool, r.values()))}/{len(part)}'
            q = prompt + '\n\n# 前の返事の誤り（全件を出し直す）\n' + '\n'.join(errs)
        return b, 'NG ' + ' / '.join(errs)[:200]
    n = -(-len(A) // 40)
    print(len(A), '件', n, '組', flush=True)
    with ThreadPoolExecutor(jobs) as ex:
        for r in ex.map(one, range(n)):
            print(*r, flush=True)
    print('ALL DONE')


def merge():
    T, n = {}, 0
    for p in sorted(TY.glob('*.json')):
        for a, f in json.loads(p.read_text(encoding='utf-8')):
            d = T.setdefault(a['name'], {}).setdefault(str(a['u']), {}).setdefault(a['L'], {}).setdefault(str(a['n']), [])
            for x in f:
                if x not in d and x[0] != x[1]:
                    d.append(x); n += 1
    (F.HERE / 'work/typo.json').write_text(json.dumps(T, ensure_ascii=False, indent=0), encoding='utf-8')
    print(n, '件の直し')


if __name__ == '__main__':
    judge(int(sys.argv[3]) if '--jobs' in sys.argv else 6) if sys.argv[1] == 'judge' else merge()
