const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {shareHistory}=require('../out/shared-history');

test('accounts share one chat history without losing or overwriting chats',async()=>{
 const home=await fs.mkdtemp(path.join(os.tmpdir(),'share-'));
 const a=path.join(home,'.claude-profiles','a');const b=path.join(home,'.claude-profiles','b');
 await fs.mkdir(path.join(home,'.claude','projects','p'),{recursive:true});
 await fs.writeFile(path.join(home,'.claude','projects','p','default.jsonl'),'d');
 await fs.mkdir(path.join(a,'projects','p'),{recursive:true});
 await fs.writeFile(path.join(a,'projects','p','a.jsonl'),'a');
 await shareHistory(a,home);await shareHistory(a,home);await shareHistory(b,home);
 for(const dir of [a,b]){
  assert.deepEqual((await fs.readdir(path.join(dir,'projects','p'))).sort(),['a.jsonl','default.jsonl']);
 }
 assert.equal(await fs.readFile(path.join(a,'projects.pre-share','p','a.jsonl'),'utf8'),'a');
 await fs.writeFile(path.join(b,'projects','p','b.jsonl'),'b');
 assert.ok((await fs.readdir(path.join(a,'projects','p'))).includes('b.jsonl'));
});
