// check every bedrock state referenced by B2J/J2B exists in a bedrock block_palette.nbt
const nbt=require('prismarine-nbt'),fs=require('fs')
;(async()=>{const [pal,dir]=process.argv.slice(2)
const {parsed}=await nbt.parse(fs.readFileSync(pal));const blocks=parsed.value.blocks.value.value
const set=new Set(blocks.map(b=>{const n=b.name.value.includes(':')?b.name.value:'minecraft:'+b.name.value
  const st=b.states.value; return n+'['+Object.keys(st).sort().map(k=>k+'='+st[k].value).join(',')+']'}))
const b2j=JSON.parse(fs.readFileSync(dir+'/blocksB2J.json'))
const miss=Object.keys(b2j).filter(k=>!set.has(k))
const usedBedrock=new Set(Object.keys(b2j))
console.log(pal,'palette states',blocks.length,'b2j',usedBedrock.size,'missing from palette',miss.length, miss.slice(0,10))
const names=new Set([...set].map(s=>s.replace(/\[.*/,''))); const mapped=new Set([...usedBedrock].map(s=>s.replace(/\[.*/,'')))
console.log('bedrock block names with no java mapping:',[...names].filter(n=>!mapped.has(n)).length)
})()
