import re
import sys

src_path, out_path = sys.argv[1], sys.argv[2]
keep = set(sys.argv[3:])

src = open(src_path, encoding='utf-8', errors='replace').read()
parts = re.split(r'(?m)^(?=diff --git )', src)
kept, dropped = [], []
for part in parts:
    m = re.match(r'diff --git a/(\S+) b/(\S+)', part)
    if not m:
        continue
    if m.group(2) in keep:
        kept.append(part)
    else:
        dropped.append(m.group(2))
open(out_path, 'w', encoding='utf-8').write(''.join(kept))
print('kept:', [re.match(r'diff --git a/(\S+)', p).group(1) for p in kept])
print('dropped:', dropped)
