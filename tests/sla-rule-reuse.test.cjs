const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('app.js','utf8'),old=fs.readFileSync('tests/fixtures/sla-v148.js','utf8');
function fn(n){const a=source.indexOf('function '+n+'(');return source.slice(a,source.indexOf('\n}',a)+2);}
function context(before){let rules=0,dates=0;const c=vm.createContext({
 tasks:Array.from({length:12000},(_,i)=>({project:i%2?'A':'B',type:'banner',outputs:[i%3?'banner':'other'],start:'2026-11-01',dueDate:'2026-11-05',completedDate:'2026-11-06',slaRuleStored:i%10===0,slaLimit:i%7,slaConfigured:true,slaRuleLabel:'saved',slaDueDate:i%11===0?'2026-11-02':''})),
 deliverables:Array.from({length:120},(_,i)=>({project:i%2?'A':'B',name:i<2?'banner':`other${i}`,slaEnabled:true,slaDays:i%5+1})),
 normalizeDeliverableKey:x=>String(x||'').toLowerCase(),parseOutputText:x=>({name:x}),addWorkingDays:(start,n)=>{dates++;return `2026-11-${String(1+n).padStart(2,'0')}`;},workingDaysBetween:()=>5,
 taskOriginalDueDate:t=>t.originalDueDate||t.dueDate,scheduleChangeResponsibility:()=>'',normalizeSlaResponsibility:x=>x||'미확인'});
 vm.runInContext(fn('taskSlaRule')+'\n'+fn('taskSlaDueDate'),c);
 const rule=c.taskSlaRule;c.taskSlaRule=(...args)=>{rules++;return rule(...args);};
 vm.runInContext(before?old:fn('syncTaskSlaViolations'),c);return {c,counts:()=>({rules,dates})};}
const a=context(true),b=context(false);const t=performance.now();a.c.syncTaskSlaViolations();const mid=performance.now();b.c.syncTaskSlaViolations();const end=performance.now();
assert.equal(JSON.stringify(a.c.tasks),JSON.stringify(b.c.tasks));assert.ok(b.counts().rules<a.counts().rules/2);assert.ok(b.counts().dates<a.counts().dates/2);
// Each pass must see changed templates and new work, preserving stored task rules.
for(const {c} of [a,b]){c.deliverables[0].slaDays=9;c.tasks[1].outputs=['other'];c.tasks.push({project:'A',type:'banner',outputs:['banner'],start:'2026-11-01',dueDate:'2026-11-03'});c.workingDaysBetween=()=>8;c.syncTaskSlaViolations();}
assert.equal(JSON.stringify(a.c.tasks),JSON.stringify(b.c.tasks));
console.log(JSON.stringify({syntheticOnly:true,rows:12000,beforeMs:Math.round(mid-t),afterMs:Math.round(end-mid),beforeCalls:a.counts(),afterCalls:b.counts()}));
console.log('PASS: all SLA fields equal, stored overrides preserved, project/output isolation and next-pass edits reflected');
