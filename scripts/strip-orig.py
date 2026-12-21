import re
import sys

src = open(sys.argv[1], encoding='utf-8', errors='replace').read()
out_path = sys.argv[2]

# split into per-file sections on 'diff --git'
parts = re.split(r'(?m)^(?=diff --git )', src)
kept = []
dropped = []
for part in parts:
    m = re.match(r'diff --git a/(\S+) b/(\S+)', part)
    if m and m.group(2).endswith('.orig'):
        dropped.append(m.group(2))
        continue
    kept.append(part)

open(out_path, 'w', encoding='utf-8').write(''.join(kept))
print('kept', len(kept) - 1, 'file sections; dropped', dropped)
