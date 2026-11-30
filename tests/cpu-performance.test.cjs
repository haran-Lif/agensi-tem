const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const reference=fs.readFileSync(path.join(__dirname,'fixtures/performance-v144.js'),'utf8');
const helperNames=['normalizeImportKey','normalizeDeliverableKey','deliverableNameKey','deliverableNameVariants','isDeliverableNameMatch','stringBigrams','deliverableIdentityNumbers','deliverableSimilarity','notificationStateFor','memberWasEmployedOn'];
const extract=(s,n)=>{const a=s.indexOf(`function ${n}(`);assert.ok(a>=0,n);return s.slice(a,s.indexOf('\n}',a)+2);};
function context(old){
 const c={deliverables:Array.from({length:120},(_,i)=>({project:'p',name:`타이틀배너${i}`})),members:[{name:'작업자',employmentStatus:'재직'}],tasks:[],notificationStates:[],
 state:{notificationRules:{overdueEnabled:true,dueSoonEnabled:true,dueSoonDays:1,ownerEnabled:true,reviewEnabled:true,reviewDays:2,outputEnabled:true,templateEnabled:true,contractEnabled:true}},
 currentAccount:()=>({_userId:'u',role:'admin'}),localDateString:()=> '2026-11-27',
 taskOutputDetails:t=>t.outputDetails,dateDiffDays:(a,b)=>(Date.parse(b)-Date.parse(a))/86400000,
 accessibleProjectConfigs:()=>[{project:'p',endDate:'2026-12-01'}]};
 c.notificationScopeTasks=()=>c.tasks;
 vm.createContext(c);
 for(const name of helperNames)vm.runInContext(extract(source,name),c);
 for(const name of ['findDeliverableMatch','buildAutomaticNotifications'])vm.runInContext(extract(old?reference:source,name),c);
 return c;
}
const a=context(true),b=context(false);
// Include exact, normalized, fuzzy, missing, cross-project and first-match tie cases.
a.deliverables.push({project:'p',name:'타이틀배너1',standardHours:99},{project:'other',name:'특별배너'});
b.deliverables=structuredClone(a.deliverables);
for(const project of ['p','other','missing'])for(const name of ['타이틀배너1','타이틀 배너1','타이틀배너999','특별배너','unknown','','배너','타이틀배너2(750x750)']){
 assert.equal(JSON.stringify(b.findDeliverableMatch(project,name)),JSON.stringify(a.findDeliverableMatch(project,name)));
}
for(const c of [a,b]){
 c.tasks=Array.from({length:12000},(_,i)=>({id:`t${i}`,project:'p',owner:i%17?'작업자':'미지정',start:'2026-11-01',dueDate:'2026-11-02',status:i%3?'요청':'완료',outputDetails:[{name:i%9?'타이틀배너1':'미등록',count:1}]}));
 c.notificationStates=c.tasks.map((t,i)=>({userId:'u',key:`task:${t.id}:attention`,readAt:i%2?'':'2026-11-01',resolvedAt:''}));
 c.notificationStates.unshift({userId:'other',key:'task:t1:attention',readAt:'WRONG'});
}
const start=performance.now();const oldNotifications=a.buildAutomaticNotifications();const mid=performance.now();const newNotifications=b.buildAutomaticNotifications();const end=performance.now();
assert.equal(JSON.stringify(newNotifications),JSON.stringify(oldNotifications));
// Fresh indexes after a read state or template change must reflect edits immediately.
b.notificationStates.find(x=>x.userId==='u').readAt='changed';
assert.equal(b.buildAutomaticNotifications().find(x=>x.key==='task:t0:attention')?.readAt,'changed');
function matchRun(c){const start=performance.now();for(let i=0;i<2400;i++)c.findDeliverableMatch('p',`타이틀배너${i%120}`);return performance.now()-start;}
console.log(JSON.stringify({syntheticOnly:true,notifications12000:{beforeMs:Math.round(mid-start),afterMs:Math.round(end-mid)},exactMatching2400:{beforeMs:Math.round(matchRun(a)),afterMs:Math.round(matchRun(b))}}));
console.log('PASS: matching priority/fuzzy fallback, identical 12k notification content/order/index/read state, fresh state after edits.');
// Reuse repeated date ranges within a render; re-evaluate on the next render.
function slaContext(old){
 let calls=0;
 const c={tasks:Array.from({length:1000},(_,i)=>({start:'2026-11-01',completedDate:i%2?'2026-11-05':'',dueDate:'2026-11-04'})),
 taskSlaRule:()=>({configured:false,limit:0,source:'none'}),taskSlaDueDate:()=>'',taskOriginalDueDate:t=>t.dueDate,
 scheduleChangeResponsibility:()=>'',normalizeSlaResponsibility:()=>'',workingDaysBetween:()=>{calls++;return 4;}};
 vm.createContext(c);vm.runInContext(extract(old?reference:source,'syncTaskSlaViolations'),c);c.syncTaskSlaViolations();
 return {c,getCalls:()=>calls};
}
const oldSla=slaContext(true),newSla=slaContext(false);
assert.equal(JSON.stringify(oldSla.c.tasks),JSON.stringify(newSla.c.tasks));
assert.equal(oldSla.getCalls(),500);assert.equal(newSla.getCalls(),1);
newSla.c.workingDaysBetween=()=>9;newSla.c.syncTaskSlaViolations();assert.equal(newSla.c.tasks[1].slaElapsedDays,8);
console.log('PASS: SLA outputs unchanged, repeated dates computed once per render, calendar edits reflected.');
