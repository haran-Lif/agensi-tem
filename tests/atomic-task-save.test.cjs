const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const dataSource=fs.readFileSync('supabase-data.js','utf8'),app=fs.readFileSync('app.js','utf8');
function fn(n){const a=app.search(new RegExp('(?:async )?function '+n+'\\('));return app.slice(a,app.indexOf('\n}',a)+2);}
function data(request){const c=vm.createContext({SupabaseAuth:{authenticatedRequest:request}});vm.runInContext(dataSource,c);return c.SupabaseData;}
(async()=>{
 let calls=0;const missing=data(async()=>{calls++;throw Object.assign(Error('missing'),{data:{code:'PGRST202'}});});assert.equal(await missing.saveTaskChanges([]),null);assert.equal(await missing.saveTaskChanges([]),null);assert.equal(calls,1);
 for(const code of ['40001','42501','network']){const client=data(async()=>{throw Object.assign(Error(code),{data:{code}});});await assert.rejects(client.saveTaskChanges([{table:'task_history',id:'t'}]),e=>code!=='40001'||e.code==='REMOTE_DATA_CHANGED');}
 const original={task_id:'t',task_title:'before',created_at:'server-date'},next={task_id:'t',task_title:'after'};let writes=0;
 const ctx=vm.createContext({operationalDbReady:true,remoteData:{tableKeys:{task_history:'task_id'},saveTaskChanges:async changes=>{writes++;assert.equal(changes.length,1);assert.equal(changes[0].expected.created_at,'server-date');return [{table:'task_history',id:'t',row:{...original,...next}}];}},
 operationalRows:()=>({task_history:[next]}),dbMutationVersion:1,dbSavedMutationVersion:0,changedOperationalTables:()=>[['task_history',[next]]],dbSchemaIssues:[],validateOperationalRows:()=>[],dbKnownIds:{task_history:new Set(['t'])},dbRowSnapshots:{task_history:new Map([['t',JSON.stringify({task_id:'t',task_title:'before'})]])},dbRemoteSnapshots:{task_history:new Map([['t',JSON.stringify(original)]])},dbTableSignatures:{},
 setDbSaveStatus(){},detectRemoteOperationalConflicts(){throw Error('must not scan whole tables');},scheduleOperationalPersist(){},authMessage:e=>e.message,showSystemAlert(){},console:{error(){}}});
 vm.runInContext(fn('stableDbJson')+'\n'+fn('performOperationalPersist'),ctx);
 await ctx.performOperationalPersist();assert.equal(writes,1);assert.equal(ctx.dbSavedMutationVersion,1);assert.equal(JSON.parse(ctx.dbRemoteSnapshots.task_history.get('t')).task_title,'after');
 const saved=ctx.dbTableSignatures.task_history;ctx.dbMutationVersion=2;next.task_title="again";ctx.remoteData.saveTaskChanges=async()=>{throw Error('network');};await assert.rejects(ctx.performOperationalPersist(),/network/);assert.equal(ctx.dbSavedMutationVersion,1);assert.equal(ctx.dbTableSignatures.task_history,saved);
 console.log('PASS: RPC missing fallback only, conflicts and errors propagate, changed-row save without full reads, failed save retains baseline');
})().catch(e=>{console.error(e);process.exitCode=1;});
