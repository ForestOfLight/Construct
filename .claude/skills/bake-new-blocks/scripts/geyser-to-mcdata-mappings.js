// Build minecraft-data bedrock blocksJ2B.json / blocksB2J.json from GeyserMC/mappings blocks.nbt.
// Replicates extremeheat/minecraft-data-extractor bedrock/src/blockMap.js (+ extraMappings.js) for the
// post-1.21 NBT mappings format. bedrock_mappings[i] is Java block state id i.
// usage: node conv.js <blocks.nbt> <java state list: previous blocksJ2B.json | .txt one per line> <outDir>
const nbt = require('prismarine-nbt'), fs = require('fs'), path = require('path')

// Geyser stores boolean states as NBT bytes; the old JSON mappings (and minecraft-data) spell them true/false
const stateVal = t => t.type === 'byte' ? (t.value ? 'true' : 'false') : t.value
const stateStr = st => st ? Object.keys(st).sort().map(k => k + '=' + stateVal(st[k])).join(',') : ''

function patches () {
  const p = {
    'minecraft:flowing_water[liquid_depth=0]': 'minecraft:water[level=0]',
    'minecraft:flowing_lava[liquid_depth=0]': 'minecraft:lava[level=0]',
    'minecraft:air[]': 'minecraft:air[]'
  }
  for (let i = 1; i <= 15; i++) p[`minecraft:water[liquid_depth=${i}]`] = `minecraft:water[level=${i}]`
  for (let i = 1; i <= 15; i++) p[`minecraft:lava[liquid_depth=${i}]`] = `minecraft:lava[level=${i}]`
  return p
}

;(async () => {
  const [file, keysSrc, out] = process.argv.slice(2)
  const { parsed } = await nbt.parse(fs.readFileSync(file))
  const mappings = parsed.value.bedrock_mappings.value.value // raw tags: keep byte vs int
  const javaKeys = keysSrc.endsWith('.json')
    ? Object.keys(JSON.parse(fs.readFileSync(keysSrc)))
    : fs.readFileSync(keysSrc, 'utf8').trim().split('\n')
  if (javaKeys.length !== mappings.length) throw Error(`java states ${javaKeys.length} != geyser mappings ${mappings.length}`)

  const j2b = {}
  mappings.forEach((e, i) => {
    const jk = javaKeys[i]
    const jname = jk.slice(0, jk.indexOf('['))
    let bid = e.bedrock_identifier?.value ?? jname
    if (!bid.includes(':')) bid = 'minecraft:' + bid
    j2b[jk] ??= bid + '[' + stateStr(e.state?.value) + ']'
  })
  const b2j = {}
  for (const k in j2b) b2j[j2b[k].replace(/true/g, '1').replace(/false/g, '0')] = k
  Object.assign(b2j, patches())

  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'blocksJ2B.json'), JSON.stringify(j2b, null, 2))
  fs.writeFileSync(path.join(out, 'blocksB2J.json'), JSON.stringify(b2j, null, 2))
  console.log('j2b', Object.keys(j2b).length, 'b2j', Object.keys(b2j).length)
})()
