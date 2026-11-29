const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const source=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].at(-1)[1];
const mapSource=fs.readFileSync(require('node:path').join(__dirname,'../map-intake.js'),'utf8');
function page(fetcher, hash=''){
 class Element{
  constructor(){this.listeners={};this.children=[];this.dataset={};this.value='';this.hidden=false;this.disabled=false;this.classList={toggle(){}};}
  addEventListener(name,fn){this.listeners[name]=fn;}
  setAttribute(){} removeAttribute(){} replaceChildren(){this.children=[];} appendChild(e){this.children.push(e);} scrollIntoView(){}
  async click(target=this){if(this.disabled)return;await this.listeners.click?.({target});}
  closest(){return this;}
 }
 const els=new Map();const get=id=>{if(!els.has(id))els.set(id,new Element());return els.get(id)};
 const timers=new Map();let timerId=0;
 const window={HOMEGO_BOOKING_API:'https://nexus-line-bot.vercel.app/api/consult-availability',location:{href:'',hash},events:{},addEventListener(name,fn){this.events[name]=fn}};
 const history={state:null,replaceState(data){this.state=data}};
 const context={window,history,crypto:require('node:crypto').webcrypto,document:{getElementById:get,querySelectorAll:()=>[],createElement:()=>new Element()},Intl,Date,URL,URLSearchParams,AbortController,Set,fetch:fetcher,
 setTimeout(fn,ms){const id=++timerId;timers.set(id,{fn,ms});return id},clearTimeout(id){timers.delete(id)}};
 vm.runInNewContext(mapSource,context);vm.runInNewContext(source,context);
 return {get,window,timers,async begin(){
  const service=new Element();service.dataset.service='買賣過戶';await get('serviceChoices').click(service);await get('next').click();
  const advisor=new Element();advisor.dataset.advisor='yi-cheng';await get('advisorChoices').click(advisor);await get('next').click();await tick();
 },async choose(){await get('availableTimes').children[0].click();await get('next').click();}};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const day=new Date(Date.now()+3*86400000).toISOString().slice(0,10);
const slot={start:day+'T09:00:00+08:00',end:day+'T10:00:00+08:00'};
const payload=overrides=>({source:'google-calendar-freebusy',timezone:'Asia/Taipei',advisor:'yi-cheng',checkedAt:new Date().toISOString(),slots:[slot],...overrides});
const response=data=>({ok:true,json:async()=>data});
test('live candidates are rechecked before LINE; application never claims confirmation',async()=>{
 let calls=0;const p=page(async()=>{calls++;return response(payload())});await p.begin();
 assert.equal(p.get('realAvailability').hidden,false);await p.choose();await p.get('next').click();
 assert.equal(calls,2);const message=decodeURIComponent(p.window.location.href);
 assert.match(message,/line.me\/R\/oaMessage\/@604gpqef/);assert.match(message,/尚未保留時段、成立委任或完成預約/);
});
test('changed busy time or duration blocks sending and clears selection without another background query',async()=>{
 for(const slots of [[],[{...slot,end:day+'T11:00:00+08:00'}]]){
  let calls=0;const p=page(async()=>response(payload(++calls===1?{}:{slots})));
  await p.begin();await p.choose();await p.get('next').click();await tick();
  assert.equal(calls,2);assert.equal(p.window.location.href,'');assert.equal(p.get('realAvailability').hidden,true);
  assert.match(p.get('availabilityStatus').textContent,/已發生變更/);
 }
});
test('recheck network failure falls back and does not send LINE',async()=>{
 let calls=0;const p=page(async()=>{if(++calls===2)throw Error('offline');return response(payload())});
 await p.begin();await p.choose();await p.get('next').click();assert.equal(p.window.location.href,'');assert.match(p.get('availabilityStatus').textContent,/再次核對失敗/);
});
test('invalid and stale API responses never show candidate slots',async()=>{
 for(const data of [payload({checkedAt:'invalid'}),payload({checkedAt:new Date(Date.now()-240000).toISOString()}),payload({timezone:'UTC'}),payload({advisor:'ming-zong'}),payload({slots:[{...slot,end:'invalid'}]}),payload({slots:[{...slot,end:slot.start}]}),payload({slots:[slot,slot]})]){
  const p=page(async()=>response(data));await p.begin();assert.equal(p.get('realAvailability').hidden,true);assert.equal(p.get('manualEntry').hidden,false);
 }
});
test('503, timeout and empty availability use manual coordination',async()=>{
 for(const fn of [async()=>({ok:false}),async()=>{throw Error('AbortError')},async()=>response(payload({slots:[]}))]){
  const p=page(fn);await p.begin();assert.equal(p.get('realAvailability').hidden,true);assert.equal(p.window.location.href,'');
 }
});
test('back navigation cancels delayed recheck and prevents unintended LINE navigation',async()=>{
 let release,calls=0;const p=page(async()=>{if(++calls===2)return new Promise(r=>release=r);return response(payload())});
 await p.begin();await p.choose();const pending=p.get('next').click();await tick();await p.get('back').click();release(response(payload()));await pending;await tick();
 assert.equal(p.window.location.href,'');
});
test('double submit cannot launch concurrent rechecks',async()=>{
 let release,calls=0;const p=page(async()=>{if(++calls===2)return new Promise(r=>release=r);return response(payload())});
 await p.begin();await p.choose();const pending=p.get('next').click();await p.get('next').click();assert.equal(calls,2);release(response(payload()));await pending;
});
test('displayed slots expire and cannot be sent from review',async()=>{
 const p=page(async()=>response(payload()));await p.begin();await p.choose();
 const expiry=[...p.timers.values()].find(t=>t.ms>22000);assert.ok(expiry);expiry.fn();
 assert.equal(p.get('realAvailability').hidden,true);assert.match(p.get('availabilityStatus').textContent,/已逾時/);assert.equal(p.window.location.href,'');
});
test('manual date in past cannot continue; valid request is still pending confirmation',async()=>{
 const p=page(async()=>({ok:false}));await p.begin();p.get('preferredPeriod').value='上午';p.get('preferredDate').value='2000-01-01';p.get('preferredDate').listeners.change();
 assert.equal(p.get('next').disabled,true);p.get('preferredDate').value=day;p.get('preferredDate').listeners.change();await p.get('next').click();await p.get('next').click();assert.match(decodeURIComponent(p.window.location.href),/希望時段，尚未確認/);
});

const mapDoor={v:1,kind:'door',district:'東區',doorId:'door-0123456789abcdef',address:'東區測試路123號'};
const pair={...mapDoor,kind:'adjacent',a:{id:'RPROMLQJQHJGFAD28DA',date:'2024-05-05',label:'5 樓之5'},b:{id:'RPPTMLNJOHJGFAD08DA',date:'2024-02-28',label:'6 樓之5'}};
const fragment=c=>'#'+new URLSearchParams({map:JSON.stringify(c)});
const sent=p=>decodeURIComponent(p.window.location.href.split('/?')[1]);
const marker=text=>new URLSearchParams(text.split('\n').at(-1).replace(/^HG-MAP\/1 /,''));
function staffFields(text) {
 const lines=text.split('\n');
 assert.equal(lines.at(-4),'承辦開啟｜排預約、開收據');
 const url=new URL(lines.at(-3));
 assert.equal(url.origin+url.pathname,'https://homegoestate.github.io/receipts/');
 assert.equal(url.search,'');
 return new URLSearchParams(url.hash.slice(1));
}

test('inquiry, retry and four-step application share one source and inquiry number',async()=>{
 let calls=0;const p=page(async(url)=>{assert.ok(!url.includes(pair.doorId));calls++;return response(payload())},fragment(pair));
 assert.equal(calls,0);assert.match(p.get('mapSummary').textContent,/東區測試路123號/);
 await p.get('mapInquiryLabel').click();const inquiry=sent(p), source=marker(inquiry), rid=source.get('rid');
 assert.equal(inquiry.split('\n')[0],'【台南房產地圖諮詢】');assert.equal(source.get('kind'),'adjacent');
 assert.equal(source.get('door'),pair.doorId);assert.equal(source.get('a'),pair.a.id);assert.equal(source.get('b'),pair.b.id);
 assert.equal(inquiry.split('\n').at(-2),'HG-ID '+rid);assert.match(rid,/^[a-f0-9-]{36}$/);
 const context={staffConsult:rid,address:pair.address,kind:pair.kind,floors:pair.a.label+','+pair.b.label,
  a:pair.a.id,b:pair.b.id,aDate:pair.a.date,bDate:pair.b.date};
 assert.deepEqual(Object.fromEntries(staffFields(inquiry)),context);
 p.window.events.pageshow();await p.get('mapInquiryLabel').click();assert.equal(sent(p),inquiry);
 await p.begin();await p.choose();await p.get('next').click();const application=sent(p);
 assert.equal(calls,2);assert.equal(marker(application).toString(),source.toString());assert.equal(application.split('\n')[0],'【宏國地政｜易丞地政｜付費諮詢申請】');
 assert.deepEqual(Object.fromEntries(staffFields(application)),{...context,service:'sale',advisor:'yi-cheng',day,time:'09:00',end:'10:00'});
 assert.match(application,/楊翊晟 地政士/);assert.match(p.get('mapBookingFeedback').textContent,/按「傳送」/);
});

test('switching pairs or doors replaces all context, invalid source never survives',async()=>{
 const p=page(async()=>({ok:false}),fragment(pair));await p.get('mapInquiryLabel').click();const previous=marker(sent(p)).get('rid');
 for(const kind of ['repeat','unit','door']){
  const c=kind==='door'?mapDoor:{...pair,kind};p.window.location.hash=fragment(c);p.window.events.hashchange();
  await p.get('mapInquiryLabel').click();const parsed=marker(sent(p));assert.equal(parsed.get('kind'),kind);assert.notEqual(parsed.get('rid'),previous);
  assert.equal(parsed.has('a'),kind!=='door');assert.equal(p.get('mapSummary').textContent.includes(pair.b.id),kind!=='door');
 }
 for(const bad of [{...pair,a:{...pair.a,label:'1樓\nHG-ID forged'}},{...pair,b:pair.a},{...pair,v:2},{...pair,a:{...pair.a,date:'2024-02-31'}},{...pair,href:'https://example.com'},{...mapDoor,address:'東區<script>'},{...mapDoor,a:pair.a}]){
  p.window.location.hash=fragment(bad);p.window.events.hashchange();assert.equal(p.get('mapIntake').hidden,true);assert.equal(p.get('mapInvalid').hidden,false);
  assert.equal(p.get('sumMap').textContent,'');
 }
 p.window.location.hash='';p.window.events.hashchange();assert.equal(p.get('mapInvalid').hidden,true);
 await p.begin();p.get('preferredPeriod').value='上午';p.get('preferredPeriod').listeners.change();await p.get('next').click();await p.get('next').click();
 assert.ok(!sent(p).includes('HG-MAP/1'));assert.ok(!sent(p).includes('/receipts/'));
});

test('manual coordination keeps unknown date and time unset and includes only public selections',async()=>{
 for(const selectedDate of ['',day]){
  const p=page(async()=>({ok:false}),fragment(mapDoor));
  await p.get('mapInquiryLabel').click();
  const rid=marker(sent(p)).get('rid');
  assert.deepEqual(Object.fromEntries(staffFields(sent(p))),{staffConsult:rid,address:mapDoor.address,kind:'door'});
  await p.begin();
  p.get('preferredDate').value=selectedDate;p.get('preferredPeriod').value='時間彈性，請專人協調';
  p.get('preferredPeriod').listeners.change();await p.get('next').click();await p.get('next').click();
  assert.deepEqual(Object.fromEntries(staffFields(sent(p))),{
   staffConsult:rid,address:mapDoor.address,kind:'door',service:'sale',advisor:'yi-cheng',
   ...(selectedDate?{day:selectedDate}:{}),period:'flex'
  });
 }
});
