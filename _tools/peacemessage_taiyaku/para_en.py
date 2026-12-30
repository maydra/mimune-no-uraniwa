# -*- coding: utf-8 -*-
"""英語の版を替えて、英語の段落ごとに韓国語・日本語を区切り直す（2026-12-30）。

    python -I -X utf8 _tools/peacemessage_taiyaku/para_en.py run [--jobs 8] NN …    # work/para-en/NN.en.txt（src/en と同じ形）→ NN.json
    python -I -X utf8 _tools/peacemessage_taiyaku/para_en.py apply NN …             # src/en・src/split・work/align・align-en・trans/en に書く

run は TASK-para-en.md を claude -p に渡す。apply は、日本語の対応表を元の組から引き継ぐ。
元のかたまりの途中で切る所は、日本語の文を数と長さで割り振って一覧に出す（目で確かめる。直すときは work/para-en/ja-fix.json の {"NN": {"文の番号": 行の番号}}）。
"""
import argparse
import json
import pathlib
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import align_en_run as A  # noqa: E402
import check_align as C  # noqa: E402
import frags  # noqa: E402

W = HERE / 'work' / 'para-en'
SENT = re.compile(r'(?<=[.?!])\s+')
NUM = [chr(0x2460 + i) for i in range(20)] + [chr(0x3251 + i) for i in range(15)]


def read_en(path):
    out, p = [], 1
    for line in path.read_text(encoding='utf-8').splitlines():
        if not line.strip():
            p += 1
            continue
        m = re.match(r'(#+) ', line)
        out.append({'s': len(out) + 1, 'p': p, 't': line[m.end():] if m else line, 'kind': 'head' if m else 'p'})
    return out


def original(no):
    """組み直す前の節（prepare.py が書いたまま）に、新しい英語を付ける"""
    sec = json.loads((HERE / 'work' / 'sections' / f'{no}.json').read_text(encoding='utf-8'))
    sec['en'] = read_en(W / f'{no}.en.txt')
    return sec


def material(sec, old):
    out = ['## 韓国語']
    for x in sec['ko']:
        ss = SENT.split(x['t'])
        t = ' '.join(f'{NUM[i]}{s}' for i, s in enumerate(ss)) if x['kind'] == 'p' and len(ss) > 1 else x['t']
        out.append(f'K{x["n"]}' + (f' [{A.TAG[x["kind"]]}]' if x['kind'] in A.TAG else '') + f': {t}')
    out.append('\n## 英語')
    last = 0
    for x in sec['en']:
        if x['p'] != last:
            out.append(f'P{x["p"]}' + (' 見出し' if x['kind'] == 'head' else '') + ':')
            last = x['p']
        out.append(f'E{x["s"]}: {x["t"]}')
    out.append('\n## 前の英語版に付けた注（K は韓国語のかたまり）')
    for g in old:
        for k in ('words', 'diff'):
            if g.get(k):
                out.append(f'K{g["ko"]} {k}: ' + json.dumps(g[k], ensure_ascii=False))
    return '\n'.join(out)


def build(al, sec):
    """返事の rows → 組み直した節・英語の対応表・英訳。形の誤りは errs"""
    s2 = {**sec, 'ko': [dict(x) for x in sec['ko']]}
    rows, tr, split, groups = al['rows'], {}, [], []
    for r in rows:
        ko = []
        if r['ko']:
            split.append(r['ko'])
            ko = [len(split)]
        groups.append({**{k: v for k, v in r.items() if k != 'ko'}, 'ko': ko})
    frags.resplit_units(s2, split)
    al2 = {'key': sec['key'], 'groups': [{'ko': g.pop('ko'), **g} for g in groups]}
    errs = A.finish(al2, s2, tr) + C.check(sec['key'], 'en', obj=(al2, s2))[0]
    par = {x['s']: x['p'] for x in sec['en']}
    where = {}
    for i, g in enumerate(al2['groups'], 1):
        for x in g['en']:
            if isinstance(x, int):
                where.setdefault(par.get(x), set()).add(i)
        t = '\n'.join(x['t'] for x in sec['en'] if x['s'] in g['en'])
        for d in g.get('diff', []):
            for q in re.findall(r'"([^"]+)"', d.split('(the English')[-1]):
                for part in re.split(r'\s*(?:…|\.\.\.)\s*', q):
                    n = lambda z: re.sub(r'\W+', ' ', z).strip().lower()
                    if n(part) not in n(t):
                        errs.append(f'行{i}: diff の引用「{part}」が、その行の英語に無い')
    note = [f'P{p} が {sorted(v)} 行に分かれている' for p, v in where.items() if len(v) > 1]
    note += [f'行{i} に段落 {sorted(ps)}' for i, g in enumerate(al2['groups'], 1)
             if len(ps := {par[x] for x in g['en'] if isinstance(x, int)}) > 1]
    return s2, al2, tr, split, errs, note


def run(no, model):
    t0, use = time.time(), {}
    sec = original(no)
    old = json.loads((A.AL / f'{no}.json').read_text(encoding='utf-8'))['groups']
    base = (HERE / 'TASK-para-en.md').read_text(encoding='utf-8') + f'\n\n# 材料（key は "{no}"）\n' + material(sec, old)
    prompt, note = base, []
    for n in range(3):
        out, u = A.ask(prompt, model)
        for k, v in u.items():
            if isinstance(v, int):
                use[k] = use.get(k, 0) + v
        try:
            al = json.loads(out[out.index('{'):out.rindex('}') + 1])
            *_, errs, note = build(al, sec)
        except Exception as e:  # noqa: BLE001
            errs = [f'JSON が読めない・形が違う: {e!r}']
        (W / f'{no}.{"json" if not errs else "fail.txt"}').write_text(out[out.find('{'):out.rfind('}') + 1] if not errs else '\n'.join(errs) + '\n\n' + out, encoding='utf-8')
        if not errs:
            break
        prompt = base + '\n\n# 前の返事\n' + out + '\n\n# 検査で出た誤り\n' + '\n'.join(errs) + '\n\n直して、JSON 全体を出し直す。'
    return {'no': no, 'ok': not errs, 'tries': n + 1, 'sec': round(time.time() - t0),
            'in': sum(v for k, v in use.items() if k.endswith('input_tokens')), 'out': use.get('output_tokens')}, errs + note


def ja_groups(sec, split, old, fix):
    """元の組の日本語を、新しい行（split）へ割り振る。元のかたまりを途中で切る所は report に出す"""
    ja = {x['s']: x['t'] for x in sec['ja']}
    unit = {}       # (かたまり, 文) → 行
    n_of = {x['n']: SENT.split(x['t']) for x in sec['ko']}
    for u, specs in enumerate(split, 1):
        for sp in specs:
            k, _, r = sp.partition(':')
            a, b = map(int, r.split('-')) if r else (1, len(n_of[int(k)]))
            unit.update({(int(k), i): u for i in range(a, b + 1)})
    rows, pre, report = {u: {'ko': [u], 'ja': []} for u in range(1, len(split) + 1)}, {}, []

    def add(u, g, items, diff=True):
        r = rows[u]
        r['ja'] += items
        only = [x for x in g.get('ja_only', []) if x in items]
        if only:
            ks = SENT.split(g['ja_only_ko'])
            if len(ks) == len(g['ja_only']):
                ks = [k for x, k in zip(g['ja_only'], ks) if x in only]
            r['ja_only'] = r.get('ja_only', []) + only
            r['ja_only_ko'] = (r.get('ja_only_ko', '') + ' ' + ' '.join(ks)).strip()
        if diff and g.get('diff'):
            r['diff'] = r.get('diff', []) + g['diff']
    for gi, g in enumerate(old):
        if not g['ko']:
            nxt = next((h['ko'][0] for h in old[gi:] if h['ko']), None)
            pre.setdefault(unit[(nxt, 1)] if nxt else len(split) + 1, []).append({k: v for k, v in g.items() if k != 'note'})
            continue
        ss = [(k, i, s) for k in g['ko'] for i, s in enumerate(n_of[k], 1)]
        us = [unit[(k, i)] for k, i, _ in ss]
        if len(set(us)) == 1:
            add(us[0], g, g['ja'])
            continue
        # 途中で切る: 文の長さの割合が近くなるように、順を保って割り振る
        L = [len(s) for *_, s in ss]
        J = g['ja']
        jl = [len(ja[x]) if isinstance(x, int) else len(x['ko']) * 1.2 for x in J]
        uu = sorted(set(us))
        kl = [sum(l for l, u in zip(L, us) if u == v) for v in uu]
        if len(J) == len(ss):
            to = us[:]
        else:
            best = {0: (0, [])}
            for m, share in enumerate(kl):
                new = {}
                for a, (c, path) in best.items():
                    for b in range(a, len(J) + 1):
                        if m == len(kl) - 1 and b != len(J):
                            continue
                        d = c + (sum(jl[a:b]) / sum(jl) - share / sum(kl)) ** 2
                        if b not in new or d < new[b][0]:
                            new[b] = (d, path + [uu[m]] * (b - a))
                best = new
            to = best[len(J)][1]
        to = [fix.get(str(x), t) if isinstance(x, int) else t for x, t in zip(J, to)]
        for x_i, x in enumerate(J):
            if isinstance(x, dict):
                f = C.flat(x['ko'])
                to[x_i] = next(v for v in uu if f in C.flat(''.join(s for (*_, s), u in zip(ss, us) if u == v)))
        home = uu[-1]
        for v in uu:
            its = [x for x, t in zip(J, to) if t == v]
            txt = ''.join(ja.get(x, '') for x in its if isinstance(x, int))
            if any(q in txt for d in g.get('diff', []) for q in re.findall(r'「([^「」]+)」', d)):
                home = v
        for v in uu:
            add(v, g, [x for x, t in zip(J, to) if t == v], v == home)
            report.append((gi + 1, v, '同数' if len(J) == len(ss) else '割合', ' '.join(s for (*_, s), u in zip(ss, us) if u == v),
                           [f'J{x} {ja[x]}' if isinstance(x, int) else x['ko'] for x, t in zip(J, to) if t == v], g.get('diff', []) if v == home else []))
    out = []
    for u in range(1, len(split) + 1):
        out += pre.get(u, []) + [rows[u]]
    return regroup(out + pre.get(len(split) + 1, []), sec['key'], ja), report


def regroup(gs, no, ja):
    """韓国語に無い日本語（ja_only）を、英語だけの段落と横に並ぶ組に分ける（work/para-en/ja-extra.json の [[行の番号, [文の番号…]], …]。その行の後に置く）"""
    f = W / 'ja-extra.json'
    ex = json.loads(f.read_text(encoding='utf-8')).get(no, []) if f.exists() else []
    if not ex:
        return gs
    kt = {}
    moved = {x for _, xs in ex for x in xs}
    for g in gs:            # 付けた韓国語訳を文ごとに
        if moved & set(g.get('ja_only', [])):
            ks = SENT.split(g['ja_only_ko'])
            assert len(ks) == len(g['ja_only']), (no, g['ko'], len(ks), len(g['ja_only']), g['ja_only'])
            kt.update(zip(g['ja_only'], ks))
    out = []
    for g in gs:
        g = {**g, 'ja': [x for x in g['ja'] if isinstance(x, dict) or x not in moved]}
        if moved & set(g.get('ja_only', [])):
            g['ja_only'] = [x for x in g['ja_only'] if x not in moved]
            g['ja_only_ko'] = ' '.join(kt[x] for x in g['ja_only'])
            if not g['ja_only']:
                del g['ja_only'], g['ja_only_ko']
        if g['ko'] or g['ja']:
            out.append(g)
        if g['ko']:
            out += [{'ko': [], 'ja': xs, 'ja_only': xs, 'ja_only_ko': ' '.join(kt[x] for x in xs)} for u, xs in ex if u == g['ko'][-1]]
    return out


def apply(no, write=True):
    sec = original(no)
    src = W / f'{no}.old-ja.json'       # 組み直す前の日本語の対応表（2回目からはこれを使う）
    if not src.exists():
        src.write_text((HERE / 'work' / 'align' / f'{no}.json').read_text(encoding='utf-8'), encoding='utf-8')
    old = json.loads(src.read_text(encoding='utf-8'))['groups']
    fx = W / 'ja-fix.json'
    fix = json.loads(fx.read_text(encoding='utf-8')).get(no, {}) if fx.exists() else {}
    s2, al, tr, split, errs, _ = build(json.loads((W / f'{no}.json').read_text(encoding='utf-8')), sec)
    ja, report = ja_groups(sec, split, old, fix)
    errs += C.check(no, 'ja', obj=({'key': no, 'groups': ja}, s2))[0]
    if errs:
        return errs, report
    dump = lambda g: '{"key": "%s", "groups": [\n%s\n]}\n' % (no, ',\n'.join(json.dumps(x, ensure_ascii=False) for x in g))
    for p, t in ((HERE / 'src/en' / f'{no}.txt', (W / f'{no}.en.txt').read_text(encoding='utf-8')),
                 (HERE / 'src/split' / f'{no}.json', '[\n' + ',\n'.join(json.dumps(x) for x in split) + '\n]\n'),
                 (HERE / 'work/align' / f'{no}.json', dump(ja)), (A.AL / f'{no}.json', dump(al['groups'])),
                 (A.TR / f'{no}.json', json.dumps(tr, ensure_ascii=False, indent=1) + '\n')):
        p.write_text(t, encoding='utf-8', newline='\n')
    return [], report


def main():
    a = argparse.ArgumentParser()
    a.add_argument('cmd', choices=['run', 'apply'])
    a.add_argument('nos', nargs='+')
    a.add_argument('--jobs', type=int, default=8)
    a.add_argument('--model', default='opus')
    a = a.parse_args()
    if a.cmd == 'run':
        def safe(no):
            try:
                return run(no, a.model)
            except Exception as e:  # noqa: BLE001
                return {'no': no, 'ok': False}, [repr(e)[:300]]
        with ThreadPoolExecutor(a.jobs) as ex:
            for line, errs in ex.map(safe, a.nos):
                print(line, errs[:12], flush=True)
        return
    lines = []
    for no in a.nos:
        errs, rep = apply(no)
        print(no, 'NG' if errs else 'OK', errs[:6], f'途中で切った所 {len({r[0] for r in rep})}')
        for gi, u, how, k, j, d in rep:
            lines.append(f'[{no} 組{gi} → 行{u} {how}] {k}\n    ' + ' / '.join(j) + (f'\n    注: {d}' if d else ''))
    (W / 'ja-split.txt').write_text('\n'.join(lines), encoding='utf-8')


if __name__ == '__main__':
    main()
