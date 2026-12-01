import json, re, sys
sys.argv += []
R = json.load(open('cands.json', encoding='utf-8'))
import importlib.util
spec = importlib.util.spec_from_file_location('c', 'cands.py')
keep = [w for l in open('keep.txt', encoding='utf-8') if not l.startswith('#') for w in l.split()]
fix = dict(l.split() for l in open('fix.txt', encoding='utf-8') if l.strip())
given = {r['w']: r['read'] for r in R if r['kind'] == '本の読み'}
autos = {r['w']: r['auto'] for r in R}
import hanja
sys.path.insert(0, '../../mimune-no-uraniwa/_tools/seika')
exec(open('cands.py', encoding='utf-8').read().split('NORM =')[0].split('from hangul_kana import to_kana')[1], globals())
from hangul_kana import to_kana
SUR = set('金李朴崔鄭姜趙尹張林韓呉申徐権黄安宋柳洪全高文孫梁裵白曺許劉南沈盧河丁成車具禹朱任羅辛閔陳池厳嚴元蔡千方孔玄咸卞廉楊邊卓呂秦魚殷琴吉延玉都牟奇睦郭桂表蘇石馬太韋')
out = {}; src = {}
for w in dict.fromkeys(keep):
    if w in fix: r, s = fix[w], '直した'
    elif w in given: r, s = given[w], '本'
    else: r, s = ko(w, name=(len(w) == 3 and w[0] in SUR)), '自動'
    r = r.replace('・', '')
    if w[0] == '崔' and r.startswith('チュェ'): r = 'チェ' + r[3:]
    out[w] = r; src[w] = s
json.dump(out, open('kr-ruby.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
json.dump(src, open('kr-src.json', 'w', encoding='utf-8'), ensure_ascii=False)
import collections; print(len(out), collections.Counter(src.values()))
print(' '.join(f'{w}{out[w]}' for w in out if src[w] == '自動'))
