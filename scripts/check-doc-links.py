#!/usr/bin/env python3
"""Check local links in the maintained monorepo entry documents."""
from pathlib import Path
import re

root = Path(__file__).resolve().parent.parent
entries = ['README.md', 'core/README.md', 'apps/web/README.md',
           'apps/mobile/README.md', 'docs/README.md', 'docs/monorepo.md']
errors = []
for name in entries:
    path = root / name
    for target in re.findall(r'\]\(([^\s)]+)\)', path.read_text()):
        if re.match(r'[a-zA-Z][\w+.-]*:|#', target):
            continue
        if not (path.parent / target.split('#', 1)[0]).exists():
            errors.append(f'{name}: {target}')
if errors:
    raise SystemExit('\n'.join(errors))
print(f'Local links passed in {len(entries)} entry documents')
