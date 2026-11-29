/* ---------- الحسابات: دخول وإدارة المستخدمين. تحل محل بعض دوال الملفات السابقة ---------- */
let TOKEN='',ME=null,UL=[],NEWU=null;
try{TOKEN=localStorage.getItem('abc_tok')||'';ME=JSON.parse(localStorage.getItem('abc_me')||'null')}catch(e){}
if(!TOKEN)ME=null;
const RN={admin:'إدارة',teacher:'معلم',student:'طالب',parent:'ولي أمر'};
MODS.admin[0]=['الحسابات','أنشئ حسابات المعلمين والطلاب وأولياء الأمور',2,'users'];
function setSession(t,u){
 TOKEN=t;ME=u;
 try{localStorage.setItem('abc_tok',t);localStorage.setItem('abc_me',JSON.stringify(u));localStorage.setItem('abc_code','1');localStorage.removeItem('abc_left')}catch(e){}
 S.role=u.role;save();
}
function logout(){
 TOKEN='';ME=null;EX=null;V='';
 try{localStorage.removeItem('abc_tok');localStorage.removeItem('abc_me')}catch(e){}
 S.role=null;save();render();
}
const AH=()=>({'content-type':'application/json','authorization':'Bearer '+TOKEN});
async function req(path,body,ms){
 const ac=new AbortController(),to=setTimeout(()=>ac.abort(),ms||30000);
 try{
  const r=await fetch(API+path,{method:body!==undefined?'POST':'GET',signal:ac.signal,headers:AH(),body:body!==undefined?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({}));
  if(r.status===401&&d.auth){toast('انتهت الجلسة، سجّل الدخول من جديد');logout();return null}
  return{ok:r.ok,s:r.status,d};
 }catch(e){toast(e.name==='AbortError'?'انتهت المهلة، أعد المحاولة':'تعذّر الاتصال، تأكد من الإنترنت');return null}
 finally{clearTimeout(to)}
}
async function postPub(path,body){
 try{const r=await fetch(API+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return{ok:r.ok,s:r.status,d:await r.json().catch(()=>({}))}}
 catch(e){toast('تعذّر الاتصال، تأكد من الإنترنت');return null}
}
/* دوال تُستبدل (تستعمل الآن الحساب بدل رمز المعلم) */
ai=async function(prompt,img){
 const r=await req('/',{prompt,image:img||null,mime:'image/jpeg'},90000);
 if(!r)return null;
 const d=r.d;
 if(r.s===429){setLeft(0);toast(d.error||'استهلكت تحضيراتك اليومية');return null}
 if(!r.ok||!d.text){toast('تعذّر التحضير: '+String(d.error||'لا يوجد رد').slice(0,120));return null}
 let p;try{p=JSON.parse(d.text.replace(/^```json|```$/g,'').trim())}catch(e){toast('جاء الرد بصيغة غير مفهومة، أعد المحاولة');return null}
 if(typeof d.left==='number')setLeft(d.left);
 return p;
};
api=async function(path,body){
 const r=await req(path,body);
 if(!r)return null;
 if(!r.ok){toast(r.d.error||'حدث خطأ');return null}
 return r.d;
};
sjson=async function(path,body){return api(path,body)};
/* التوجيه */
const _render0=render;
render=function(){
 if(!ME){if(V==='setup')viewSetup();else{V='';viewLogin()}return}
 if(ME.must_change){viewChange();return}
 S.role=ME.role;
 if(V==='users'&&ME.role==='admin'){viewUsers();return}
 _render0();
 const l=document.querySelector('button[data-role=""]');
 if(l)l.outerHTML='<button class="link" data-act="logout">تسجيل الخروج ('+esc(ME.name)+')</button>';
};
/* شاشات الدخول */
function viewLogin(){
 $('#app').innerHTML=`<section><h2>تسجيل الدخول</h2><p class="lead">أدخل الحساب الذي أنشأته لك الإدارة.</p>
 <label class="fld">اسم المستخدم<input id="lu" autocomplete="username" autocapitalize="none" dir="ltr"></label>
 <label class="fld">كلمة المرور<input id="lp" type="password" autocomplete="current-password" dir="ltr"></label>
 <button class="btn" id="lgo">دخول</button>
 <button class="link" data-act="setup">أول استخدام؟ إعداد المدرسة (للإدارة)</button></section>`;
}
function viewSetup(){
 $('#app').innerHTML=`<section><button class="link" data-act="back" style="margin:0 0 10px">→ رجوع</button>
 <h2>إعداد المدرسة</h2><p class="lead">تُنشئ هنا حساب الإدارة الأول، مرة واحدة فقط.</p>
 <label class="fld">رمز الإعداد (APP_CODE)<input id="sc" type="password" autocomplete="off" dir="ltr"></label>
 <label class="fld">اسمك الكامل<input id="sn" autocomplete="off" dir="auto"></label>
 <label class="fld">اسم المستخدم (إنجليزي)<input id="su" autocapitalize="none" autocomplete="off" dir="ltr"></label>
 <label class="fld">كلمة المرور (6 أحرف أو أكثر)<input id="sp" type="password" autocomplete="new-password" dir="ltr"></label>
 <button class="btn" id="sgo">إنشاء حساب الإدارة</button></section>`;
}
function viewChange(){
 $('#app').innerHTML=`<section><h2>تغيير كلمة المرور</h2><p class="lead">مرحبًا ${esc(ME.name)}. اختر كلمة مرور خاصة بك قبل المتابعة.</p>
 <label class="fld">كلمة المرور الحالية<input id="co" type="password" autocomplete="current-password" dir="ltr"></label>
 <label class="fld">كلمة المرور الجديدة (6 أحرف أو أكثر)<input id="cn" type="password" autocomplete="new-password" dir="ltr"></label>
 <label class="fld">أعد كتابتها<input id="cc" type="password" autocomplete="new-password" dir="ltr"></label>
 <button class="btn" id="cgo">حفظ ومتابعة</button>
 <button class="link" data-act="logout">تسجيل الخروج</button></section>`;
}
async function doLogin(){
 const username=$('#lu').value.trim(),password=$('#lp').value;
 if(!username||!password){toast('أدخل اسم المستخدم وكلمة المرور');return}
 const b=$('#lgo');b.disabled=true;
 const r=await postPub('/auth/login',{username,password});
 b.disabled=false;
 if(!r)return;
 if(!r.ok){toast(r.d.error||'تعذّر الدخول');return}
 setSession(r.d.token,r.d.user);V='';render();
}
async function doSetup(){
 const b=$('#sgo');b.disabled=true;
 const r=await postPub('/auth/setup',{code:$('#sc').value.trim(),name:$('#sn').value.trim(),username:$('#su').value.trim(),password:$('#sp').value});
 b.disabled=false;
 if(!r)return;
 if(!r.ok){toast(r.d.error||'تعذّر الإعداد');return}
 setSession(r.d.token,r.d.user);V='';toast('تم إعداد المدرسة');render();
}
async function doChange(){
 const o=$('#co').value,n=$('#cn').value,c=$('#cc').value;
 if(n.length<6){toast('كلمة المرور الجديدة 6 أحرف أو أكثر');return}
 if(n!==c){toast('كلمتا المرور غير متطابقتين');return}
 const d=await api('/auth/change',{old:o,password:n});
 if(!d)return;
 ME=Object.assign({},ME,{must_change:0});
 try{localStorage.setItem('abc_me',JSON.stringify(ME))}catch(e){}
 toast('تم تغيير كلمة المرور');V='';render();
}
/* إدارة الحسابات */
function genPass(){
 const cs='abcdefghjkmnpqrstuvwxyz23456789',a=new Uint8Array(8);crypto.getRandomValues(a);
 return Array.from(a,x=>cs[x%cs.length]).join('');
}
function viewUsers(){
 $('#app').innerHTML=`<section><button class="link" data-view="" style="margin:0 0 10px">→ رجوع</button>
 <h2>الحسابات</h2><p class="lead">أنشئ حسابات المعلمين والطلاب وأولياء الأمور.</p>
 <div id="nu"></div>
 <h3>حساب جديد</h3>
 <label class="fld">النوع<select id="ur"><option value="student">طالب</option><option value="teacher">معلم</option><option value="parent">ولي أمر</option><option value="admin">إدارة</option></select></label>
 <label class="fld">الاسم الكامل<input id="un" autocomplete="off" dir="auto"></label>
 <label class="fld">اسم المستخدم (إنجليزي)<input id="uu" dir="ltr" autocapitalize="none" autocomplete="off" placeholder="مثال: ahmed.ali"></label>
 <label class="fld">كلمة مرور مؤقتة<input id="up" dir="ltr" autocomplete="off"></label>
 <button class="btn b2" data-act="gen" style="margin-top:-8px">🎲 توليد كلمة مرور</button>
 <label class="fld" id="usw">الصف<select id="us">${STAGES.map((s,i)=>`<option value="${i}">${s}</option>`).join('')}</select></label>
 <label class="fld">رقم الهاتف (اختياري)<input id="uph" type="tel" dir="ltr"></label>
 <button class="btn" id="umk">إنشاء الحساب</button>
 <h3>الحسابات (<span id="uc">0</span>)</h3>
 <label class="fld">تصفية<select id="uf"><option value="">الكل</option><option value="student">الطلاب</option><option value="teacher">المعلمون</option><option value="parent">أولياء الأمور</option><option value="admin">الإدارة</option></select></label>
 <div class="list" id="ul"><p class="mu">جارٍ التحميل…</p></div>
 <h3>ربط ولي أمر بطالب</h3>
 <label class="fld">ولي الأمر<select id="lpar"></select></label>
 <label class="fld">الطالب<select id="lstu"></select></label>
 <div class="two"><button class="btn b2" data-act="link">ربط</button><button class="btn b2" data-act="unlink">فك الربط</button></div></section>`;
 loadUsers();
}
async function loadUsers(){
 const d=await api('/admin/users');
 if(!d)return;
 UL=d.users;listUsers();fillLink();
}
function listUsers(){
 const f=($('#uf')||{}).value||'',a=UL.filter(u=>!f||u.role===f);
 $('#uc').textContent=a.length;
 $('#ul').innerHTML=a.length?a.map(u=>`<div class="row st" style="flex-wrap:wrap"><span class="bd ${u.active?'':'bad'}">${esc((u.name||'؟')[0])}</span><span class="tx"><strong dir="auto">${esc(u.name)}</strong><small dir="auto">${RN[u.role]||''} · ${esc(u.username)}${u.role==='student'&&u.stage!=null?' · '+esc(STAGES[u.stage]||''):''}${u.active?'':' · معطّل'}${u.must_change?' · لم يغيّر كلمته':''}</small>${u.children&&u.children.length?`<small dir="auto">الأبناء: ${u.children.map(c=>esc(c.name)).join('، ')}</small>`:''}</span><button class="del" style="font-size:14px;color:var(--ink)" data-act="reset" data-id="${u.id}">كلمة جديدة</button><button class="del" style="font-size:14px" data-act="tog" data-id="${u.id}" data-on="${u.active?0:1}">${u.active?'تعطيل':'تفعيل'}</button></div>`).join(''):'<p class="mu">لا توجد حسابات.</p>';
}
function fillLink(){
 const o=r=>UL.filter(u=>u.role===r&&u.active).map(u=>`<option value="${u.id}">${esc(u.name)} (${esc(u.username)})</option>`).join('');
 $('#lpar').innerHTML=o('parent')||'<option value="">لا يوجد أولياء أمور</option>';
 $('#lstu').innerHTML=o('student')||'<option value="">لا يوجد طلاب</option>';
}
function credCard(u,pw,title){
 NEWU={u,pw,n:u.name};
 $('#nu').innerHTML=`<div class="card"><p class="mu">${title}</p><p dir="ltr" style="text-align:start;margin:0 0 10px"><b>${esc(u.username)}</b><br><b>${esc(pw)}</b></p><button class="btn b2" data-act="shareu" style="margin:0">📤 مشاركة البيانات</button></div>`;
 $('#nu').scrollIntoView({behavior:'smooth'});
}
async function mkUser(){
 const role=$('#ur').value;
 const b={role,name:$('#un').value.trim(),username:$('#uu').value.trim(),password:$('#up').value,stage:role==='student'?+$('#us').value:null,phone:$('#uph').value.trim()};
 if(!b.name||!b.username||!b.password){toast('أكمل الاسم واسم المستخدم وكلمة المرور');return}
 const d=await api('/admin/user',b);
 if(!d)return;
 credCard(d.user,b.password,'تم إنشاء الحساب. سلّم هذه البيانات لصاحبه:');
 ['un','uu','up','uph'].forEach(i=>$('#'+i).value='');
 loadUsers();
}
async function resetUser(id){
 const u=UL.find(x=>x.id===id);if(!u||!confirm('إنشاء كلمة مرور جديدة لـ'+u.name+'؟'))return;
 const pw=genPass(),d=await api('/admin/reset',{id,password:pw});
 if(!d)return;
 credCard(u,pw,'كلمة المرور الجديدة (سيُطلب منه تغييرها عند الدخول):');loadUsers();
}
async function togUser(id,on){
 const u=UL.find(x=>x.id===id);if(!u||!confirm((on?'تفعيل ':'تعطيل ')+u.name+'؟'))return;
 const d=await api('/admin/active',{id,active:on});
 if(d)loadUsers();
}
async function linkUsers(on){
 const parent=$('#lpar').value,student=$('#lstu').value;
 if(!parent||!student){toast('اختر ولي أمر وطالبًا');return}
 const d=await api('/admin/link',{parent,student,on});
 if(d){toast(on?'تم الربط':'تم فك الربط');loadUsers()}
}
function shareNew(){
 if(!NEWU)return;
 share('تطبيق مدرسة ABC\nالاسم: '+NEWU.n+'\nاسم المستخدم: '+NEWU.u.username+'\nكلمة المرور المؤقتة: '+NEWU.pw+'\n(سيُطلب منك تغييرها عند أول دخول)','بيانات الحساب');
}
/* دخول الطالب إلى الامتحان بحسابه */
viewJoin=function(){
 const sv=loadEx();
 $('#app').innerHTML=`<section><button class="link" data-view="" style="margin:0 0 10px">→ رجوع</button>
 <h2>دخول الامتحان</h2>
 <div class="tip"><b>🛡️ قواعد الامتحان</b><br>• كل خروج من التطبيق يُسجَّل، وقد يُنهي امتحانك.<br>• النسخ واللصق ممنوع.<br>• ترتيب أسئلتك يختلف عن زملائك.<br>• الوقت يبدأ لحظة الدخول ويحسبه الخادم.<br>• يُنصح بتفعيل وضع «عدم الإزعاج» قبل البدء.</div>
 ${sv?'<p class="mu">لديك امتحان غير مكتمل، أدخل رمزه لمتابعته.</p>':''}
 <label class="fld">رمز الامتحان<input id="xc" inputmode="numeric" maxlength="6" dir="ltr" value="${sv?esc(sv.code):''}"></label>
 <p class="mu">ستدخل باسم حسابك: ${esc(ME.name)}</p>
 <button class="btn" id="xgo">ابدأ الامتحان</button></section>`;
};
joinExam=async function(){
 const code=$('#xc').value.trim();
 if(!/^\d{6}$/.test(code)){toast('أدخل رمزًا من 6 أرقام');return}
 const b=$('#xgo');b.disabled=true;
 const d=await sjson('/exam/join',{code});
 b.disabled=false;
 if(!d)return;
 EX={code,name:d.name,attemptId:d.attemptId,exam:d.exam,s:d.exam.settings||{},plan:buildPlan(d.exam,d.seed),qi:0,ans:{},ms:{},exits:[],away:0,paste:0,endAt:Date.now()+d.leftMs,hid:0,qt:0,done:false,sub:false,tc:0,reason:''};
 const sv=loadEx();
 if(sv&&sv.code===code&&sv.attemptId===d.attemptId){
  Object.assign(EX,{ans:sv.ans||{},ms:sv.ms||{},exits:sv.exits||[],away:sv.away||0,paste:sv.paste||0,qi:Math.min(sv.qi||0,EX.plan.length-1)});
  const gap=Date.now()-(sv.seen||Date.now());
  if(gap>8000){EX.exits.push(gap);EX.away+=gap}
 }
 V='run';EX.iv=setInterval(tick,1000);resumeTime();persist();viewExam();
 const m=EX.s.maxExits;
 if(d.leftMs<=0)submitExam('time');
 else if(m&&EX.exits.length>m)submitExam('exits');
};
/* أحداث الحسابات (تُنفَّذ قبل main.js) */
const ACT={
 lgo:doLogin,sgo:doSetup,cgo:doChange,umk:mkUser,
 setup:()=>{V='setup';render()},back:()=>{V='';render()},
 logout:()=>{if(confirm('تسجيل الخروج؟'))logout()},
 gen:()=>{$('#up').value=genPass()},
 reset:x=>resetUser(x.dataset.id),tog:x=>togUser(x.dataset.id,x.dataset.on==='1'),
 link:()=>linkUsers(true),unlink:()=>linkUsers(false),shareu:()=>shareNew()
};
document.addEventListener('click',e=>{
 const x=e.target.closest('[data-act],#lgo,#sgo,#cgo,#umk');
 if(!x)return;
 const h=ACT[x.dataset.act||x.id];
 if(!h)return;
 e.stopImmediatePropagation();h(x);
});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='lp')doLogin()});
document.addEventListener('change',e=>{
 if(e.target.id==='ur')$('#usw').hidden=e.target.value!=='student';
 if(e.target.id==='uf')listUsers();
});
