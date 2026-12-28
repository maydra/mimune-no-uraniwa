# -*- coding: utf-8 -*-
"""番号ごとの行（parse.py）を、文の組に細かく刻む。claude -p に TASK-fine.md で組ませ、番号の抜け・重なりを確かめてから work/fine/ に書く。
    python -X utf8 fine.py prep                       # work/units/HHCCXX-P.json（韓国語 約6,000字ごと）
    python -X utf8 fine.py run [--jobs 5] [--model opus] [名前の頭 …]     # 済んだものは飛ばす。work/STOP で止まる
    python -X utf8 fine.py stat                       # 組の数・非公式訳・注・長さの外れ
"""
import argparse, json, os, pathlib, re, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
UN, FI, FAIL = (HERE / 'work' / x for x in ('units', 'fine', 'fine-fail'))
LET = {'ko': 'K', 'ja': 'J', 'en': 'E'}
SYSTEM = ('あなたは韓国語の原文・日本語版・英語版の文を対応させる係です。渡された決まりに従い、JSON だけを出力します。前置き・説明・コードブロックの印は書きません。'
          '道具は使えません。番号の抜けと重なりが無いことを、出力の前に自分で確かめます。')
ABBR = re.compile(r"\b(?:Mr|Mrs|Ms|Dr|Rev|St|Jr|Sr|vs|No|Prof|Gen|Col|Sen|Gov|Lt|Inc|Ltd|Co|Mt|[A-Z]|a\.m|p\.m|U\.S|U\.N)\.$")
QUO = {'ko': ('‘“「『(', '’”」』)'), 'ja': ('「『（(', '」』）)'), 'en': ('(', ')')}


def sents(L, text):
    """[(文, 段落の頭か)]。引用・かっこの中では切らない（閉じ忘れで1つが長くなりすぎるときは、中でも切る）"""
    out = []
    for para in text.split('\n'):
        para = para.strip()
        if not para:
            continue
        for strict in (True, False):
            cur, depth, dq, res = '', 0, False, []
            for i, ch in enumerate(para):
                cur += ch
                if ch in QUO[L][0]:
                    depth += 1
                elif ch in QUO[L][1]:
                    depth = max(0, depth - 1)
                elif ch == '"' and L == 'en':
                    dq = not dq
                nxt = para[i + 1:i + 2]
                if strict and (depth or dq):
                    continue
                if L == 'ja':
                    end = re.search(r'[。？！][」』）)]*$', cur) and nxt not in tuple('。？！」』）)、') and nxt != 'と'
                else:
                    end = re.search(r'[.?!]["”’\')\]]*$', cur) and (nxt == ' ') and not (L == 'en' and (ABBR.search(cur) or re.match(r'\s\(\d{3}-\d{3}|\s\(\d{4}/', para[i + 1:])))
                if end:
                    res.append(cur.strip()); cur = ''
            if cur.strip():
                res.append(cur.strip())
            if not strict or max(map(len, res)) < (700 if L == 'en' else 330):
                break
        out += [(s, j == 0) for j, s in enumerate(res)]
    return out


def prep():
    import build as B
    import parse as P
    if list(FI.glob('*.json')) and '--force' not in sys.argv:
        sys.exit('組み終わったものがある。材料を作り直すと文の番号がずれるので止めた（承知なら --force）')
    A, _ = P.load_all()
    UN.mkdir(parents=True, exist_ok=True)
    want, tot = set(), [0, 0, 0]
    for k, S in A.items():
        rows, part, size, p = B.rows_of(k, S), [], 0, 1
        def flush():
            nonlocal part, size, p
            if part:
                name = '%02d%02d%02d-%d' % (*k, p)
                want.add(name)
                (UN / f'{name}.json').write_text(json.dumps(part, ensure_ascii=False, indent=0), encoding='utf-8')
                part, size, p = [], 0, p + 1
        left = sum(len(r.get('ko', '')) for r in rows if r['k'] != 'sub')
        n = max(1, round(left / 5500)); lim = left / n
        for i, r in enumerate(rows):
            if r['k'] == 'sub':
                continue
            u = {'u': i, **{L: sents(L, r.get(L, '') if r.get(L) != '〔원문 없음〕' else '') for L in LET}}
            part.append(u); size += len(r.get('ko', ''))
            for a, L in enumerate(LET):
                tot[a] += len(u[L])
            if size >= lim:
                flush()
        flush()
    for f in UN.glob('*.json'):
        if f.stem not in want:
            f.unlink()
    print(len(want), '本', dict(zip(LET, tot)))


def show(units):
    o = []
    for u in units:
        o.append(f'## U{u["u"]}')
        for L, c in LET.items():
            o += [f'{c}{i}:{"¶" if h and i > 1 and L != "ko" else ""} {t}' for i, (t, h) in enumerate(u[L], 1)] or [f'{c}: （無し）']
    return '\n'.join(o)


def check(units, res):
    errs, got = [], {x.get('u'): x for x in res.get('units', [])}
    for u in units:
        r = got.get(u['u'])
        if not r:
            errs.append(f'U{u["u"]} が無い'); continue
        U = f'U{u["u"]}'
        kk = [n for g in r['g'] for n in g.get('k', [])]
        if kk != list(range(1, len(u['ko']) + 1)):
            errs.append(f'{U}: k が 1〜{len(u["ko"])} の順にそろっていない（{kk}）')
        for f, L in (('j', 'ja'), ('e', 'en')):
            ns = [x for g in r['g'] for x in g.get(f, []) if isinstance(x, int)]
            w = set(range(1, len(u[L]) + 1))
            if sorted(ns) != sorted(w):
                errs.append(f'{U}: {LET[L]} の抜け {sorted(w - set(ns))} 重なり {sorted({n for n in ns if ns.count(n) > 1})} 無い番号 {sorted(set(ns) - w)}')
            for g in r['g']:
                here = g.get(f, [])
                for x in here:
                    if isinstance(x, dict):
                        t = x.get('t', '')
                        if not t.strip():
                            errs.append(f'{U}: 空の t')
                        if L == 'ja' and (re.search('[가-힣]', t) or '──' in t or '—' in t) or L == 'en' and re.search('[가-힣ぁ-ん]', t):
                            errs.append(f'{U}: {f} の t の言語か記号がおかしい: {t[:40]}')
                    elif not isinstance(x, int):
                        errs.append(f'{U}: {f} の中身は番号か {{"t","k"}}')
                if g.get('k') and not here:
                    errs.append(f'{U}: k{g["k"]} の組の {f} が空。{{"t"}} で訳すか、組をまとめる')
                o = g.get(f + 'o', [])
                if o and (not set(o) <= {x for x in here if isinstance(x, int)} or not re.search('[가-힣]', g.get(f + 'ok', ''))):
                    errs.append(f'{U}: {f}o はその組の番号で、{f}ok に韓国語訳を')
                for d in g.get(f + 'd', []):
                    if re.search(r'(?<![A-Za-z])[KJEU]\d+|組\d', d):
                        errs.append(f'{U}: 注に番号: {d[:40]}')
        for g in r['g']:
            if not g.get('k') and not re.search('[가-힣]', g.get('kt', '')):
                errs.append(f'{U}: k が空の組には kt（韓国語訳）が要る')
    return errs


def ask(prompt, model):
    env = {k: v for k, v in os.environ.items() if k != 'CLAUDECODE'}
    r = subprocess.run(['claude', '-p', '--model', model, '--effort', 'medium', '--tools', '', '--strict-mcp-config', '--setting-sources', 'project', '--disable-slash-commands', '--no-session-persistence', '--output-format', 'json', '--system-prompt', SYSTEM],
                       input=prompt, capture_output=True, text=True, encoding='utf-8', errors='replace', cwd=tempfile.gettempdir(), env=env, shell=sys.platform == 'win32')
    try:
        d = json.loads(r.stdout)
        return d.get('result', ''), d.get('usage', {}), bool(d.get('is_error'))
    except Exception:
        return r.stdout + r.stderr, {}, True


def one(name, model, out):
    t0 = time.time()
    units = json.loads((UN / f'{name}.json').read_text(encoding='utf-8'))
    base = (HERE / 'TASK-fine.md').read_text(encoding='utf-8') + '\n\n# 材料\n' + show(units)
    prompt, ok, errs, use = base, {}, [], [0, 0]
    for n in range(4):
        if (HERE / 'work/STOP').exists():
            return name, 'STOP'
        txt, us, bad = ask(prompt, model)
        if bad:
            FAIL.mkdir(exist_ok=True); (FAIL / f'{name}.txt').write_text(txt, encoding='utf-8')
            if re.search(r'(usage|session|weekly|hit your|rate).{0,30}limit', txt, re.I):
                (HERE / 'work/STOP').write_text(txt[:300], encoding='utf-8')
            return name, 'NG 呼び出し: ' + txt[:160].replace('\n', ' ')
        use[0] += us.get('input_tokens', 0) + us.get('cache_creation_input_tokens', 0) + us.get('cache_read_input_tokens', 0); use[1] += us.get('output_tokens', 0)
        try:
            res = json.loads(re.search(r'\{.*\}', txt, re.S).group(0))
            for x in res['units']:
                for g in x.get('g', []):
                    for f in ('jd', 'ed'):
                        if isinstance(g.get(f), str):
                            g[f] = [g[f]]
                x['m'] = [x['m']] if isinstance(x.get('m'), str) else x.get('m', [])
                u = next((u for u in units if u['u'] == x.get('u')), None)
                if u and not check([u], {'units': [x]}):
                    ok[x['u']] = x
        except Exception as e:
            res = {'units': []}; errs = [f'JSON: {e}']
        rest = [u for u in units if u['u'] not in ok]
        if not rest:
            out.mkdir(parents=True, exist_ok=True)
            (out / f'{name}.json').write_text(json.dumps([ok[u['u']] for u in units], ensure_ascii=False, indent=0), encoding='utf-8')
            return name, f'OK {n + 1}回 {int(time.time() - t0)}秒 入{use[0]} 出{use[1]}'
        errs = (check(rest, res) or errs)[:30]
        prompt = base[:base.index('\n\n# 材料\n')] + '\n\n# 材料\n' + show(rest) + '\n\n# 前の返事の誤り（下の単位だけを、もう一度全部出す）\n' + '\n'.join(errs)
    FAIL.mkdir(exist_ok=True); (FAIL / f'{name}.txt').write_text('\n'.join(errs), encoding='utf-8')
    return name, 'NG ' + ' / '.join(errs)[:200]


def main():
    a = argparse.ArgumentParser()
    a.add_argument('mode'); a.add_argument('names', nargs='*'); a.add_argument('--jobs', type=int, default=5)
    a.add_argument('--model', default='opus'); a.add_argument('--out', default=str(FI)); a.add_argument('--max', type=int, default=999)
    a = a.parse_args()
    if a.mode == 'prep':
        return prep()
    out = pathlib.Path(a.out)
    if a.mode == 'run':
        todo = [f.stem for f in sorted(UN.glob('*.json')) if (not a.names or any(f.stem.startswith(n) for n in a.names)) and not (out / f.name).exists()][:a.max]
        print(len(todo), '本', flush=True)
        def safe(n):
            try:
                return one(n, a.model, out)
            except Exception as e:
                return n, f'NG 例外 {e!r}'
        with ThreadPoolExecutor(a.jobs) as ex:
            for r in ex.map(safe, todo):
                print(*r, flush=True)
        return print('ALL DONE', flush=True)
    from collections import Counter
    c, size = Counter(), Counter()
    for f in sorted(out.glob('*.json')):
        for x in json.loads(f.read_text(encoding='utf-8')):
            c['覚え'] += len(x.get('m', []))
            for g in x['g']:
                c['組'] += 1; size[len(g.get('k', []))] += 1
                for s in 'je':
                    c['非公式訳 ' + s] += sum(isinstance(y, dict) for y in g.get(s, [])); c['注 ' + s] += len(g.get(s + 'd', [])); c['その版だけ ' + s] += len(g.get(s + 'o', []))
    print(dict(c), '韓国語の文/組', sorted(size.items()))


if __name__ == '__main__':
    main()
