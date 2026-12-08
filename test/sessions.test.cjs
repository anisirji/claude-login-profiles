const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const {listSessions,continueSession}=require('../out/sessions');

test('SDK continuation preserves conversation messages and isolates the new account',async()=>{
 const parent=path.resolve('.host-test');await fs.mkdir(parent,{recursive:true});
 const root=await fs.mkdtemp(path.join(parent,'session-test-'));
 const source=path.join(root,'source'),target=path.join(root,'target');
 const cwd=path.join(root,'project');await fs.mkdir(cwd,{recursive:true});
 const project=cwd.replace(/[^a-zA-Z0-9]/g,'-');
 const dir=path.join(source,'projects',project);await fs.mkdir(dir,{recursive:true});
 await fs.mkdir(target);await fs.writeFile(path.join(target,'.credentials.json'),'do not touch');
 const id=randomUUID(),u=randomUUID(),a=randomUUID();
 const common={sessionId:id,cwd,isSidechain:false,timestamp:new Date().toISOString(),version:'2.1.286',userType:'external'};
 const entries=[
  {...common,type:'user',uuid:u,parentUuid:null,message:{role:'user',content:'Remember the fixture value 42.'}},
  {...common,type:'assistant',uuid:a,parentUuid:u,message:{role:'assistant',id:'fixture-message',model:'fixture-model',content:[{type:'text',text:'The fixture value is 42.'}],stop_reason:'end_turn',stop_sequence:null,usage:{input_tokens:1,output_tokens:1}}},
  {type:'custom-title',sessionId:id,customTitle:'Fixture conversation'}
 ];
 const file=path.join(dir,`${id}.jsonl`);
 const write=rows=>fs.writeFile(file,rows.map(row=>JSON.stringify(row)).join('\n')+'\n');
 const hash=text=>createHash('sha256').update(text).digest('hex');
 try{
  await write(entries);const before=hash(await fs.readFile(file));
  const sessions=await listSessions(source,cwd);
  assert.ok(sessions.some(session=>session.id===id),'official SDK lists the fixture');
  const session=sessions.find(session=>session.id===id);
  const fork=await continueSession(source,session,target);
  assert.notEqual(fork.id,id);
  assert.equal(hash(await fs.readFile(file)),before,'source transcript stays unchanged');
  assert.equal(await fs.readFile(path.join(target,'.credentials.json'),'utf8'),'do not touch');
  const copied=path.join(target,'projects',project,`${fork.id}.jsonl`);
  const rows=(await fs.readFile(copied,'utf8')).trim().split('\n').map(JSON.parse);
  const messages=rows.filter(row=>['user','assistant'].includes(row.type));
  assert.equal(messages.length,2);
  assert.equal(messages[0].message.content,entries[0].message.content);
  assert.deepEqual(messages[1].message.content,entries[1].message.content);
  assert.ok(messages.every(row=>row.sessionId===fork.id));
  assert.ok(messages.every(row=>![u,a].includes(row.uuid)),'SDK rewrites message identities');
  assert.equal((await fs.stat(copied)).mode&0o777,0o600);
  assert.ok((await listSessions(target,cwd)).some(session=>session.id===fork.id),'copied conversation is resumable by ID');
  await write([entries[0],{...entries[1],message:{...entries[1].message,stop_reason:'tool_use'}}]);
  await assert.rejects(continueSession(source,session,target),/finish its reply/);
  await fs.writeFile(file,JSON.stringify(entries[0]));
  await assert.rejects(continueSession(source,session,target),/still saving/);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
