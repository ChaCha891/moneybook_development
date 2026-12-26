/* Run from the repository root: node tests/ledger-sheet.test.js [index.html] */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||'index.html','utf8');
const prod=html.includes('function storedCreditMonth(');
function block(start,end){const a=html.indexOf(start),b=html.indexOf(end,a+start.length);assert(a>=0&&b>a,[start,end]);return html.slice(a,b)}
class FakeOption{constructor(text,value){this.textContent=text;this.value=value;this.disabled=false;}}
class FakeElement{
 constructor(tag){this.tagName=tag?.toUpperCase();this.children=[];this.value='';this.dataset={};this.classList={toggle(){},remove(){}};this.textContent='';this.innerHTML='';this.hidden=false;this.disabled=false;}
 get options(){return this.children.flatMap(x=>x instanceof FakeOption?[x]:x.options||[])}
 replaceChildren(...args){this.children=args;}
 append(...args){this.children.push(...args);}
 prepend(...args){this.children.unshift(...args);}
 add(opt){this.append(opt);}
 querySelectorAll(){return [];}
 querySelector(){return null;}
}
const nodes={},alerts=[],stored={},answers=[],ctx=vm.createContext({console,Date,JSON,Number,Math,Intl,Map,Set,Option:FakeOption,
 alert:x=>alerts.push(x),confirm:()=>answers.length?answers.shift():true,
 document:{createElement:tag=>new FakeElement(tag),createTextNode:t=>t,querySelectorAll:()=>[]},window:{},
 localStorage:{setItem(k,v){stored[k]=v}},KEY:'test',cloudUser:{id:'test'},accountReady:true,ledgerSaving:false,
 ledgerSelectedDate:'2026-12-26',selectedLedgerDay:'2026-12-26',ledgerViewedMonth:'2026-12',lastCalendarDate:'',
 selectedMonth:'2026-12',nonneg:x=>Math.max(0,Number(x)||0),id:(()=>{let i=0;return()=> 'new'+(++i)})(),
 monthAdd:(key,n)=>{let [y,m]=key.split('-').map(Number);return new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7)},
 statsDate:d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'),
 statsDateLabel:d=>d,ledgerDateLabel:d=>d,monthName:d=>d,todayMonth:()=> '2026-12',koreanHoliday:()=>'',won:n=>n.toLocaleString('ko-KR')+'원',
 transportCategory:()=>({id:'transit'}),transportPaid:()=>false,syncAnchor(){},queueCloudSave(){},render(){},
 calendarLedgerEntries(month){return ctx.getEntries(month)},ledgerMonthEntries(month){return ctx.getEntries(month)},ledgerEntryRow:e=>'<span>'+e.memo+'</span>',bindLedgerSummaryActions(){},
 $:k=>(nodes[k]??=new FakeElement()),testAssert:(v,m)=>assert.ok(v,m)});
const run=s=>vm.runInContext(s,ctx);
ctx.getEntries=month=>run('state.ledgerEntries').filter(e=>e.date.startsWith(month));
run(`let state={settings:{balance:1000000,ledgerCategoryGroups:[{id:'food',name:'식비'},{id:'transit',name:'교통비'}],ledgerCategoryChildren:[{id:'later',groupId:'postpaid',name:'교통',payDay:7}],postpaidPayments:{}},budgetCategories:[],ledgerEntries:[],paymentMethods:[{id:'cc',type:'credit',name:'신한',cutoffDay:12,paymentDay:26},{id:'dc',type:'debit',name:'농협'},{id:'bank',type:'account',name:'계좌'}],creditPayments:{},cardCreditPayments:{}};`);
const code=[
 block('function ledgerTotals(', '/* Calendar and summary share'),
 block('let ledgerSheetOpen=', "$('ledgerOpenSheet').onclick"),
 prod?block('const postpaidCategoryGroup=', 'let categoryListGroup='):block('const postpaidCategoryGroup=', 'function renderLedgerCategoryEditor()'),
 block('function fillLedgerCategoryOptions(', 'function postpaidGroupKey('),
 block('function postpaidGroupKey(', 'function postpaidGroups('),
 block('function ledgerCashDelta(', 'function refreshLedgerPaymentMethods('),
 prod?block('function storedCreditMonth(', 'function currentCreditUsagePeriod('):block('function creditMonthFor(', 'function creditDueDate('),
 block('function buildLedgerEntry(', 'function saveLedgerEntry()')
].join('\n');
if(!prod){/* only older dev helper uses no explicit due-date lookup in newCreditMonth */}
run(code);
const results=[];
function check(label,code){try{run(code);results.push(true);console.log('PASS',label)}catch(e){results.push(false);console.error('FAIL',label,e);process.exitCode=1;}}
check('date-only calendar and separate summary',`
 renderLedger();testAssert($('ledgerCalendar').innerHTML.includes('data-ledger-day="2026-12-26"'));testAssert(!$('ledgerCalendar').innerHTML.includes('calendar-amount'));testAssert(!$('ledgerCalendar').innerHTML.includes('holiday-name'));testAssert($('ledgerInlineEntries').innerHTML.includes('data-group="income"'));testAssert($('ledgerInlineEntries').innerHTML.includes('data-group="expense"'));testAssert($('ledgerSheetPanel').hidden);
`);
check('open date sheet with ten blank rows',`
 ledgerSheetOpen=true;ledgerSheetDate='2026-12-12';let d1=currentLedgerDayDraft();testAssert(d1.rows.length===10);
`);
check('multi-date drafts retained and atomic create',`
 let a=d1.rows[0];Object.assign(a,{memo:'점심',payment:'p:debit:dc',category:'food',amount:'12000'});
 let b=d1.rows[1];Object.assign(b,{memo:'신용',payment:'p:credit:cc',category:'food',amount:'6000'});
 ledgerSheetDate='2026-12-13';let d2=currentLedgerDayDraft(),c=d2.rows[0];Object.assign(c,{memo:'이체 수입',type:'income',payment:'p:cash:bank',category:'food',amount:'20000'});
 let x=d2.rows[1];Object.assign(x,{memo:'후불',payment:'g:postpaid',category:'later',amount:'1300'});
 testAssert(ledgerSheetDirtyDates()===2);testAssert(state.ledgerEntries.length===0);testAssert(state.settings.balance===1000000);saveLedgerSheet();
 testAssert(state.ledgerEntries.length===4);testAssert(state.settings.balance===1008000);testAssert(state.ledgerEntries[1].creditBillingMonth===newCreditMonth('2026-12-12',state.paymentMethods[0]));testAssert(state.ledgerEntries[3].postpaidDueDate==='2027-01-07');testAssert(!ledgerSheetDirty());
`);
if(prod)check('production billing rule stays correct on 12th and 13th',`
 testAssert(newCreditMonth('2026-12-12',state.paymentMethods[0])==='2026-12');testAssert(newCreditMonth('2026-12-13',state.paymentMethods[0])==='2027-01');testAssert(state.ledgerEntries[1].creditBillingRuleVersion===2);
`);
check('editing across dates and staged delete',`
 ledgerSheetDate='2026-12-12';let da=currentLedgerDayDraft();da.rows[0].amount='15000';da.rows[0].memo='점심 수정';
 ledgerSheetDate='2026-12-13';let db=currentLedgerDayDraft(),inc=db.rows.find(r=>r.base?.type==='income');db.removed.push(inc.base);db.rows=db.rows.filter(r=>r!==inc);
 saveLedgerSheet();testAssert(state.settings.balance===985000);testAssert(state.ledgerEntries.length===3);testAssert(state.ledgerEntries[0].memo==='점심 수정');
`);
check('a bad row on a different date cancels the whole batch',`
 ledgerSheetDate='2026-12-14';let d3=currentLedgerDayDraft();Object.assign(d3.rows[0],{memo:'정상',payment:'g:debit',amount:'100'});ledgerSheetDate='2026-12-15';let d4=currentLedgerDayDraft();Object.assign(d4.rows[0],{memo:'오류',payment:'g:debit',amount:'0'});saveLedgerSheet();testAssert(state.ledgerEntries.length===3);testAssert(state.settings.balance===985000);testAssert(ledgerSheetDirtyDates()===2);
`);
answers.push(false);check('cancel close retains all date drafts',`testAssert(closeLedgerSheet(false)===false);testAssert(ledgerSheetDirtyDates()===2);testAssert(ledgerSheetOpen);`);
answers.push(true);check('confirm close clears all unsaved changes',`testAssert(closeLedgerSheet(false)===true);testAssert(!ledgerSheetOpen);testAssert(ledgerSheetDrafts.size===0);testAssert(state.ledgerEntries.length===3);`);
check('generic cash expense and bank transfer are immediate balance movements',`
 ledgerSheetOpen=true;ledgerSheetDate='2026-12-18';let cash=currentLedgerDayDraft();Object.assign(cash.rows[0],{memo:'현금',payment:'g:cash',amount:'500'});Object.assign(cash.rows[1],{memo:'계좌이체',payment:'g:account',amount:'600'});saveLedgerSheet();testAssert(state.settings.balance===983900);testAssert(state.ledgerEntries.at(-2).paymentMethodType==='cash');testAssert(state.ledgerEntries.at(-1).paymentMethodType==='account');
`);
check('insufficient balance rejects changes',`
 ledgerSheetDate='2026-12-19';let huge=currentLedgerDayDraft();Object.assign(huge.rows[0],{payment:'g:debit',amount:'1000000'});saveLedgerSheet();testAssert(state.ledgerEntries.length===5);testAssert(state.settings.balance===983900);ledgerSheetDrafts.clear();
`);
check('settled credit remains locked',`
 let e=state.ledgerEntries.find(e=>e.method==='credit');state.cardCreditPayments[e.creditBillingMonth]=[{id:'cc',entryIds:[e.id],amount:e.amount}];testAssert(ledgerSheetLocked(e));ledgerSheetDate=e.date;let locked=currentLedgerDayDraft();testAssert(!locked.rows.some(r=>r.base?.id===e.id));testAssert(sheetDerivedEntries(e.date).some(r=>r.id===e.id));ledgerSheetDrafts.clear();
`);
check('stale draft conflicts never overwrite updated transaction',`
 ledgerSheetDate='2026-12-12';let stale=currentLedgerDayDraft(),row=stale.rows.find(r=>r.base?.method==='debit');row.amount='17000';state.ledgerEntries[0].memo='다른 기기';saveLedgerSheet();testAssert(state.ledgerEntries[0].amount===15000);testAssert(state.ledgerEntries[0].memo==='다른 기기');ledgerSheetDrafts.clear();
`);
check('local save failure rolls back all data and keeps draft',`
 ledgerSheetDate='2026-12-22';let fail=currentLedgerDayDraft();Object.assign(fail.rows[0],{payment:'g:debit',amount:'500'});const oldSave=localStorage.setItem;localStorage.setItem=()=>{throw Error('disk')};saveLedgerSheet();localStorage.setItem=oldSave;testAssert(state.settings.balance===983900);testAssert(state.ledgerEntries.length===5);testAssert(ledgerSheetDirty());ledgerSheetDrafts.clear();
`);
check('automatic transaction metadata survives editing',`
 let auto={id:'auto:abc',date:'2026-12-23',type:'expense',method:'debit',amount:300,memo:'자동',paymentMethodId:'dc',paymentMethodName:'농협',paymentMethodType:'debit',categoryId:'food',categoryName:'식비',categoryRoot:'식비',extraMarker:'keep'};
 state.ledgerEntries.push(auto);state.settings.balance-=300;ledgerSheetDate=auto.date;let draft=currentLedgerDayDraft();draft.rows[0].memo='자동 수정';saveLedgerSheet();testAssert(state.ledgerEntries.at(-1).id==='auto:abc');testAssert(state.ledgerEntries.at(-1).extraMarker==='keep');testAssert(state.settings.balance===983600);
`);
console.log((prod?'Production':'Development')+': '+results.filter(Boolean).length+'/'+results.length+' passed');
if(process.exitCode)console.log('Alerts:',alerts);
