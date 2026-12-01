const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('supabase-data.js','utf8');
function client(request){const c=vm.createContext({SupabaseAuth:{authenticatedRequest:request},console:{info(){}}});vm.runInContext(source,c);return c.SupabaseData;}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 let active=0,peak=0;
 const db=client(async url=>{const u=new URL(url,'https://test.invalid'),table=u.pathname.split('/').pop(),offset=+u.searchParams.get('offset');
 active++;peak=Math.max(peak,active);await pause(offset===1000?12:1);active--;
 assert.equal(u.searchParams.get('order'),table==='projects'?null:db.tableKeys[table]+'.asc');
 const size=table==='task_history'?4000:6501;
 return Array.from({length:Math.max(0,Math.min(1000,size-offset))},(_,i)=>({id:offset+i}));});
 const result=await db.loadTables(['task_history','output_history','projects']);
 assert.ok(peak<=6 && peak>2,`peak ${peak}`);
 for(const [table,size] of [['task_history',4000],['output_history',6501],['projects',6501]])assert.deepEqual(Array.from(result[table],x=>x.id),Array.from({length:size},(_,i)=>i));
 let fail=true;
 const recovering=client(async url=>{const u=new URL(url,'https://test.invalid');await pause(1);if(fail && +u.searchParams.get('offset')===1000)throw Error('page failed');return +u.searchParams.get('offset')===0?Array(1000).fill({}):[];});
 await assert.rejects(recovering.loadTables(['task_history','output_history']),/page failed/);
 fail=false;await recovering.loadTables(['task_history','output_history']);
 // Network-wait model only: same 20,727 rows, 15 ms per response, no real DB.
 const total=20727,delay=15;
 const start=performance.now();for(let offset=0;offset<total;offset+=1000)await pause(delay);
 const sequentialMs=Math.round(performance.now()-start);
 const fast=client(async url=>{await pause(delay);const offset=+new URL(url,'https://test.invalid').searchParams.get('offset');return Array.from({length:Math.max(0,Math.min(1000,total-offset))},(_,i)=>({id:offset+i}));});
 const t=performance.now();const rows=(await fast.loadTables(['output_history'])).output_history;assert.equal(rows.length,total);
 console.log(JSON.stringify({syntheticOnly:true,rows:total,responseDelayMs:delay,sequentialMs,boundedParallelMs:Math.round(performance.now()-t),peak}));
 console.log('PASS: stable ordering, out-of-order responses, exact page boundary, global six-request cap, failure and recovery');
})().catch(e=>{console.error(e);process.exitCode=1;});
