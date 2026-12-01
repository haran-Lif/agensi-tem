const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const dataSource=fs.readFileSync('supabase-data.js','utf8'),app=fs.readFileSync('app.js','utf8');
function client(request){const c=vm.createContext({SupabaseAuth:{authenticatedRequest:request},console});vm.runInContext(dataSource,c);return c.SupabaseData;}
function fn(name){const i=app.search(new RegExp('(?:async )?function '+name+'\\('));assert.ok(i>=0);return app.slice(i,app.indexOf('\n}',i)+2);}
(async()=>{
 const calls=[];await client(async u=>{calls.push(u);return [];}).loadAll();
 assert.ok(!calls.some(u=>u.includes('/upload_batch_items?')));assert.ok(calls.some(u=>u.includes('/upload_batches?')));
 const pages=[];const rows=await client(async url=>{const u=new URL(url,'https://test.invalid');pages.push(u);const offset=+u.searchParams.get('offset');return Array.from({length:Math.max(0,Math.min(1000,2001-offset))},(_,i)=>({item_id:offset+i}));}).loadUploadBatchItems('batch & id');
 assert.equal(rows.length,2001);assert.equal(rows.at(-1).item_id,2000);
 for(const u of pages){assert.equal(u.searchParams.get('batch_id'),'eq.batch & id');assert.equal(u.searchParams.get('order'),'item_id.asc');assert.ok(!u.searchParams.get('select').includes('after_task'));}
 await assert.rejects(client(async()=>[]).loadUploadBatchItems(''),/ID/);
 await assert.rejects(client(async()=>{throw Error('offline');}).loadUploadBatchItems('b'),/offline/);
 const checks=[];await client(async u=>{checks.push(u);return [];}).checkUploadHistorySchema();assert.equal(checks.length,2);assert.ok(checks.every(u=>u.endsWith('limit=0')));
 await assert.rejects(client(async()=>{throw Error('missing schema');}).checkUploadHistorySchema(),/missing schema/);
 function context(loader){let writes=0;const c=vm.createContext({uploadBatches:[{batchId:'b',status:'반영완료',addedRows:1,updatedRows:1}],uploadBatchItems:[],tasks:[{id:'new',importBatchId:'b'},{id:'old',importBatchId:'b',title:'after'}],remoteData:{loadUploadBatchItems:loader,upsert:async()=>{writes++;}},cloneJson:x=>JSON.parse(JSON.stringify(x)),syncTaskSlaViolations(){},persistOperationalNow:async()=>{writes++;},currentAccount:()=>null,uploadBatchDbRow:x=>x});vm.runInContext(fn('uploadBatchItemFromDb')+'\n'+fn('rollbackUploadBatch'),c);return {c,writes:()=>writes};}
 for(const loader of [async()=>{throw Error('offline');},async()=>[],async()=>[{batch_id:'b',task_id:'old',action:'기존 갱신',before_task:{id:'wrong'}}]]){
 const {c,writes}=context(loader),before=JSON.stringify(c.tasks);await assert.rejects(c.rollbackUploadBatch('b'));assert.equal(JSON.stringify(c.tasks),before);assert.equal(writes(),0);assert.equal(c.uploadBatches[0].status,'반영완료');}
 const {c,writes}=context(async id=>{assert.equal(id,'b');return [{batch_id:'b',task_id:'new',action:'신규 추가'},{batch_id:'b',task_id:'old',action:'기존 갱신',before_task:{id:'old',title:'before'}},{batch_id:'other',task_id:'ignored',action:'신규 추가'}];});
 await c.rollbackUploadBatch('b');assert.equal(c.tasks.length,1);assert.equal(c.tasks[0].title,'before');assert.equal(c.uploadBatches[0].status,'되돌림');assert.equal(writes(),2);
 console.log('PASS: deferred upload history, scoped pagination, schema preflight, rollback restore and failure safety');
})().catch(e=>{console.error(e);process.exitCode=1;});
