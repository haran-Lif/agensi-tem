const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('app.js','utf8');
function fn(name){const a=source.indexOf('function '+name+'(');return source.slice(a,source.indexOf('\n}',a)+2);}
let review=0,management=0;
const teamRows={innerHTML:''};
const roots={companyGroupView:{querySelector:s=>s==='#teamRows'?teamRows:null},projectConfigView:{querySelector:()=>null},employeeReviewView:{querySelector:()=>null},employeeReviewManagementView:{querySelector:()=>null}};
const ctx=vm.createContext({state:{view:'companyGroup',deliverableProject:'keep'},document:{getElementById:id=>roots[id]},teams:[{name:'A',baseGroup:'B',subgroups:[]}],renderEmployeeReview(){review++;},EmployeeReviewManagement:{render(){management++;}},activeProjectConfigs(){throw Error('hidden templates must not compute');}});
vm.runInContext(fn('renderAdminSettings'),ctx);ctx.renderAdminSettings();assert.match(teamRows.innerHTML,/>A</);assert.equal(review,0);assert.equal(management,0);assert.equal(ctx.state.deliverableProject,'keep');
ctx.teams[0].name='changed';ctx.state.view='projectConfig';ctx.renderAdminSettings();assert.match(teamRows.innerHTML,/>A</);
ctx.state.view='companyGroup';ctx.renderAdminSettings();assert.match(teamRows.innerHTML,/>changed</);
ctx.state.view='employeeReview';ctx.renderAdminSettings();assert.equal(review,1);assert.equal(management,0);
ctx.state.view='employeeReviewManagement';ctx.renderAdminSettings();assert.equal(review,1);assert.equal(management,1);
let renders=0,allowed=true,lookups=0;const node={classList:{toggle(){}},textContent:''};
Object.assign(ctx,{currentAccount:()=>({role:'admin'}),firstAllowedView:()=>{lookups++;return allowed?{click(){renders++;}}:null;},$:()=>node,$$:()=>[],renderAll(){renders++;}});
vm.runInContext(fn('setMode'),ctx);ctx.setMode('admin');assert.equal(renders,1);assert.equal(lookups,1);assert.equal(ctx.state.mode,'admin');
allowed=false;ctx.setMode('operator');assert.equal(renders,1);assert.equal(ctx.state.mode,'admin');
console.log('PASS: single navigation render, denied mode unchanged, hidden lists/reviews skipped, refreshed data on reopening');
