# -*- coding: utf-8 -*-
"""fine.py が組んだものを、別の回の claude -p に読み合わせさせる。直しは検査（fine.check）に通ったものだけ当てる。
    python -X utf8 audit.py [--jobs 6] [名前の頭 …]     # 済んだもの（work/audit/名前.txt）は飛ばす
直す前は work/fine-before/ に残る
"""
import argparse, json, re, shutil
from concurrent.futures import ThreadPoolExecutor
import fine as F
AU, BE = F.HERE / 'work/audit', F.HERE / 'work/fine-before'
F.SYSTEM = 'あなたは、韓国語の原文・日本語版・英語版の対応表を見直す監査役です。JSON だけを出力します。前置き・説明・コードブロックの印は書きません。'
ASK = '''

# 今回すること
下は、上の決まりで別の担当が組んだ対応表。単位（U）の中を `--- 組N` で区切り、文を番号と本文で並べてある。`{t}` は非公式訳、`注` は jd/ed、`だけ` は jo/eo とその韓国語訳。全部の組を読み、次のはっきりした誤りだけを直す。
1. 訳書の文が、違う組に入っている（隣の組とのずれが多い）。並んだ3か国語が同じことを言っていない
2. 訳書にもう訳がある所に `{t}` がある／まるごと訳書に無い韓国語の文なのに `{t}` が無い
3. `{t}` の訳が韓国語と違う（主語・否定・数・人）、隣の公式の文と同じことをくり返している、文として読めない
4. 注の中身が事実と違う（読み違い）、または言い回しの違いにすぎない。数・年・人・場所・否定・主語・列挙の食い違いなのに注が無い
5. 「だけ」が、実は韓国語にある文である／その逆
6. 割れるのに韓国語3文以上が1つの組になっている
好みでは直さない。直すときは、その単位を丸ごと（変えない組も含めて全部）もとの JSON の形で出す。
出力: {"fixes":["U3: 何をなぜ直したか、日本語で1行"],"units":[{"u":3,"g":[…]}]}。誤りが無ければ {"fixes":[],"units":[]}
'''


def view(units, X):
    U, o = {u['u']: u for u in units}, []
    for x in X:
        u = U[x['u']]
        o.append(f'## U{x["u"]}')
        for i, g in enumerate(x['g'], 1):
            o.append(f'--- 組{i}')
            o += [f'K{n}: {u["ko"][n - 1][0]}' for n in g.get('k', [])] or [f'K（無し） kt: {g.get("kt", "")}']
            for f, L, c in (('j', 'ja', 'J'), ('e', 'en', 'E')):
                o += [f'{c}{y}: {u[L][y - 1][0]}' if isinstance(y, int) else f'{c} {{t}} k{y.get("k", "")}: {y["t"]}' for y in g.get(f, [])]
                o += [f'  注{f}d: {d}' for d in g.get(f + 'd', [])]
                if g.get(f + 'o'):
                    o.append(f'  だけ{f}o {g[f + "o"]}: {g.get(f + "ok", "")}')
    return '\n'.join(o)


def one(name, model):
    units = json.loads((F.UN / f'{name}.json').read_text(encoding='utf-8'))
    p = F.FI / f'{name}.json'
    X = json.loads(p.read_text(encoding='utf-8'))
    base = (F.HERE / 'TASK-fine.md').read_text(encoding='utf-8') + ASK + '\n\n# 対応表\n' + view(units, X)
    prompt, errs = base, []
    for _ in range(3):
        if (F.HERE / 'work/STOP').exists():
            return name, 'STOP'
        txt, us, bad = F.ask(prompt, model)
        if bad:
            if re.search(r'(usage|session|weekly|hit your|rate).{0,30}limit', txt, re.I):
                (F.HERE / 'work/STOP').write_text(txt[:300], encoding='utf-8')
            return name, 'NG 呼び出し: ' + txt[:160].replace('\n', ' ')
        try:
            r = json.loads(re.search(r'\{.*\}', txt, re.S).group(0))
            new = {x['u']: x for x in r['units']}
            for x in new.values():
                for g in x['g']:
                    for f in ('jd', 'ed'):
                        if isinstance(g.get(f), str):
                            g[f] = [g[f]]
            errs = F.check([u for u in units if u['u'] in new], {'units': list(new.values())}) if new else []
        except Exception as e:
            errs = [f'JSON: {e!r}']
        if not errs:
            if new:
                BE.mkdir(exist_ok=True)
                shutil.copy(p, BE / p.name)
                out = [{**new[x['u']], 'm': x.get('m', []) + new[x['u']].get('m', [])} if x['u'] in new else x for x in X]
                p.write_text(json.dumps(out, ensure_ascii=False, indent=0), encoding='utf-8')
            AU.mkdir(exist_ok=True)
            (AU / f'{name}.txt').write_text('\n'.join(map(str, r.get('fixes', []))) + '\n', encoding='utf-8')
            return name, f'OK 直し{len(new)}単位 出{us.get("output_tokens")}'
        prompt = base + '\n\n# 前の返事\n' + txt + '\n\n# 前の返事の誤り（直してもう一度、直す単位を全部出す）\n' + '\n'.join(errs[:30])
    return name, 'NG ' + ' / '.join(errs)[:200]


if __name__ == '__main__':
    a = argparse.ArgumentParser(); a.add_argument('names', nargs='*'); a.add_argument('--jobs', type=int, default=6); a.add_argument('--model', default='opus'); a.add_argument('--max', type=int, default=999)
    a = a.parse_args()
    todo = [f.stem for f in sorted(F.FI.glob('*.json')) if (not a.names or any(f.stem.startswith(n) for n in a.names)) and not (AU / f'{f.stem}.txt').exists()][:a.max]
    print(len(todo), '本', flush=True)
    def safe(n):
        try:
            return one(n, a.model)
        except Exception as e:
            return n, f'NG 例外 {e!r}'
    with ThreadPoolExecutor(a.jobs) as ex:
        for r in ex.map(safe, todo):
            print(*r, flush=True)
    print('ALL DONE', flush=True)
