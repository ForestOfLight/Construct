"""One-shot: run Construct's bake with a local Geyser-derived blocksB2J (JE 26.3 / BE 1.26.50)
and mcmeta pinned to 26.3-assets, instead of fetching PrismarineJS + mcmeta's latest branch."""
import json, sys, zipfile
from pathlib import Path
root = Path(sys.argv[1]); b2j_path = sys.argv[2]; mcmeta_zip = sys.argv[3]
sys.path.insert(0, str(root / "tools" / "bake_block_models"))
import main, sources.mcmeta as mm
main.fetch_b2j = lambda version: json.load(open(b2j_path))
def local_mcmeta(cls):
    z = zipfile.ZipFile(mcmeta_zip); mm.ZIP_ROOT = z.namelist()[0].split("/")[0] + "/"
    src = cls.__new__(cls); src._zip = z; return src
mm.McmetaSource.download = classmethod(local_mcmeta)
main.write_outputs(root, main.build(root))
