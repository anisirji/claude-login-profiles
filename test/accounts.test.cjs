const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseAccountStatus}=require('../out/accounts');
const {profileEnvironment}=require('../out/profiles');

test('login checks distinguish expired credentials, unknown reports, and API overrides',()=>{
 const now=Date.parse('2026-12-04T12:00:00Z');
 const report={loggedIn:true,authMethod:'claude.ai',email:'person@example.test',loginExpiresAt:'2026-12-20T12:00:00Z'};
 assert.equal(parseAccountStatus(report,now).health,'ready');
 assert.equal(parseAccountStatus({...report,loginExpiresAt:'2026-12-04T11:00:00Z'},now).health,'expired');
 assert.equal(parseAccountStatus({...report,loginExpiresAt:'2026-12-05T12:00:00Z'},now).health,'expiring');
 assert.equal(parseAccountStatus({loggedIn:false},now).health,'signed-out');
 assert.equal(parseAccountStatus({},now).health,'unknown');
 assert.equal(parseAccountStatus({...report,authMethod:'api_key'},now).health,'other-auth');
 assert.equal(parseAccountStatus({...report,email:'malformed\nidentity'},now).email,undefined);
});

test('Default clears an inherited config override without altering the extension host',()=>{
 const previous=process.env.CLAUDE_CONFIG_DIR;
 try{
  process.env.CLAUDE_CONFIG_DIR='/another-account';
  assert.equal(profileEnvironment(null).CLAUDE_CONFIG_DIR,undefined);
  assert.equal(profileEnvironment('/work').CLAUDE_CONFIG_DIR,'/work');
  assert.equal(process.env.CLAUDE_CONFIG_DIR,'/another-account');
 }finally{if(previous===undefined)delete process.env.CLAUDE_CONFIG_DIR;else process.env.CLAUDE_CONFIG_DIR=previous;}
});
