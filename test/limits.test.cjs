const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseResetTime,claudeLimit,codexLimit,nextAvailable}=require('../out/limits');

test('reset times are read as the next matching local time',()=>{
 const now=new Date(2026,11,4,16,0).getTime();
 assert.equal(parseResetTime('resets 8:20pm (Asia/Calcutta)',now),new Date(2026,11,4,20,20).getTime());
 assert.equal(parseResetTime('resets 9am',now),new Date(2026,11,5,9,0).getTime());
 assert.equal(parseResetTime('resets Dec 7 at 3:30am (Asia/Calcutta)',now),new Date(2026,11,7,3,30).getTime());
 assert.equal(parseResetTime('resets Jan 2 at 1pm',now),new Date(2027,0,2,13,0).getTime());
 assert.equal(parseResetTime('no time here',now),undefined);
});

test('only Claude synthetic rate-limit entries count as a limit',()=>{
 const now=new Date(2026,11,4,16,0).getTime();
 const entry={type:'assistant',isApiErrorMessage:true,error:'rate_limit',uuid:'u1',
  message:{content:[{type:'text',text:"You've hit your 5-hour limit · resets 8:20pm (Asia/Calcutta)"}]}};
 assert.deepEqual(claudeLimit(entry,now),{until:new Date(2026,11,4,20,20).getTime(),label:'5-hour limit',key:'u1'});
 assert.equal(claudeLimit({...entry,error:'server_error'},now),undefined);
 assert.equal(claudeLimit({...entry,isApiErrorMessage:false},now),undefined);
 assert.equal(claudeLimit({...entry,message:{content:'odd text'}},now).until,now+5*3600000);
});

test('Codex limits use the busiest window and respect the threshold',()=>{
 const entry={payload:{rate_limits:{primary:{used_percent:10,window_minutes:300,resets_at:100},
  secondary:{used_percent:96,window_minutes:10080,resets_at:200}}}};
 assert.deepEqual(codexLimit(entry,95),{until:200000,label:'96% of its weekly limit',key:'codex:200'});
 assert.equal(codexLimit(entry,97),undefined);
 assert.equal(codexLimit({payload:{}},0),undefined);
});

test('the next account skips limited, signed-out, and the current account',()=>{
 const p=['a','b','c','d'].map(id=>({id,name:id,directory:'/'+id}));
 const health=x=>x.id==='c'?{health:'signed-out',checkedAt:0}:undefined;
 assert.equal(nextAvailable(p,'b',health,{d:{until:Date.now()+1000,label:'',key:''}}).id,'a');
 assert.equal(nextAvailable(p,'a',health,{}).id,'b');
 assert.equal(nextAvailable(p.slice(0,1),'a',health,{}),undefined);
});
