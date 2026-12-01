"""韓国の人名・地名の候補と読み。 .venv/Scripts/python -I -X utf8 cands.py <サイト>"""
import collections, json, pathlib, re, sys, difflib
import hanja
root = pathlib.Path(sys.argv[1])
sys.path.insert(0, str(root/'_tools'/'seika'))
from hangul_kana import to_kana
SMALL = {'ㇰ':'ク','ㇱ':'シ','ㇲ':'ス','ㇳ':'ト','ㇴ':'ヌ','ㇵ':'ハ','ㇶ':'ヒ','ㇷ':'フ','ㇸ':'ヘ','ㇹ':'ホ','ㇺ':'ム','ㇻ':'ラ','ㇼ':'リ','ㇽ':'ル','ㇾ':'レ','ㇿ':'ロ'}
def plain(k): return ''.join(SMALL.get(c, c) for c in k.replace('ㇷ゚','プ'))
def ko(w, name=False):
    h = hanja.translate(w, 'substitution')
    if name and w[0] == '金': h = '김' + h[1:]
    if name and w[0] == '李': h = '이' + h[1:]
    if name and w[0] == '柳': h = '유' + h[1:]
    if name and w[0] == '劉': h = '유' + h[1:]
    if name and w[0] == '林': h = '임' + h[1:]
    if name and w[0] == '盧': h = '노' + h[1:]
    if name and w[0] == '羅': h = '나' + h[1:]
    if name and w[0] == '梁': h = '양' + h[1:]
    if name and w[0] == '呂': h = '여' + h[1:]
    if name: return plain(to_kana(h[0])) + '・' + plain(to_kana(h[1:]))
    return plain(to_kana(h))
NORM = str.maketrans('ヂヅガギグゲゴザジズゼゾダデドバビブベボパピプペポ', 'ジズカキクケコサシスセソタテトハヒフヘホハヒフヘホ')
def sim(a, b): return difflib.SequenceMatcher(None, a.replace('・','').translate(NORM), b.replace('・','').translate(NORM)).ratio()
SUR = set('金李朴崔鄭姜趙尹張林韓呉申徐権黄安宋柳洪全高文孫梁裵白曺許劉南沈盧河丁成車具禹朱任羅辛閔陳池厳嚴元蔡千方孔玄咸卞廉楊邊卓呂秦魚殷琴吉延玉都牟奇睦郭桂表蘇石馬太韋')
texts = []
for f in sorted((root/'data'/'fulltext').glob('ft-*.txt')):
    lines = f.read_text(encoding='utf-8').split('\n')
    meta = json.loads(lines[0])['docs']
    for (url, title, _), t in zip(meta, lines[1:]):
        if url.split('/')[0] in ('Bible_out', 'sekai_kyouten2', 'sekai_kyouten', 'jisho'): continue
        texts.append((url, t))
# 1. 本が括弧で添えた読み
given = collections.defaultdict(collections.Counter)
for url, t in texts:
    for m in re.finditer(r'([一-龥々]{2,5})[（(]([ァ-ヶー・]{2,14})[)）]', t):
        given[m.group(1)][m.group(2).replace('・', '')] += 1
# 2. 人名: 苗字＋2字 の後ろに敬称など
HON = '氏|先生|牧師|女史|長老|執事|勧士|博士|教授|総長|会長|議長|大統領|将軍|夫人|さん|様|君|兄|おばあさん|おじいさん|社長|委員長|首相|総理|副首相|主席|院長|学長|館長|局長|部長|協会長|教会長|（|\(|、|と|は|が|を|の'
pc = collections.Counter(); ex = {}
for url, t in texts:
    for m in re.finditer(r'(?<![一-龥々])([一-龥]{3})(?=' + HON + ')', t):
        w = m.group(1)
        if w[0] in SUR:
            pc[w] += 1; ex.setdefault(w, (url, t[max(0, m.start()-15):m.end()+15]))
# 3. 地名: 朝鮮の行政区画の語尾
lc = collections.Counter()
for url, t in texts:
    if not re.search('韓国|朝鮮|北韓|南韓|ソウル|平壌', t): continue
    for m in re.finditer(r'(?<![一-龥々])([一-龥]{1,3}(?:道|郡|面|邑|里|洞|山|江|島|峰|津|浦))(?![一-龥])', t):
        lc[m.group(1)] += 1; ex.setdefault(m.group(1), (url, t[max(0, m.start()-15):m.end()+15]))
rows = []
for w, c in given.items():
    r, n = c.most_common(1)[0]
    auto = ko(w, name=(len(w) == 3 and w[0] in SUR))
    s = sim(r, auto)
    if s >= 0.6:
        rows.append(dict(w=w, kind='本の読み', read=r, auto=auto, n=n, sim=round(s, 2)))
have = {r['w'] for r in rows}
for w, n in pc.most_common():
    if n >= 2 and w not in have:
        rows.append(dict(w=w, kind='人名?', read='', auto=ko(w, True), n=n, ex=ex[w][1], url=ex[w][0]))
for w, n in lc.most_common():
    if n >= 3 and w not in have:
        rows.append(dict(w=w, kind='地名?', read='', auto=ko(w), n=n, ex=ex[w][1], url=ex[w][0]))
json.dump(rows, open('cands.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print(collections.Counter(r['kind'] for r in rows))
