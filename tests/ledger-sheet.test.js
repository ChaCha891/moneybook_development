const fs=require('fs'), vm=require('vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
function block(start,end){const a=html.indexOf(start),b=html.indexOf(end,a+start.length);assert(a>=0&&b>a,[start,end]);return html.slice(a,b)}
const code=[
 block('let ledgerSheetDate=',"$('ledgerBack').onclick"),
 block('const postpaidCategoryGroup=', 'function renderLedgerCategoryEditor()'),
 block('function ledgerCategoryOptions(', 'function postpaidGroupKey('),
 block('function postpaidGroupKey(', 'function postpaidGroups('),
 block('function ledgerCashDelta(', 'function refreshLedgerPaymentMethods('),
 block('function creditMonthFor(', 'function creditDueDate('),
 block('function buildLedgerEntry(', 'function saveLedgerEntry()')
].join('\n');
const alerts=[],stored={},nodes={},confirms=[];
const ctx=vm.createContext({console,Date,JSON,Number,Math,Intl,Map,Set,Option:class{constructor(text,value){this.textContent=text;this.value=value;this.disabled=false}},alert:x=>alerts.push(x),confirm:x=>(confirms.push(x),true),window:{scrollTo(){}},document:{createElement(){return {options:[],replaceChildren(...args){this.options=args},add(opt){this.options.push(opt)}}}},localStorage:{setItem(k,v){stored[k]=v}},KEY:'test',cloudUser:{id:'test'},accountReady:true,ledgerSaving:false,ledgerSelectedDate:'2026-12-26',selectedLedgerDay:'2026-12-26',ledgerViewedMonth:'2026-12',selectedMonth:'2026-12',nonneg:x=>Math.max(0,Number(x)||0),id:(()=>{let i=0;return()=> 'new'+(++i)})(),monthAdd:(key,n)=>{let [y,m]=key.split('-').map(Number);return new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7)},statsDate:d=>d.toISOString().slice(0,10),transportCategory:()=>({id:'transit'}),transportPaid:()=>false,syncAnchor(){},queueCloudSave(){},render(){},$:(key)=>(nodes[key]??={value:'2026-12',textContent:'',disabled:false})});
function run(s){return vm.runInContext(s,ctx)}
run(`let state={settings:{balance:1000000,ledgerCategoryGroups:[{id:'food',name:'식비'}],ledgerCategoryChildren:[{id:'later',groupId:'postpaid',name:'교통',payDay:7}],postpaidPayments:{}},budgetCategories:[],ledgerEntries:[],paymentMethods:[{id:'cc',type:'credit',name:'신한',cutoffDay:12,paymentDay:26},{id:'dc',type:'debit',name:'농협'}],creditPayments:{},cardCreditPayments:{}};`)
run(code);
function check(label,code){try{run(code);console.log('PASS',label)}catch(e){console.error('FAIL',label,e);process.exitCode=1}}
ctx.assert=(v,msg)=>assert.ok(v,msg);
check('new debit, credit, cash income, atomic save',`
 ledgerSheetDate='2026-12-26';
 const r1=createLedgerSheetRow();Object.assign(r1,{memo:'점심',payment:'p:debit:dc',category:'food',amount:'12000'});
 const r2=createLedgerSheetRow();Object.assign(r2,{memo:'편의점',payment:'p:credit:cc',amount:'6000'});
 const r3=createLedgerSheetRow(null,'income');Object.assign(r3,{memo:'현금 수입',payment:'g:cash',amount:'20000'});
 ledgerSheetRows=[r1,r2,r3];saveLedgerSheet();
 assert(state.settings.balance===1008000);assert(state.ledgerEntries.length===3);
 assert(state.ledgerEntries[1].creditBillingMonth===newCreditMonth('2026-12-26',state.paymentMethods[0]));assert(state.ledgerEntries[2].paymentMethodType==='cash');assert(!ledgerSheetDirty());`);
check('edit existing debit amount and memo',`
 ledgerSheetDate='2026-12-26';let existing=createLedgerSheetRow(state.ledgerEntries[0]);existing.amount='15000';existing.memo='점심 수정';ledgerSheetRows=[existing];saveLedgerSheet();
 assert(state.settings.balance===1005000);assert(state.ledgerEntries[0].memo==='점심 수정');assert(state.ledgerEntries.length===3);`);
check('delete debit reverses balance',`
 ledgerSheetDate='2026-12-26';ledgerSheetRemoved=[JSON.parse(JSON.stringify(state.ledgerEntries[0]))];saveLedgerSheet();
 assert(state.ledgerEntries.length===2);assert(state.settings.balance===1020000);`);
check('invalid amount rejects entire batch',`
 ledgerSheetDate='2026-12-26';let bad1=createLedgerSheetRow();Object.assign(bad1,{memo:'정상',payment:'g:debit',amount:'100'});let bad2=createLedgerSheetRow();Object.assign(bad2,{memo:'비정상',payment:'g:debit',amount:'0'});ledgerSheetRows=[bad1,bad2];saveLedgerSheet();assert(state.ledgerEntries.length===2);assert(state.settings.balance===1020000);assert(ledgerSheetDirty());
 resetLedgerSheet();`);
check('insufficient balance rejects all changes',`
 ledgerSheetDate='2026-12-26';let huge=createLedgerSheetRow();Object.assign(huge,{payment:'g:debit',amount:'1020001'});ledgerSheetRows=[huge];saveLedgerSheet();assert(state.ledgerEntries.length===2);assert(state.settings.balance===1020000);resetLedgerSheet();`);
check('postpaid category creates due date and no cash deduction',`
 ledgerSheetDate='2026-12-26';let pp=createLedgerSheetRow();Object.assign(pp,{payment:'g:postpaid',category:'later',amount:'1300'});ledgerSheetRows=[pp];saveLedgerSheet();assert(state.ledgerEntries.at(-1).postpaidDueDate==='2027-01-07');assert(state.settings.balance===1020000);assert(state.ledgerEntries.at(-1).method==='postpaid');`);
check('paid credit cannot be edited',`
 ledgerSheetDate='2026-12-26';let c=state.ledgerEntries[0];state.cardCreditPayments[c.creditBillingMonth]=[{id:'cc',entryIds:[c.id],amount:c.amount}];assert(ledgerSheetLocked(c));let locked=createLedgerSheetRow(c);locked.amount='9000';ledgerSheetRows=[locked];saveLedgerSheet();assert(state.ledgerEntries[0].amount===6000);resetLedgerSheet();`);
check('stale row conflict prevents overwrite',`
 ledgerSheetDate='2026-12-26';let stale=createLedgerSheetRow(state.ledgerEntries[1]);stale.amount='25000';state.ledgerEntries[1].memo='다른 기기';ledgerSheetRows=[stale];saveLedgerSheet();assert(state.ledgerEntries[1].memo==='다른 기기');assert(state.ledgerEntries[1].amount===20000);resetLedgerSheet();`);
check('storage failure rolls back and retains draft',`
 ledgerSheetDate='2026-12-26';let fail=createLedgerSheetRow();Object.assign(fail,{payment:'g:debit',amount:'500'});ledgerSheetRows=[fail];const originalSave=localStorage.setItem;localStorage.setItem=()=>{throw Error('storage')};saveLedgerSheet();localStorage.setItem=originalSave;assert(state.settings.balance===1020000);assert(state.ledgerEntries.length===3);assert(ledgerSheetDirty());resetLedgerSheet();`);
check('automatic transaction metadata kept on edit',`
 let auto={id:'auto:abc',date:'2026-12-26',type:'expense',method:'debit',amount:300,memo:'자동',paymentMethodId:'dc',paymentMethodName:'농협',paymentMethodType:'debit',categoryId:'',extraMarker:'keep'};
 state.ledgerEntries.push(auto);state.settings.balance-=300;
 ledgerSheetDate='2026-12-26';let ar=createLedgerSheetRow(auto);ar.memo='자동 수정';ledgerSheetRows=[ar];saveLedgerSheet();assert(state.ledgerEntries.at(-1).id==='auto:abc');assert(state.ledgerEntries.at(-1).extraMarker==='keep');assert(state.settings.balance===1019700);`);
console.log('Expected alerts:',alerts);
