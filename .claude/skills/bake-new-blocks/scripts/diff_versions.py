"""What changed between two versions, on both sides of the mapping.

usage: python diff_versions.py bedrock OLD_mojang-blocks.json NEW_mojang-blocks.json
       python diff_versions.py java    OLD_summary_blocks.json NEW_summary_blocks.json
bedrock: bedrock-samples metadata/vanilladata_modules/mojang-blocks.json at two release tags
java:    misode/mcmeta <ver>-summary blocks/data.min.json for two Java versions
"""
import json, sys

kind, a, b = sys.argv[1:4]
if kind == 'bedrock':
    load = lambda p: {x['name']: sorted(q['name'] for q in x.get('properties', [])) for x in json.load(open(p))['data_items']}
else:
    load = lambda p: {k: v[0] for k, v in json.load(open(p)).items()}
old, new = load(a), load(b)
print('added', len(set(new) - set(old)))
for n in sorted(set(new) - set(old)): print('  +', n, new[n])
print('removed', sorted(set(old) - set(new)))
print('changed properties:')
for n in sorted(set(old) & set(new)):
    if old[n] != new[n]: print('  ~', n, old[n], '->', new[n])
