/* ---------- المدرسة: الإعلانات والتقارير واستيراد الطلاب وتعديل الحسابات ---------- */
MODS.teacher.push(['الإعلانات','أعلن للطلاب وأولياء الأمور',8,'ann']);
MODS.student.push(['الإعلانات','أخبار مدرستك وصفك',8,'ann']);
MODS.parent.push(['الإعلانات','أخبار المدرسة وصف ابنك',8,'ann']);
MODS.admin.push(['الإعلانات','أعلن للمدرسة كلها أو لصف',8,'ann'],['التقارير','نظرة شاملة على المدرسة',8,'rep'],['استيراد الطلاب','أنشئ حسابات صف كامل دفعة واحدة',8,'bulk']);
let BULK=null;
const fdate=ts=>new Date(ts+7200000).toISOString().slice(0,10);
const _render3=render;
render=function(){
 if(ME&&!ME.must_change){
  if(V==='ann'){viewAnn();return}
  if(V==='rep'&&ME.role==='admin'){viewRep();return}
  if(V==='bulk'&&ME.role==='admin'){viewBulk();return}
 }
 _render3();
 if(ME&&!ME.must_change&&V===''&&ME.role==='student'&&ME.stage!=null){
  const a=$('#app');
  if(a&&typeof a.innerHTML==='string')a.innerHTML=a.innerHTML.replace(/<label class="fld">المرحلة الدراسية[\s\S]*?<\/label>/,'<p class="mu">صفك: '+esc(STAGES[ME.stage]||'')+'</p>');
 }
};
/* الإعلانات */
function viewAnn(){
 const st=ME.role==='admin'||ME.role==='teacher';
 $('#app').innerHTML=`<section><button class="link" data-view="" style="margin:0 0 10px">→ رجوع</button><h2>الإعلانات</h2>
 ${st?`<h3>إعلان جديد</h3><label class="fld">العنوان<input id="ant" dir="auto" autocomplete="off"></label><label class="fld">النص<textarea id="anb" rows="3" dir="auto"></textarea></label><label class="fld">الموجّه إلى<select id="ans"><option value="">كل المدرسة</option>${STAGES.map((s,i)=>`<option value="${i}">${s}</option>`).join('')}</select></label><button class="btn" data-act="apost">نشر الإعلان</button>`:''}
 <h3>آخر الإعلانات</h3><div class="list" id="anl"><p class="mu">جارٍ التحميل…</p></div></section>`;
 loadAnn();
}
async function loadAnn(){
 const d=await api('/ann');
 if(!d)return;
 const st=ME.role==='admin'||ME.role==='teacher';
 $('#anl').innerHTML=d.list.length?d.list.map(a=>`<div class="card" style="margin:0"><h4 style="margin:0 0 4px;color:var(--ink)" dir="auto">${esc(a.title)}</h4><p dir="auto" style="margin:0 0 6px;white-space:pre-wrap">${esc(a.body)}</p><p class="mu" style="margin:0" dir="auto">${esc(a.author||'')} · ${a.stage==null?'كل المدرسة':esc(STAGES[a.stage]||'')} · ${fdate(a.ts)}</p>${st?`<button class="del" style="font-size:14px;padding:4px 0" data-act="adel" data-id="${a.id}">حذف</button>`:''}</div>`).join(''):'<p class="mu">لا توجد إعلانات حاليًا.</p>';
}
async function postAnn(){
 const title=$('#ant').value.trim(),body=$('#anb').value.trim(),stage=$('#ans').value;
 if(title.length<2||!body){toast('اكتب عنوانًا ونصًا للإعلان');return}
 const d=await api('/ann/post',{title,body,stage:stage===''?null:+stage});
 if(d){$('#ant').value='';$('#anb').value='';toast('تم نشر الإعلان');loadAnn()}
}
async function delAnn(id){
 if(!confirm('حذف هذا الإعلان؟'))return;
 const d=await api('/ann/del',{id});
 if(d)loadAnn();
}
/* التقارير (للإدارة) */
function viewRep(){
 $('#app').innerHTML='<section><button class="link" data-view="" style="margin:0 0 10px">→ رجوع</button><h2>تقارير المدرسة</h2><div id="rp"><p class="lead">جارٍ التحميل…</p></div></section>';
 loadRep();
}
async function loadRep(){
 const d=await api('/report');
 if(!d)return;
 const cnt=r=>{const x=d.users.find(u=>u.role===r);return x?x.c:0};
 const grp=(rows)=>{const m={};rows.forEach(x=>{const k=x.stage==null?'-':x.stage;(m[k]=m[k]||{p:0,a:0,l:0,e:0})[x.status]=x.c});return m};
 const at=grp(d.attToday),keys=Object.keys(at).sort((a,b)=>a-b);
 const tot7=d.att7.reduce((s,x)=>s+x.c,0),ok7=d.att7.filter(x=>x.status!=='a').reduce((s,x)=>s+x.c,0);
 const bar=v=>`<div class="bar" style="margin:4px 0"><i style="width:${Math.max(0,Math.min(100,v))}%"></i></div>`;
 $('#rp').innerHTML=`<div><span class="stat">طلاب <b>${cnt('student')}</b></span><span class="stat">معلمون <b>${cnt('teacher')}</b></span><span class="stat">أولياء أمور <b>${cnt('parent')}</b></span></div>
 <h3>حضور اليوم</h3>${keys.length?keys.map(k=>{const r=at[k],t=r.p+r.a+r.l+r.e;return `<div class="row st" style="flex-wrap:wrap"><span class="tx"><strong>${esc(STAGES[k]||'بدون صف')}</strong><small>حاضر ${r.p} · غائب ${r.a} · متأخر ${r.l} · بعذر ${r.e}</small></span><div style="width:100%">${bar(t?Math.round((t-r.a)/t*100):0)}</div></div>`}).join('<div style="height:8px"></div>'):'<p class="mu">لم يُسجَّل حضور اليوم بعد.</p>'}
 ${tot7?`<p class="mu">نسبة الحضور آخر 7 أيام: <b>${Math.round(ok7/tot7*100)}%</b></p>`:''}
 <h3>متوسط الدرجات (آخر 90 يومًا)</h3>${d.grades.length?d.grades.map(g=>`<div class="row st" style="flex-wrap:wrap"><span class="tx"><strong>${esc(STAGES[g.stage]||'بدون صف')}</strong><small>${Math.round(g.avg)}% · ${g.n} درجة</small></span><div style="width:100%">${bar(Math.round(g.avg))}</div></div>`).join('<div style="height:8px"></div>'):'<p class="mu">لا توجد درجات بعد.</p>'}
 <h3>الأوائل في الألعاب</h3>${d.top&&d.top.length?`<div class="list">${d.top.map((t,i)=>`<div class="row st"><span class="bd">${i+1}</span><span class="tx"><strong dir="auto">${esc(t.name)}</strong><small>${esc(STAGES[t.stage]||'')} · ${t.pts} نقطة</small></span></div>`).join('')}</div>`:'<p class="mu">لا توجد نقاط بعد.</p>'}
 <h3>ملخص</h3><div>${d.lessons!=null?`<span class="stat">دروس منشورة <b>${d.lessons}</b></span>`:''}${d.alerts!=null?`<span class="stat">طلاب بتنبيهات <b>${d.alerts}</b></span>`:''}</div>
 ${d.alerts?'<button class="btn b2" data-view="alerts" style="margin-top:8px">⚠️ عرض الإنذار المبكر</button>':''}`;
}
/* استيراد طلاب صف كامل */
function viewBulk(){
 $('#app').innerHTML=`<section><button class="link" data-view="" style="margin:0 0 10px">→ رجوع</button><h2>استيراد الطلاب</h2><p class="lead">اكتب أسماء طلاب صف واحد، اسمًا في كل سطر (حتى 60). يُنشأ لكل طالب حساب باسم مستخدم وكلمة مرور مؤقتة، وتُسلَّم له، وسيُطلب منه تغييرها عند أول دخول.</p>
 <label class="fld">الصف<select id="bls">${stOpts(0)}</select></label>
 <label class="fld">الأسماء<textarea id="bln" rows="8" dir="auto" placeholder="سارة أحمد&#10;عمر علي&#10;ليلى محمد"></textarea></label>
 <button class="btn" data-act="bgo">إنشاء الحسابات</button><p class="mu" id="blp"></p><div id="blr"></div></section>`;
}
async function runBulk(){
 const names=($('#bln').value||'').split('\n').map(s=>s.trim()).filter(Boolean).slice(0,60);
 if(!names.length){toast('اكتب أسماء الطلاب، اسمًا في كل سطر');return}
 const stage=+$('#bls').value,b=$('[data-act="bgo"]'),pg=$('#blp');
 if(b)b.disabled=true;
 const d0=await api('/admin/users');
 if(!d0){if(b)b.disabled=false;return}
 const prefix='st'+(stage+1)+'-';let seq=1;
 d0.users.forEach(u=>{if(u.username.startsWith(prefix)){const k=parseInt(u.username.slice(prefix.length),10);if(k>=seq)seq=k+1}});
 const rows=[];let fail=0;
 for(let i=0;i<names.length;i++){
  pg.textContent='جارٍ إنشاء الحسابات… '+(i+1)+' من '+names.length;
  const username=prefix+String(seq++).padStart(3,'0'),pw=genPass();
  const d=await api('/admin/user',{role:'student',name:names[i],username,password:pw,stage});
  if(d)rows.push({n:names[i],u:username,p:pw});else{fail++;seq--}
 }
 if(b)b.disabled=false;
 BULK={stage,rows};
 pg.textContent='تم إنشاء '+rows.length+' حسابًا'+(fail?' وفشل '+fail:'')+'.';
 $('#blr').innerHTML=rows.length?`<div class="card"><p class="mu">سلّم كل طالب بياناته. احفظها الآن، فكلمات المرور لا تُعرض مرة أخرى.</p>${rows.map(r=>`<p dir="auto" style="margin:0 0 6px"><b>${esc(r.n)}</b><br><span dir="ltr" style="display:inline-block">${esc(r.u)} &nbsp; ${esc(r.p)}</span></p>`).join('')}<button class="btn b2" data-act="bshare" style="margin:8px 0 0">📤 نسخ / مشاركة القائمة</button></div>`:'';
}
function shareBulk(){
 if(!BULK)return;
 share('حسابات طلاب '+STAGES[BULK.stage]+'\n'+BULK.rows.map(r=>r.n+' | '+r.u+' | '+r.p).join('\n')+'\n(سيُطلب من كل طالب تغيير كلمة المرور عند أول دخول)','حسابات الطلاب');
}
/* تعديل حساب */
const _lu=listUsers;
listUsers=function(){
 _lu();
 const ul=$('#ul');
 if(ul&&typeof ul.innerHTML==='string')ul.innerHTML=ul.innerHTML.replace(/(data-act="reset" data-id="([^"]+)">كلمة جديدة<\/button>)/g,'$1<button class="del" style="font-size:14px;color:var(--ink)" data-act="uedit" data-id="$2">تعديل</button>');
};
function editUser(id){
 const u=UL.find(x=>x.id===id);if(!u)return;
 $('#nu').innerHTML=`<div class="card"><h4 style="margin-top:0">تعديل: ${esc(u.name)}</h4><label class="fld">الاسم<input id="en" value="${esc(u.name)}" dir="auto"></label>${u.role==='student'?`<label class="fld">الصف<select id="es2">${stOpts(u.stage==null?0:u.stage)}</select></label>`:''}<label class="fld">الهاتف<input id="eph" value="${esc(u.phone||'')}" dir="ltr"></label><button class="btn" data-act="usave" data-id="${esc(id)}" style="margin:0">حفظ</button></div>`;
 $('#nu').scrollIntoView({behavior:'smooth'});
}
async function saveUser(id){
 const u=UL.find(x=>x.id===id);if(!u)return;
 const b={id,name:$('#en').value.trim(),phone:$('#eph').value.trim()};
 if(u.role==='student')b.stage=+$('#es2').value;
 const d=await api('/admin/edit',b);
 if(d){toast('تم حفظ التعديل');$('#nu').innerHTML='';loadUsers()}
}
/* الأحداث */
const ACT4={apost:postAnn,adel:x=>delAnn(x.dataset.id),bgo:runBulk,bshare:shareBulk,uedit:x=>editUser(x.dataset.id),usave:x=>saveUser(x.dataset.id)};
document.addEventListener('click',e=>{
 const x=e.target.closest('[data-act]');
 if(!x)return;
 const h=ACT4[x.dataset.act];
 if(!h)return;
 e.stopImmediatePropagation();h(x);
});
