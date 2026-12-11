"""Which Bedrock ids the bake can't draw from Java models (stand-in or missing-block cube),
and which of those are new relative to an older mapping.

usage: python check_unresolved.py CONSTRUCT_ROOT NEW_B2J OLD_B2J MCMETA_ASSETS_ZIP
Expected leftovers: the one wall state with no post and no sides (empty in Java too, every wall
has it), Education/Bedrock-only blocks, and block entities without hardcoded shapes.
"""
import json, sys, zipfile
from pathlib import Path
root, new_p, old_p, zip_p = sys.argv[1:5]
sys.path.insert(0, str(Path(root) / 'tools' / 'bake_block_models'))
import sources.mcmeta as mm
from sources.fixups import corrected_java_state, rekey_hanging_signs
from java.blockstates import resolve_java_state
from java.block_entities import resolve_block_entity
from blocks.stand_ins import stand_in_cube
z = zipfile.ZipFile(zip_p); mm.ZIP_ROOT = z.namelist()[0].split('/')[0] + '/'
src = mm.McmetaSource.__new__(mm.McmetaSource); src._zip = z


def unresolved(b2j):
    out = {}
    for b, j in rekey_hanging_signs(b2j).items():
        jid, p = corrected_java_state(b, j)
        if resolve_java_state(src, jid, p) or resolve_block_entity(jid, p): continue
        out.setdefault(b.split('[')[0], []).append(('stand-in' if stand_in_cube(src, jid, p) else 'MISSING', b))
    return out


new = unresolved(json.load(open(new_p))); old = unresolved(json.load(open(old_p)))
print('unresolved ids now', len(new), 'before', len(old))
for k in sorted(set(new) - set(old)):
    print(' NEW', k, len(new[k]), 'states, e.g.', new[k][0])
