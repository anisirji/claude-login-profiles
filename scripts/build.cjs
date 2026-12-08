const fs=require('node:fs');
const path=require('node:path');
const esbuild=require('esbuild-wasm');
(async()=>{
 const result=await esbuild.build({
  entryPoints:['src/session-worker.mjs'],outfile:'out/session-worker.mjs',bundle:true,platform:'node',format:'esm',
  target:'node20',metafile:true,legalComments:'linked',
  banner:{js:"import {createRequire as __createRequire} from 'node:module'; const require=__createRequire(import.meta.url);"}
 });
 const roots=new Set();
 for(const input of Object.keys(result.metafile.inputs)){
  if(!input.includes('node_modules/'))continue;
  let folder=path.dirname(path.resolve(input));
  while(folder!==path.dirname(folder)){
   if(fs.existsSync(path.join(folder,'package.json'))){roots.add(folder);break;}
   folder=path.dirname(folder);
  }
 }
 const notices=[];
 for(const folder of [...roots].sort()){
  const pkg=JSON.parse(fs.readFileSync(path.join(folder,'package.json'),'utf8'));
  notices.push(`${pkg.name} ${pkg.version}\n${pkg.license||''}\n`);
  for(const file of fs.readdirSync(folder).filter(file=>/^(license|notice)/i.test(file))){
   if(fs.statSync(path.join(folder,file)).isFile())notices.push(`${file}\n${fs.readFileSync(path.join(folder,file),'utf8')}\n`);
  }
 }
 fs.writeFileSync('out/THIRD_PARTY_NOTICES.txt',notices.join('\n'));
})().catch(error=>{console.error(error);process.exitCode=1;});
