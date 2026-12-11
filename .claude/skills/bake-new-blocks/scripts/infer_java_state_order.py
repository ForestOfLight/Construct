"""Infer a new Java version's block-state list in state-ID order.

Geyser's blocks.nbt is an array indexed by Java state ID, but Mojang publishes no ID-ordered
state list and minecraft-data stops at old versions. Given the previous Java version's ordered
list and two Geyser arrays that target the SAME Bedrock version (old Java -> BE X, new Java -> BE X),
the old blocks' entries line up between the arrays; each region where they differ is re-solved at
block granularity: the old blocks there, in order, plus some of the new/changed blocks, with every
placement checked against the Bedrock palette and against the naming patterns of the old mapping.

usage: python infer_java_state_order.py OLD_SUMMARY NEW_SUMMARY OLD_GEYSER NEW_GEYSER PALETTE OLD_STATES OUT [-v]
  *_SUMMARY   mcmeta <ver>-summary blocks/data.min.json  ({block: [{prop: [values]}, defaults]})
  *_GEYSER    geyser_nbt_to_json.js output of blocks.nbt for each Java version (same Bedrock target)
  PALETTE     palette_to_json.js output for that Bedrock version's block_palette.nbt
  OLD_STATES  previous Java version's ordered state list, one per line
  OUT         where to write the new ordered list
"""
import bisect, collections, difflib, itertools, json, sys

args = [a for a in sys.argv[1:] if not a.startswith('-')]
if len(args) != 7:
    sys.exit(__doc__)
OLD_SUM, NEW_SUM, OLD_G, NEW_G, PAL, OLD_STATES, OUT = args
VERBOSE = '-v' in sys.argv

s2 = json.load(open(OLD_SUM)); s3 = json.load(open(NEW_SUM))
g2 = [json.dumps(x, sort_keys=True) for x in json.load(open(OLD_G))]
g3 = [json.dumps(x, sort_keys=True) for x in json.load(open(NEW_G))]
pal = set(json.load(open(PAL)))
old_states = open(OLD_STATES).read().split()
if len(old_states) != len(g2):
    sys.exit(f'old state list has {len(old_states)} states but old Geyser array has {len(g2)}: wrong pair')


def states(summary, b):
    # Java's StateDefinition sorts properties by name and the first varies slowest
    props = summary[b][0]; names = sorted(props)
    if not names: return [f"minecraft:{b}[]"]
    return [f"minecraft:{b}[" + ",".join(f"{n}={v}" for n, v in zip(names, c)) + "]"
            for c in itertools.product(*[props[n] for n in names])]


expected = sum(len(states(s3, b)) for b in s3)
if expected != len(g3):
    sys.exit(f'new summary expands to {expected} states but new Geyser array has {len(g3)}: wrong pair')

blk = lambda s: s.split('[')[0][10:]
starts = {}
for idx, s in enumerate(old_states):
    if idx == 0 or blk(old_states[idx - 1]) != blk(s): starts[idx] = blk(s)
start_list = sorted(starts)

# Blocks whose property schema changed (e.g. jukebox gaining playlist_mode in 26.4) keep their
# place in the old order but not their old mapping slice: they are checked like new blocks.
changed = {b for b in set(s2) & set(s3) if s2[b][0] != s3[b][0]}
removed = set(s2) - set(s3)
new = set(s3) - set(s2)
newst = {b: states(s3, b) for b in new | changed}
print('new', len(set(s3) - set(s2)), 'changed', sorted(changed), 'removed', sorted(removed))
if removed:
    sys.exit('blocks removed from Java: extend the solver to let old blocks vanish before trusting this')


def bed(entry, jn):
    bid, st = json.loads(entry); bid = bid or jn
    if ':' not in bid: bid = 'minecraft:' + bid
    return bid + '[' + ','.join(f"{k}={ {'true': 1, 'false': 0}.get(v, v) if isinstance(v, str) else v}"
                                for k, v in sorted(st.items())) + ']'


# Learn from the previous version's mappings how Java names relate to explicit Bedrock ids:
#  kinds: (Java last word, Bedrock last word) pairs, e.g. potted_oak_sapling -> flower_pot gives (sapling, pot)
#  droppable: Java words that many blocks lose on the Bedrock side (wall in *_wall_hanging_sign, ...)
kinds = set(); drops = collections.defaultdict(set); targets = collections.defaultdict(set)
for idx, e in enumerate(g2):
    bid = json.loads(e)[0]
    if not bid: continue
    jn = blk(old_states[idx]); jw = jn.split('_'); bw = bid.replace('minecraft:', '').split('_')
    kinds.add((jw[-1], bw[-1]))
    for w in set(jw) - set(bw): drops[w].add(jn)
    targets[bid.replace('minecraft:', '')].add(jn)
droppable = {w for w, bs in drops.items() if len(bs) >= 5}
catch_all = {b for b, js in targets.items() if len(js) >= 5}  # e.g. flower_pot: every potted plant


def related(jn, entry):
    """An explicit Bedrock id must match the Java name: same kind of block (or a kind pairing the
    previous version uses), sharing its other words except ones Bedrock commonly drops - or be a
    catch-all id many Java blocks already map to (flower_pot)."""
    bid = json.loads(entry)[0]
    if bid is None: return True
    bid = bid.replace('minecraft:', ''); jw = jn.split('_'); bw = bid.split('_')
    kind_ok = jw[-1] in bw or (jw[-1], bw[-1]) in kinds
    if not kind_ok: return False
    if bid in catch_all: return True
    rest = set(jw[:-1])
    return bool(rest & set(bw)) and not (rest - set(bw) - droppable)


def ok(b, p, n):
    return p + n <= len(g3) and all(bed(g3[p + j], b) in pal and related(b, g3[p + j]) for j in range(n))


failed = set(); okc = {}


def okm(b, p, n):
    if (b, p) not in okc: okc[(b, p)] = ok(b, p, n)
    return okc[(b, p)]


def fits_old(ob, p):
    """How many entries old block `ob` takes at p, or 0 if it doesn't fit there."""
    b, i0, n = ob
    if b in changed:
        m = len(newst[b]); return m if okm(b, p, m) else 0
    return n if g3[p:p + n] == g2[i0:i0 + n] else 0  # an old block keeps exactly the mapping it had


STEPS = 0; END = 0; DEFERRED = frozenset(); RESYNC = 1


def closeness(prev, b):
    """Java registers a family together (snow_bricks, snow_brick_slab, ...), so among new blocks
    that fit, try the one sharing the most words with the block before it first. Only an ordering
    hint: blocks that map to Bedrock by name with the same states are indistinguishable to the
    palette check, and without this the first alphabetical fit wins."""
    pw = words(prev); bw = words(b)
    return len(pw & bw) / len(pw | bw)


def words(name):
    return set(name.replace('bricks', 'brick').split('_'))


def leads_into(b, avail):
    """A family's base block comes before its variants (packed_ice_bricks, then
    packed_ice_brick_slab, ..., and chiseled_packed_ice after), so between equally close fits,
    prefer one whose name a still-unplaced block extends."""
    return any(words(b) < words(o) for o in avail if o != b)


def solve(oldblocks, p, q, avail, deferred=frozenset(), budget=0, prev=''):
    """Fill g3 from p. Choices: the next old block in order; a new block; an old block Mojang
    moved (deferred earlier, placed here); or, when the next old block doesn't fit, defer it as moved.
    Old blocks must keep exactly their old mapping. Done once the window's old blocks are placed or
    deferred and g3 lines up with g2 again at q."""
    global STEPS, END, DEFERRED; STEPS += 1
    if STEPS > 300000: raise RuntimeError('search too large')
    key = (tuple(x[0] for x in oldblocks), p, avail, deferred, budget, prev)
    if key in failed: return None
    if not oldblocks and g3[p:p + RESYNC] == g2[q:q + RESYNC]:
        END = p; DEFERRED = deferred; return []
    tries = []
    if oldblocks and fits_old(oldblocks[0], p): tries.append((oldblocks[0][0], fits_old(oldblocks[0], p), oldblocks[1:], avail, deferred))
    for ob in sorted(deferred):
        if fits_old(ob, p): tries.append((ob[0], fits_old(ob, p), oldblocks, avail, deferred - {ob}))
    for nb in sorted(avail, key=lambda b: (-closeness(prev, b), not leads_into(b, avail), b)):
        n = len(newst[nb])
        if okm(nb, p, n): tries.append((nb, n, oldblocks, avail - {nb}, deferred))
    for name, n, ro, rn, rd in tries:
        r = solve(ro, p + n, q, rn, rd, budget, name)
        if r is not None: return [name] + r
    if budget and oldblocks and not fits_old(oldblocks[0], p):
        r = solve(oldblocks[1:], p, q, avail, deferred | {oldblocks[0]}, budget - 1, prev)
        if r is not None: return r
    failed.add(key); return None


sys.setrecursionlimit(20000)
ops = [o for o in difflib.SequenceMatcher(None, g2, g3, autojunk=False).get_opcodes() if o[0] != 'equal']
# widen each op to old block boundaries, merge overlapping
wins = []
for t, i1, i2, j1, j2 in ops:
    a = start_list[bisect.bisect_right(start_list, i1) - 1] if t != 'insert' or i1 not in starts else i1
    if t == 'insert' and i1 not in starts: a = start_list[bisect.bisect_right(start_list, i1) - 1]
    e_idx = bisect.bisect_left(start_list, i2) if i2 in starts or t == 'insert' else bisect.bisect_right(start_list, i2)
    e = start_list[e_idx] if e_idx < len(start_list) else len(old_states)
    if t == 'insert' and i1 in starts: e = i1
    wins.append([a, e, j1 - (i1 - a), j2 + (e - i2)])
# a changed block's slice can't line up, and difflib may pin its edit just outside the block
for x in start_list:
    if starts[x] in changed:
        e = next((y for y in start_list if y > x), len(old_states))
        wins.append([x, e, 0, 0])  # the new-side range is unused
wins.sort(); merged = []
for w in wins:
    if merged and w[0] <= merged[-1][1] + 128:  # nearby edits: re-solve together
        m = merged[-1]; m[1] = max(m[1], w[1]); m[3] = max(m[3], w[3])
    else: merged.append(w)

out = []; prev = 0; used = set(); offset = 0; AMBIG = []
for a, e, ja, je in merged:
    out += old_states[prev:a]
    oldb = [(starts[x], x, (start_list[start_list.index(x) + 1] if start_list.index(x) + 1 < len(start_list) else len(old_states)) - x)
            for x in start_list if a <= x < e]
    nxt = [w[0] for w in merged if w[0] > e]
    RESYNC = ((nxt[0] if nxt else len(old_states)) - e) or 1  # the whole run up to the next edit must line up
    okc.clear()
    if VERBOSE: print('window', a, e, 'deferred', sorted(x[0] for x in DEFERRED), flush=True)
    r = None
    for budget in range(4):  # fewest moved blocks first
        failed.clear(); STEPS = 0
        r = solve(oldb, a + offset, e, frozenset(new - used), DEFERRED, budget, blk(old_states[a - 1]) if a else '')
        if r is not None: break
    if r is None: sys.exit(f'no solution for window old[{a}:{e}] at new {a + offset} old blocks {[x[0] for x in oldb]}')
    if VERBOSE: print('  ->', r, flush=True)
    for b in r:
        if b in new:
            alts = sorted(o for o in new - {b} if len(newst[o]) == len(newst[b]) and ok(o, len(out), len(newst[o])))
            if alts: AMBIG.append((b, len(out), alts))
        out += states(s3, b)
        if b in new: used.add(b)
    offset = END - e; prev = e
out += old_states[prev:]
if DEFERRED: sys.exit(f'moved blocks never placed: {sorted(x[0] for x in DEFERRED)}')

for b, at, alts in AMBIG:
    print(f'ambiguous: {b} at {at} - the Geyser entries there would equally fit {alts}')
print('windows', len(merged), 'new placed', len(used), '/', len(new), 'missing', sorted(new - used))
print('states', len(out), 'geyser', len(g3))
want = set(itertools.chain.from_iterable(states(s3, b) for b in s3))
problems = []
if new - used: problems.append(f'unplaced new blocks {sorted(new - used)}')
if len(out) != len(g3): problems.append('length differs from the new Geyser array')
if len(set(out)) != len(out): problems.append('duplicate states')
if set(out) != want: problems.append(f'{len(set(out) ^ want)} states differ from the new summary, e.g. {sorted(set(out) ^ want)[:5]}')
open(OUT, 'w').write('\n'.join(out) + '\n')
if problems: sys.exit('WROTE BUT INVALID: ' + '; '.join(problems))
print('ok ->', OUT)
