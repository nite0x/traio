#!/usr/bin/env python3
"""Compute conservative CI scopes from the complete Git diff (no path count limit)."""
import os
import subprocess
import sys

scopes = dict.fromkeys(('core', 'web', 'mobile', 'desktop', 'docker'), False)
if len(sys.argv) != 3 or not sys.argv[1].strip('0'):
    scopes = dict.fromkeys(scopes, True)
else:
    paths = subprocess.check_output(
        ['git', 'diff', '--name-only', '-z', sys.argv[1], sys.argv[2]], text=True
    ).split('\0')
    for path in filter(None, paths):
        if path.startswith('core/'):
            # Core API changes can affect every client.
            scopes = dict.fromkeys(scopes, True)
        elif path.startswith('apps/web/'):
            scopes['web'] = scopes['desktop'] = scopes['docker'] = True
        elif path.startswith('apps/mobile/'):
            scopes['mobile'] = True
        elif path.startswith('deploy/') or path == '.dockerignore':
            scopes['docker'] = True
        elif not path.startswith(('docs/', 'design/', 'artifacts/')) and path != 'README.md':
            scopes = dict.fromkeys(scopes, True)
lines = [f'{key}={str(value).lower()}' for key, value in scopes.items()]
print('\n'.join(lines))
if os.environ.get('GITHUB_OUTPUT'):
    with open(os.environ['GITHUB_OUTPUT'], 'a') as output:
        output.write('\n'.join(lines) + '\n')
