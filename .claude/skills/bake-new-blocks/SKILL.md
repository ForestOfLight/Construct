---
name: bake-new-blocks
description: Use when a new Minecraft Bedrock version adds or changes blocks and Construct's textured block preview (tools/bake_block_models, blockModels.js, vanilla_block_atlas.png) needs rebaking, especially when PrismarineJS minecraft-data has no blocksB2J.json/blocksJ2B.json for that version, fetch_b2j 404s, or new blocks render as the missing-block cube.
---

# Baking new Bedrock blocks into Construct

## Core idea

`tools/bake_block_models` needs a Bedrock→Java state mapping (`blocksB2J.json`). PrismarineJS
stopped publishing them after 1.26.30, so `fetch_b2j` (which reads the manifest's
`min_engine_version`) 404s. **Build the mapping yourself from GeyserMC/mappings `blocks.nbt`**,
bake with it through `scripts/oneshot_bake.py`, then check the result in-game.

`blocks.nbt` is an array indexed by **Java state ID**, holding only the Bedrock side. To label it,
you need the Java state list in ID order. Nobody publishes that list: mcmeta's registries are
alphabetical, and PrismarineJS `pc` data lags. So you take the previous Java version's ordered list
and **infer** the new one with `infer_java_state_order.py`. It aligns two Geyser arrays that target
the **same Bedrock version** (old Java → BE X and new Java → BE X).

Scripts are in `scripts/` (run `npm i` there once for prismarine-nbt). The last ordered Java list
is `data/java_<ver>_ordered.txt`, and it is the "old" input next time. **Always copy the new
inferred list back into `data/`** and delete the old one. Older B2J files aren't kept: rebuild one
from its Geyser `blocks.nbt` and ordered list with `geyser-to-mcdata-mappings.js` (step 5) when you
need it for a diff.

## Workspace

Use `~/Documents/MinecraftProjects/bedrock-<BE version>-block-mappings/`, with `downloads/` (one
subfolder per source and commit), `work/` and `out/`. Run scripts from the skill folder by path,
never from inside `downloads/`. Last runs: `bedrock-1.26.50-block-mappings/` (JE 26.3) and
`bedrock-1.26.70-block-mappings/` (JE 26.4).

## Steps

1. **Find the versions.**
   - Bedrock: Mojang/bedrock-samples release tags.
   - Geyser: GeyserMC/mappings commits ("Update mappings for Minecraft BE x", "JE x") and its
     branches. A `feature/<java>` branch carries a Java version that isn't on master yet.
   - Java: misode/mcmeta tags `<ver>-summary` and `<ver>-assets`.
2. **Diff both sides** with `python diff_versions.py bedrock|java OLD NEW`, run on bedrock-samples
   `metadata/vanilladata_modules/mojang-blocks.json` and mcmeta `<ver>-summary/blocks/data.min.json`.
   New Bedrock blocks usually come from a **newer Java version** (26.70's calcite and snow/ice
   bricks are Java 26.4), so pick the Geyser commit whose Java side has them.
3. **Get the inputs.**
   - `blocks.nbt` from the two Geyser commits that share the target Bedrock version. Run
     `geyser_nbt_to_json.js` on each.
   - The Bedrock `block_palette.nbt` from CloudburstMC/Data (commits named after the version). Run
     `palette_to_json.js` on it. `mojang-blocks.json` only has global property values, so it isn't
     an exact palette.
   - The mcmeta summary `blocks/data.min.json` for both Java versions.
4. **Infer the order:**
   `python -I infer_java_state_order.py OLD_SUM NEW_SUM OLD_GEYSER NEW_GEYSER PALETTE data/java_<old>_ordered.txt OUT -v`.
   It exits non-zero unless every new block is placed, the length equals the new Geyser array and
   the states equal the new summary.
   - If the old list's length ≠ the old Geyser array, you paired the wrong commits.
   - If the Java versions are the same on both sides, skip inference and reuse the list.
5. **Convert and validate:**
   - `node geyser-to-mcdata-mappings.js NEW_blocks.nbt OUT_LIST outDir`
   - `node validate-against-palette.js block_palette.nbt outDir` must report 0 missing. About 180
     Bedrock-only ids stay unmapped (education `element_*`, `hard_*glass`, frames): that's normal.
   - Diff the new B2J against the last one: new ids, re-keyed ids, and Java states that changed.
6. **Bake.** Use the bake tool's `README.md` (in `tools/bake_block_models`) for running the tests,
   then:
   `python oneshot_bake.py <Construct root> out/blocksB2J.json mcmeta-<java>-assets.zip`
   (download the zip from `github.com/misode/mcmeta/archive/refs/tags/<java>-assets.zip`).
   It writes `blockModels.js`, the atlas and `blockAtlas.js`. Then run `npm test`.
7. **Check models:** `python check_unresolved.py <root> NEW_B2J OLD_B2J ZIP`. Every NEW line needs
   an explanation. The wall state with no post and no sides is empty in Java and every wall has
   it: that one is fine.
8. **Check in-game:**
   - Run `node make_check_structures.js PALETTE NEW_B2J OLD_B2J mojang-blocks.json out/structures`.
     It writes `bakecheck:new*` (every state of each new id) and `bakecheck:changed` (only the new
     properties of changed ids, old ones held fixed), each ≤64 blocks, plus `legend.tsv`
     (x, z → Bedrock and Java state).
   - To see a property the automatic selection holds fixed, add `--row '<regex over Bedrock state
     keys>'` (repeatable). It adds an extra row to `changed`. Always add the redstone power ramp:
     `--row '^minecraft:redstone_wire\[redstone_east=none,redstone_north=side,redstone_signal=\d+,redstone_south=side,redstone_west=none\]$'`.
   - Run `regolith run`, then copy `out/structures/bakecheck/` into the dev
     `Construct[BP]/structures/`. mcpelauncher's dev packs are under
     `~/.var/app/io.mrarm.mcpelauncher/data/mcpelauncher/games/com.mojang/development_behavior_packs/`,
     and the game must already be on the new version.
   - Make a Construct instance of each structure, `/structure load` the same id beside it, and
     compare the hologram with the real blocks.
   - Delete the copies afterwards. Never commit them to `packs/BP/structures`.

## When inference gets stuck

| Symptom | Cause / fix |
|---|---|
| `no solution for window` after a family of blocks was placed in the wrong spot | Same-shape blocks that map **by name** (null Geyser id) pass every check, so the solver can use them up early. Name closeness and family order already break ties. Look at the window's run structure (group `g3` by `(id, sorted state keys)`) and adjust the tie-break. |
| A block's states changed (jukebox +`playlist_mode` in 26.4) | Handled. Changed blocks keep their place in the old order but are fit like new ones, and get a window of their own. |
| A block was removed from Java | The script exits. Let old blocks vanish from `solve` before trusting the result. |
| `ambiguous:` lines | Swapping these only changes the labels, not the B2J: same states, Bedrock id = Java name. Labels matter only for the next run. Check them against Java's family order: X, X_slab, X_stairs, X_wall, polished_X..., chiseled_X last. |
| States in the B2J diff vanished for blocks you didn't expect (fire, redstone_wire) | Bedrock added connection states in a version you never baked. That's real and good. |

## Watch out for

- `fixups.py` corrections (stairs `minecraft:corner`, flower pots, hanging signs) are keyed to
  quirks of the data. Re-check them when a block family's Bedrock states change.
- `oneshot_bake.py` monkeypatches `main.fetch_b2j` and `McmetaSource.download`. If those names
  change in `tools/bake_block_models`, update it.
- The bake writes in place: review `git diff --stat`. Expect `blockModels.js` and the atlas to
  change, and `blockAtlas.js` only if the white swatch moved.
