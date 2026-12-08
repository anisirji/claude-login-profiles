const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {parseCodexStatus,emailFromAuth,wrapperScript,wrapperName,selectedCodexProfile,codexEnvironment,codexDefaultDirectory}=require('../out/codex');

test('Codex login status output maps to account health',()=>{
 assert.equal(parseCodexStatus('Logged in using ChatGPT\n').health,'ready');
 assert.equal(parseCodexStatus('Not logged in\n').health,'signed-out');
 assert.equal(parseCodexStatus('Logged in using an API key - sk-***\n').health,'other-auth');
 assert.equal(parseCodexStatus('').health,'unknown');
});

test('only a well-formed email claim is read from the stored ID token',()=>{
 const token=p=>`x.${Buffer.from(JSON.stringify(p)).toString('base64url')}.y`;
 assert.equal(emailFromAuth(JSON.stringify({tokens:{id_token:token({email:'person@example.test'})}})),'person@example.test');
 assert.equal(emailFromAuth(JSON.stringify({tokens:{id_token:token({email:'bad\nvalue'})}})),undefined);
 assert.equal(emailFromAuth('not json'),undefined);
 assert.equal(emailFromAuth(JSON.stringify({OPENAI_API_KEY:'sk'})),undefined);
});

test('Default keeps the existing Codex home and the panel launcher selects other accounts',()=>{
 const home=path.resolve('/home/user');
 assert.equal(codexDefaultDirectory(undefined,home),path.join(home,'.codex'));
 assert.equal(codexDefaultDirectory('/custom/codex',home),path.normalize('/custom/codex'));
 const profiles=[{id:'default',name:'Default',directory:path.join(home,'.codex'),configDirOverride:null},
  {id:'w',name:'Work',directory:'/p/w',configDirOverride:'/p/w'}];
 assert.equal(selectedCodexProfile(undefined,profiles).id,'default');
 assert.equal(selectedCodexProfile(path.join('/p/w',wrapperName()),profiles).id,'w');
 assert.equal(selectedCodexProfile('/usr/local/bin/codex-dev',profiles),undefined);
});

test('launcher quotes paths and falls back to codex on PATH',()=>{
 const script=wrapperScript("/home/it's me/w",'/ext/bin/codex','darwin');
 assert.match(script,/export CODEX_HOME='\/home\/it'\\''s me\/w'/);
 assert.match(script,/exec codex "\$@"/);
 assert.match(wrapperScript('C:\\w','C:\\ext\\codex.exe','win32'),/set "CODEX_HOME=C:\\w"/);
});

test('Default clears an inherited Codex home without altering the extension host',()=>{
 const previous=process.env.CODEX_HOME;
 try{
  process.env.CODEX_HOME='/another';
  assert.equal(codexEnvironment(null).CODEX_HOME,undefined);
  assert.equal(codexEnvironment('/w').CODEX_HOME,'/w');
  assert.equal(process.env.CODEX_HOME,'/another');
 }finally{if(previous===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=previous;}
});
