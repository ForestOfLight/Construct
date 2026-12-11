const nbt=require('prismarine-nbt'),fs=require('fs')
;(async()=>{const {parsed}=await nbt.parse(fs.readFileSync(process.argv[2]))
const m=parsed.value.bedrock_mappings.value.value.map(e=>{const id=e.bedrock_identifier?.value??null;const st={};if(e.state)for(const[k,v]of Object.entries(e.state.value))st[k]=(v.type==='byte'?(v.value?'true':'false'):v.value);return [id,st]})
fs.writeFileSync(process.argv[3],JSON.stringify(m))})()
