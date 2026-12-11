const {test}=require('node:test');
const assert=require('node:assert/strict');
const Module=require('node:module');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {randomUUID}=require('node:crypto');

test('account menu resumes chats, toggles accounts, reconnects Default, and manages metadata safely',async()=>{
 const parent=path.resolve('.host-test');await fs.mkdir(parent,{recursive:true});
 const root=await fs.mkdtemp(path.join(parent,'extension-test-'));
 const one=path.join(root,'.claude'),two=path.join(root,"work with spaces ' $()");
 await fs.mkdir(one);await fs.mkdir(two);
 const sentinel=path.join(two,'.credentials.json');await fs.writeFile(sentinel,'credential sentinel');
 const a={id:randomUUID(),title:'First account chat',cwd:root,modified:Date.now()};
 const b={id:randomUUID(),title:'Second account chat',cwd:root,modified:Date.now()};
 const history=new Map([[null,[a]],[two,[b]]]);
 const state=new Map([['profiles.v1',[{id:'default',name:'Default',directory:one,configDirOverride:null},{id:'work',name:'Work',directory:two,configDirOverride:two}]]]);
 let environment=[{name:'KEEP',value:'preserved'}];
 const commands=new Map(),executed=[],terminals=[],errors=[],loginCalls=[];
 const picks=[],inputs=[];let lastItems=[];let cancelLogin=false;let officialVersion='2.1.286';let failOpen=false;
 const reports=new Map();
 // Hermetic: an inherited CLAUDE_CONFIG_DIR (e.g. when run inside Claude Code) is honored by the extension and would change the selected account.
 const inheritedConfigDir=process.env.CLAUDE_CONFIG_DIR;delete process.env.CLAUDE_CONFIG_DIR;
 class TabInputWebview{constructor(){this.viewType='claudeVSCodePanel';}}
 const tabGroup={activeTab:undefined,tabs:[]};
 const status={show(){},dispose(){}};
 const mock={
  StatusBarAlignment:{Right:2},ConfigurationTarget:{Global:1},ProgressLocation:{Notification:15},TabInputWebview,
  extensions:{getExtension:()=>({activate:async()=>{},packageJSON:{version:officialVersion}})},
  workspace:{workspaceFolders:[{uri:{fsPath:root}}],getWorkspaceFolder:()=>undefined,
   getConfiguration:section=>({get:()=>section==='claudeProfiles'?process.execPath:environment,update:async(_key,value,target)=>{assert.equal(target,1);environment=value;}}),
   onDidChangeConfiguration:()=>({dispose(){}})},
  window:{activeTextEditor:undefined,tabGroups:{activeTabGroup:tabGroup,all:[tabGroup],onDidChangeTabs:()=>({dispose(){}})},
   createStatusBarItem:()=>status,
   showQuickPick:async items=>{lastItems=items;const choice=picks.shift();return items.find(item=>item.label===choice);},
   showInputBox:async()=>inputs.shift(),showOpenDialog:async()=>[{fsPath:two}],
   withProgress:async(_options,action)=>action({},{isCancellationRequested:cancelLogin,onCancellationRequested:()=>({dispose(){}})}),
   showInformationMessage:async(_text,action)=>action,showWarningMessage:async(_text,action)=>action,
   showErrorMessage:async message=>{errors.push(message);},setStatusBarMessage:()=>({dispose(){}}),
   createTerminal:options=>{terminals.push(options);return{show(){}};}},
  commands:{registerCommand:(name,fn)=>{commands.set(name,fn);return{dispose(){}};},executeCommand:async(name,...args)=>{
   executed.push({name,args});
   if(name==='claude-vscode.editor.open'){
    if(failOpen)throw new Error('open failure');
    const session=[...history.values()].flat().find(item=>item.id===args[0]);
    const tab={input:new TabInputWebview(),label:session?.title||'Claude Code'};tabGroup.tabs.push(tab);tabGroup.activeTab=tab;
   }
   if(commands.has(name))await commands.get(name)(...args);
  }}
 };
 const accountModule=require('../out/accounts'),sessionModule=require('../out/sessions'),loginModule=require('../out/login');
 const originals={accountStatus:accountModule.accountStatus,listSessions:sessionModule.listSessions,continueSession:sessionModule.continueSession,signIn:loginModule.signIn};
 accountModule.accountStatus=async(_executable,override)=>reports.get(override)||{health:'ready',checkedAt:Date.now(),email:override?'work@example.test':'personal@example.test'};
 sessionModule.listSessions=async override=>history.get(override)||[];
 sessionModule.continueSession=async(override,source,target)=>{assert.equal(override,null);assert.equal(source.id,a.id);const fork={...a,id:randomUUID()};history.set(target,[fork,...(history.get(target)||[])]);return fork;};
 loginModule.signIn=async(_executable,override)=>{loginCalls.push(override);reports.delete(override);};
 const originalLoad=Module._load;let activate;
 try{Module._load=function(name,...args){return name==='vscode'?mock:originalLoad.call(this,name,...args);};({activate}=require('../out/extension'));}finally{Module._load=originalLoad;}
 const context={globalState:{get:(key,fallback)=>state.get(key)??fallback,update:async(key,value)=>{state.set(key,value);}},subscriptions:[]};
 const call=(command,...args)=>commands.get(`claudeProfiles.${command}`)(...args);
 const lastOpen=()=>executed.filter(item=>item.name==='claude-vscode.editor.open').at(-1);
 try{
  const originalHome=os.homedir;try{os.homedir=()=>root;await activate(context);}finally{os.homedir=originalHome;}
  await call('health');await call('switch');
  assert.ok(lastItems.find(item=>item.label==='Default').detail.includes('personal@example.test'));
  assert.ok(lastItems.find(item=>item.label==='Manage Accounts…'));
  assert.ok(status.tooltip.includes('personal@example.test'));
  await call('switch','work');assert.equal(lastOpen().args[0],b.id,'switch resumes target account chat');
  assert.equal(state.get('previousProfileId.v1'),'default');
  assert.equal(environment.find(entry=>entry.name==='KEEP').value,'preserved');
  await call('previous');assert.equal(lastOpen().args[0],b.id,'switching back continues the chat you are in, not a new or other chat');
  assert.ok(!environment.some(entry=>entry.name==='CLAUDE_CONFIG_DIR'),'Default override remains unset');
  await call('terminal','default');assert.equal(terminals[0].env.CLAUDE_CONFIG_DIR,null);
  await call('continue',{sourceProfileId:'default',sessionId:a.id,targetProfileId:'work'});
  assert.notEqual(lastOpen().args[0],a.id,'continued chat gets a separate ID');
  assert.notEqual(lastOpen().args[0],b.id);
  const continuedId=lastOpen().args[0];
  await call('previous');await call('previous');assert.equal(lastOpen().args[0],continuedId,'returning to account remembers continued chat');
  await call('usage');assert.deepEqual(lastOpen().args,[undefined,'/usage']);
  await call('switch','default');await call('reconnect','default');assert.equal(loginCalls.at(-1),null,'Default reconnect must not create a different credential namespace');
  picks.push('Work','Rename',undefined);inputs.push('Business');await call('manage');
  assert.equal(state.get('profiles.v1').find(item=>item.id==='work').name,'Business');
  picks.push('Business','Move Up',undefined);await call('manage');assert.equal(state.get('profiles.v1')[0].id,'work');
  reports.set(two,{health:'expired',checkedAt:Date.now(),email:'work@example.test'});await call('health');await call('switch','work');
  assert.equal(loginCalls.at(-1),two,'expired login reconnects before switching');
  await call('switch','default');
  const before=state.get('profiles.v1').length;inputs.push(undefined);await call('add');assert.equal(state.get('profiles.v1').length,before);
  cancelLogin=true;inputs.push('Cancelled');await call('add');assert.ok(!environment.some(entry=>entry.name==='CLAUDE_CONFIG_DIR'),'cancelled login does not change selected account');cancelLogin=false;
  await call('remove','work');assert.ok(!state.get('profiles.v1').some(item=>item.id==='work'));
  assert.equal(await fs.readFile(sentinel,'utf8'),'credential sentinel');
  officialVersion='2.1.100';await call('switch','default');assert.equal(executed.at(-1).name,'workbench.action.reloadWindow');
  officialVersion='2.1.286';failOpen=true;await call('switch','default');assert.equal(executed.at(-1).name,'workbench.action.reloadWindow');
  assert.deepEqual(errors,[]);
 }finally{
  if(inheritedConfigDir!==undefined)process.env.CLAUDE_CONFIG_DIR=inheritedConfigDir;
  for(const disposable of context.subscriptions)disposable.dispose();
  accountModule.accountStatus=originals.accountStatus;sessionModule.listSessions=originals.listSessions;sessionModule.continueSession=originals.continueSession;loginModule.signIn=originals.signIn;
  await fs.rm(root,{recursive:true,force:true});
 }
});
