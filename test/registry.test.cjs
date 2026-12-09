const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {durableProfiles,mergeProfiles,discoverFolders,readRegistry}=require('../out/registry');

const memento=(initial={})=>{const state=new Map(Object.entries(initial));return{state,get:(key,fallback)=>state.get(key)??fallback,update:async(key,value)=>{state.set(key,value);}};};

test('account list survives an uninstall that clears globalState',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'registry-'));
 const file=path.join(root,'accounts.json');
 const first=durableProfiles(memento(),'profiles.v1',file);
 await first.restore([]);
 const work={id:'w',name:'Work',directory:path.join(root,'w'),configDirOverride:path.join(root,'w')};
 await first.save([{id:'default',name:'Default',directory:path.join(root,'.claude'),configDirOverride:null},work]);
 // Reinstall: empty globalState. The current login is offered as Default again.
 const fresh=memento();const second=durableProfiles(fresh,'profiles.v1',file);
 await second.restore([{id:'default',name:'Default',directory:path.join(root,'.claude'),configDirOverride:null}]);
 assert.deepEqual(second.read().map(p=>p.name),['Default','Work']);
 assert.equal(second.read()[1].id,'w');
});

test('a new extension ID recovers the original login and profile folders without duplicates',()=>{
 const home='/home/u';
 const current={id:'default',name:'Default',directory:`${home}/.claude-profiles/b`,configDirOverride:`${home}/.claude-profiles/b`};
 const merged=mergeProfiles([[],[current]],[
  {id:'default',name:'Default',directory:`${home}/.claude-profiles/b`,configDirOverride:`${home}/.claude-profiles/b`},
  {id:'default',name:'Original login',directory:`${home}/.claude`,configDirOverride:null,email:'me@example.test'},
  {directory:`${home}/.claude-profiles/a`,configDirOverride:`${home}/.claude-profiles/a`,email:'a@example.test'},
  {directory:`${home}/.claude-profiles/b`,configDirOverride:`${home}/.claude-profiles/b`}],[]);
 assert.equal(merged.length,3);
 assert.equal(new Set(merged.map(p=>p.id)).size,3,'IDs stay unique');
 assert.equal(merged.find(p=>p.configDirOverride===null).name,'Original login');
 assert.equal(merged.find(p=>p.directory.endsWith('/a')).name,'a@example.test');
});

test('removed accounts stay hidden, and names never collide',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'registry-'));
 const file=path.join(root,'accounts.json');
 const list=durableProfiles(memento(),'profiles.v1',file);
 const a=path.join(root,'a');
 await list.restore([{directory:a,configDirOverride:a,email:'x@example.test'}]);
 assert.equal(list.read().length,1);
 list.hide(a);await list.save([]);
 const again=durableProfiles(memento(),'profiles.v1',file);
 await again.restore([{directory:a,configDirOverride:a}]);
 assert.equal(again.read().length,0,'removed folder is not re-added');
 assert.deepEqual((await readRegistry(file)).removed,[path.normalize(a)]);
 const merged=mergeProfiles([[{id:'1',name:'Work',directory:'/x',configDirOverride:'/x'},{id:'2',name:'work',directory:'/y',configDirOverride:'/y'}]],[],[]);
 assert.deepEqual(merged.map(p=>p.name),['Work','work (2)']);
});

test('discovery finds only folders that hold a login and never touches them',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'registry-'));
 await fs.mkdir(path.join(root,'login'));await fs.writeFile(path.join(root,'login','.claude.json'),'{}');
 await fs.mkdir(path.join(root,'empty'));await fs.writeFile(path.join(root,'accounts.json'),'{}');
 const found=await discoverFolders(root,async folder=>fs.stat(path.join(folder,'.claude.json')).then(()=>true,()=>false));
 assert.deepEqual(found,[path.join(root,'login')]);
 assert.equal(await fs.readFile(path.join(root,'login','.claude.json'),'utf8'),'{}');
 assert.deepEqual(await readRegistry(path.join(root,'missing.json')),{version:1,profiles:[],removed:[]});
});
