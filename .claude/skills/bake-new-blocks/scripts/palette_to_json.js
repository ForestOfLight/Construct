// Bedrock block_palette.nbt -> JSON list of "minecraft:x[k=v,...]" state strings (keys sorted, bools as 0/1).
// usage: node palette_to_json.js <block_palette.nbt> <out.json>
const nbt = require('prismarine-nbt'), fs = require('fs')
;(async () => {
  const [pal, out] = process.argv.slice(2)
  const { parsed } = await nbt.parse(fs.readFileSync(pal))
  const states = parsed.value.blocks.value.value.map(b => {
    const n = b.name.value.includes(':') ? b.name.value : 'minecraft:' + b.name.value
    const st = b.states.value
    return n + '[' + Object.keys(st).sort().map(k => k + '=' + st[k].value).join(',') + ']'
  })
  fs.writeFileSync(out, JSON.stringify(states))
  console.log(pal, states.length, 'states')
})()
