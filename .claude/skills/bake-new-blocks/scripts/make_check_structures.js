// Build .mcstructure grids of every Bedrock state a new mapping adds or changes, plus a legend,
// for checking a bake in-game: load one as a Construct instance and compare the hologram to the
// real blocks (/structure load the same id beside it).
//
// usage: node make_check_structures.js <block_palette.nbt> <new blocksB2J.json> <old blocksB2J.json> <mojang-blocks.json> <outDir> [prefix] [--row <regex>]...
//   --row adds the new mapping's states matching <regex> as an extra row of the changed structure,
//   for a property the automatic selection holds fixed, e.g. every redstone power level:
//   --row '^minecraft:redstone_wire\[redstone_east=none,redstone_north=side,redstone_signal=\d+,redstone_south=side,redstone_west=none\]$'
//   mojang-blocks.json (bedrock-samples metadata) lists the non-experimental blocks; ids missing
//   from it (experimental) go in their own structure, which only loads in a world with the toggle on.
//   Writes <outDir>/<prefix>/{new,changed,experimental}.mcstructure (ids <prefix>:new, ...) and legend.tsv.
const nbt = require('prismarine-nbt'), fs = require('fs'), path = require('path')

const COLS = 32, ROWS = 32 // slots per row and rows per part; an empty block between slots keeps neighbors apart
const FLOOR = 'minecraft:smooth_stone' // under everything, so wire/repeaters/carpets stay put
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true }) // signal=2 before signal=10
const idOf = s => s.slice(0, s.indexOf('['))
const props = s => Object.fromEntries(s.slice(s.indexOf('[') + 1, -1).split(',').filter(Boolean).map(p => p.split('=')))

;(async () => {
  const argv = process.argv.slice(2), rowPatterns = []
  for (let i = argv.indexOf('--row'); i !== -1; i = argv.indexOf('--row')) rowPatterns.push(new RegExp(argv.splice(i, 2)[1]))
  const [palFile, newFile, oldFile, mojangFile, outDir, prefix = 'bakecheck'] = argv
  const { parsed } = await nbt.parse(fs.readFileSync(palFile))
  const palette = new Map()
  for (const b of parsed.value.blocks.value.value) {
    const n = b.name.value.includes(':') ? b.name.value : 'minecraft:' + b.name.value
    const st = b.states.value
    palette.set(n + '[' + Object.keys(st).sort().map(k => k + '=' + st[k].value).join(',') + ']', b)
  }
  const nb = JSON.parse(fs.readFileSync(newFile)), ob = JSON.parse(fs.readFileSync(oldFile))
  const stable = new Set(JSON.parse(fs.readFileSync(mojangFile)).data_items.map(b => b.name))
  const oldIds = new Set(Object.keys(ob).map(idOf))
  const oldKeysOf = {}
  for (const k of Object.keys(ob)) oldKeysOf[idOf(k)] ??= new Set(Object.keys(props(k)))

  // per Bedrock id: the states worth looking at
  const byId = {}
  for (const k of Object.keys(nb)) (byId[idOf(k)] ??= []).push(k)
  const groups = { new: {}, changed: {}, experimental: {} }
  for (const [id, keys] of Object.entries(byId)) {
    if (!oldIds.has(id)) {
      groups[stable.has(id) ? 'new' : 'experimental'][id] = keys
      continue
    }
    const changed = keys.filter(k => !(k in ob) || ob[k] !== nb[k])
    if (!changed.length) continue
    // a block that gained states: hold the properties it already had at one value, vary the new ones
    const had = oldKeysOf[id]
    const first = props(changed[0])
    const varied = changed.filter(k => Object.entries(props(k)).every(([p, v]) => !had.has(p) || v === first[p]))
    groups.changed[id] = varied
  }
  rowPatterns.forEach((re, n) => {
    const keys = Object.keys(nb).filter(k => re.test(k))
    if (!keys.length) throw Error('--row matched nothing: ' + re)
    groups.changed[`${idOf(keys[0])} ~row${n + 1}`] = keys // sorts in right after the id's own row
  })

  const legend = ['structure\tx\tz\tbedrock\tjava']
  fs.mkdirSync(path.join(outDir, prefix), { recursive: true })
  // lay each group out a block id per row (wrapping at COLS), starting a new part before the
  // structure would pass ROWS rows, so no part exceeds 64 blocks on a side
  const parts = []
  for (const [group, ids] of Object.entries(groups)) {
    let cells = [], row = 0
    const flush = () => { if (cells.length) parts.push([group + (parts.filter(p => p[0].startsWith(group)).length ? '_' + (parts.filter(p => p[0].startsWith(group)).length + 1) : ''), cells]); cells = []; row = 0 }
    for (const id of Object.keys(ids).sort(natural)) {
      const rows = Math.ceil(ids[id].length / COLS)
      if (row && row + rows > ROWS) flush()
      ids[id].sort(natural).forEach((k, i) => cells.push([(i % COLS) * 2, (row + Math.floor(i / COLS)) * 2, k]))
      row += rows
    }
    flush()
  }
  for (const [name, cells] of parts) {
    const ids = [...new Set(cells.map(c => idOf(c[2])))]
    const sx = Math.max(...cells.map(c => c[0])) + 1, sz = Math.max(...cells.map(c => c[1])) + 1, sy = 2
    const paletteList = [], index = new Map()
    const slot = state => {
      if (!index.has(state)) {
        const b = palette.get(state)
        if (!b) throw Error('not in palette: ' + state)
        index.set(state, paletteList.length)
        paletteList.push({ name: b.name, states: b.states, version: b.version })
      }
      return index.get(state)
    }
    const floorKey = FLOOR + '[]'
    const layer0 = new Array(sx * sy * sz).fill(-1), layer1 = new Array(sx * sy * sz).fill(-1)
    const at = (x, y, z) => x * sy * sz + y * sz + z
    for (let x = 0; x < sx; x++) for (let z = 0; z < sz; z++) layer0[at(x, 0, z)] = slot(floorKey)
    for (const [x, z, k] of cells) {
      layer0[at(x, 1, z)] = slot(k)
      legend.push(`${prefix}:${name}\t${x}\t${z}\t${k}\t${nb[k]}`)
    }
    const structure = nbt.comp({
      format_version: nbt.int(1),
      size: nbt.list(nbt.int([sx, sy, sz])),
      structure: nbt.comp({
        // two layers over every position, x outermost and z innermost; the second is the waterlog layer
        block_indices: { type: 'list', value: { type: 'list', value: [nbt.int(layer0), nbt.int(layer1)] } },
        entities: nbt.list(nbt.comp([])),
        palette: nbt.comp({
          default: nbt.comp({
            block_palette: nbt.list(nbt.comp(paletteList)),
            block_position_data: nbt.comp({})
          })
        })
      }),
      structure_world_origin: nbt.list(nbt.int([0, 0, 0]))
    })
    const file = path.join(outDir, prefix, name + '.mcstructure')
    fs.writeFileSync(file, nbt.writeUncompressed(structure, 'little'))
    console.log(`${prefix}:${name}`, `${sx}x${sy}x${sz}`, cells.length, 'states,', ids.length, 'ids:', ids.join(' '))
  }
  fs.writeFileSync(path.join(outDir, prefix, 'legend.tsv'), legend.join('\n') + '\n')
})()
