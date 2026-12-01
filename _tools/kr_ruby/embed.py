"""kr-ruby.json（build_dict.py の出力）を theme/reader.js の KR に埋め込む。
  python -I -X utf8 _tools/kr_ruby/embed.py <kr-ruby.json>
"""
import json, re, sys, pathlib
d = json.load(open(sys.argv[1], encoding='utf-8'))
p = pathlib.Path(__file__).resolve().parents[2] / 'theme' / 'reader.js'
s = p.read_bytes().decode('utf-8')
new = '/*KR-RUBY*/' + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + '/*KR-RUBY-END*/'
s, n = re.subn(r'/\*KR-RUBY\*/.*?/\*KR-RUBY-END\*/', lambda m: new, s, flags=re.S)
assert n == 1
p.write_bytes(s.encode('utf-8'))
print(len(d), 'words')
