"""本文の「漢字（カタカナ）」の組を集める。 python -I -X utf8 harvest.py <サイト> <出力.tsv>"""
import collections, json, pathlib, re, sys
root = pathlib.Path(sys.argv[1]); out = pathlib.Path(sys.argv[2])
pat = re.compile(r'([一-龥々]{2,5})[（(]([ァ-ヶー・]{2,14})[)）]')
pairs = collections.defaultdict(collections.Counter); where = collections.defaultdict(set)
for f in sorted((root/'data'/'fulltext').glob('ft-*.txt')):
    lines = f.read_text(encoding='utf-8').split('\n')
    meta = json.loads(lines[0])['docs']
    for (url, title, _), t in zip(meta, lines[1:]):
        for m in pat.finditer(t):
            pairs[m.group(1)][m.group(2).replace('・','')] += 1
            where[m.group(1)].add(url.split('/')[0])
rows = []
for k, c in pairs.items():
    rows.append((sum(c.values()), k, ' / '.join(f'{r}:{n}' for r, n in c.most_common()), ','.join(sorted(where[k]))[:80]))
rows.sort(key=lambda r: -r[0])
out.write_text('\n'.join('\t'.join(map(str, r)) for r in rows), encoding='utf-8')
print(len(rows))
