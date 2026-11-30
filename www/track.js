/* ---------- المتابعة: الحضور والدرجات وملف الطالب والإنذار المبكر ---------- */
MODS.teacher[2]=['متابعة الطلاب','الحضور والدرجات وملفات الطلاب والإنذار المبكر',5,'track'];
MODS.admin[1]=['الحضور','تسجيل حضور وغياب الطلاب',5,'att'];
MODS.admin[2]=['الإنذار المبكر','الطلاب الذين يحتاجون متابعة',5,'alerts'];
MODS.student[3]=['تقدّمي','حضورك ودرجاتك ومستواك',5,'me'];
MODS.parent[0]=['مستوى ابني','الحضور والدرجات والتنبيهات',5,'kids'];
MODS.parent[1]=['الحضور والغياب','سجل حضور ابنك ودرجاته',5,'kids'];
if(document.head&&document.createElement){
 const st=document.createElement('style');
 st.textContent='.chips{display:flex;flex-wrap:wrap;width:100%}.chp{border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:99px;padding:6px 14px;font:14px inherit;font-family:inherit;margin:3px;cursor:pointer}.chp.on.p{background:var(--g);color:#fff;border-color:var(--g)}.chp.on.a{background:var(--r);color:#fff;border-color:var(--r)}.chp.on.l{background:var(--a);color:#1a1200;border-color:var(--a)}.chp.on.e{background:var(--n);color:#fff;border-color:var(--n)}.br{fill:var(--g)}.br.mid{fill:var(--a)}.br.lo{fill:var(--r)}.bt{fill:var(--ink);font-size:10px;text-anchor:middle}.axl{stroke:var(--line);stroke-width:1}.cht{width:100%;height:auto;display:block}';
 document.head.appendChild(st);
}
const ST=[['p','حاضر'],['a','غائب'],['l','متأخر'],['e','بعذر']];
let TR={stage:0,day:'',rows:[],rec:false},PF={id:'',back:''};
const stOpts=i=>STAGES.map((s,k)=>`<option value="${k}"${k===i?' selected':''}>${s}</option>`).join('');
const bk=()=>ME.role==='admin'?'':'track';
const dago=n=>new Date(Date.now()+7200000-n*864e5).toISOString().slice(0,10);
const _render1=render;
render=function(){
 if(ME&&!ME.must_change){
  const t=ME.role==='teacher'||ME.role==='admin';
  if(t){
   if(V==='track'){viewTrack();return}
   if(V==='att'){viewAtt();return}
   if(V==='grd'){viewGrd();return}
   if(V==='alerts'){viewAlerts();return}
   if(V==='stu'){viewStu();return}
  }
  if(V==='pf'&&PF.id){viewPf();return}
  if(V==='me'&&ME.role==='student'){PF={id:ME.id,back:''};V='pf';viewPf();return}
  if(V==='kids'&&ME.role==='parent'){viewKids();return}
 }
 _render1();
};
function viewTrack(){
 const row=(v,i,t,s)=>`<button class="row" data-view="${v}"><span class="bd">${i}</span><span class="tx"><strong>${t}</strong><small>${s}</small></span></button>`;
 $('#app').innerHTML=`<section><button class="link" data-view="" style="margin:0 0 10px">→ رجوع</button><h2>متابعة الطلاب</h2><p class="lead">بيانات كل طالب مرتبطة بحسابه، وتظهر لوليّ أمره تلقائيًا.</p><div class="list">${row('att','✅','تسجيل الحضور','حاضر وغائب ومتأخر لكل يوم')}${row('grd','📝','إضافة درجة','اختبارات وواجبات ومشاركة')}${row('stu','👤','ملفات الطلاب','الحضور والدرجات والتنبيهات لكل طالب')}${row('alerts','⚠️','الإنذار المبكر','الطلاب الذين يحتاجون متابعة')}</div></section>`;
}
/* الحضور */
function viewAtt(){
 if(!TR.day)TR.day=today();
 $('#app').innerHTML=`<section><button class="link" data-view="${bk()}" style="margin:0 0 10px">→ رجوع</button><h2>الحضور والغياب</h2>
 <label class="fld">الصف<select id="as">${stOpts(TR.stage)}</select></label>
 <label class="fld">التاريخ<input id="ad" type="date" value="${TR.day}" dir="ltr"></label>
 <div id="am"><p class="mu">جارٍ التحميل…</p></div></section>`;
 loadAtt();
}
async function loadAtt(){
 const d=await api('/att?day='+encodeURIComponent(TR.day)+'&stage='+TR.stage);
 if(!d)return;
 TR.rows=d.students.map(s=>({id:s.id,name:s.name,s:s.status||'p'}));
 TR.rec=d.students.some(s=>s.status);
 drawAtt();
}
function drawAtt(){
 const box=$('#am');if(!box)return;
 if(!TR.rows.length){box.innerHTML='<p class="mu">لا يوجد طلاب في هذا الصف. أنشئ حسابات الطلاب من «الحسابات».</p>';return}
 const c=k=>TR.rows.filter(r=>r.s===k).length;
 box.innerHTML=`${TR.rec?'<p class="mu">سُجّل حضور هذا اليوم من قبل. يمكنك تعديله.</p>':''}
 <div><span class="stat">حاضر <b>${c('p')}</b></span><span class="stat">غائب <b>${c('a')}</b></span><span class="stat">متأخر <b>${c('l')}</b></span><span class="stat">بعذر <b>${c('e')}</b></span></div>
 <button class="btn b2" data-act="allp" style="margin-top:0">الكل حاضر</button>
 <div class="list">${TR.rows.map(r=>`<div class="row st" style="flex-wrap:wrap"><span class="bd">${esc(r.name[0]||'؟')}</span><span class="tx"><strong dir="auto">${esc(r.name)}</strong></span><div class="chips">${ST.map(([k,l])=>`<button class="chp${r.s===k?' on '+k:''}" data-act="mk" data-id="${r.id}" data-s="${k}">${l}</button>`).join('')}</div></div>`).join('')}</div>
 <button class="btn" data-act="asave" style="margin-top:14px">💾 حفظ الحضور</button>`;
}
async function saveAtt(){
 const d=await api('/att',{day:TR.day,marks:TR.rows.map(r=>({id:r.id,s:r.s}))});
 if(d){TR.rec=true;toast('تم حفظ حضور '+d.saved+' طالبًا');drawAtt()}
}
/* الدرجات */
function viewGrd(){
 $('#app').innerHTML=`<section><button class="link" data-view="${bk()}" style="margin:0 0 10px">→ رجوع</button><h2>إضافة درجة</h2>
 <label class="fld">الصف<select id="gst">${stOpts(TR.stage)}</select></label>
 <label class="fld">الطالب<select id="gs"><option value="">جارٍ التحميل…</option></select></label>
 <label class="fld">المادة<select id="gsb">${SUBJ.map((s,i)=>`<option value="${i}">${s[0]} — ${s[1]}</option>`).join('')}</select></label>
 <label class="fld">العنوان<input id="gtl" placeholder="مثال: اختبار شهري" dir="auto"></label>
 <div class="two"><label class="fld">الدرجة<input id="gsc" type="number" step="0.5" min="0" dir="ltr"></label><label class="fld">من<input id="gmx" type="number" min="1" value="10" dir="ltr"></label></div>
 <label class="fld">التاريخ<input id="gdy" type="date" value="${today()}" dir="ltr"></label>
 <button class="btn" data-act="gadd">إضافة الدرجة</button></section>`;
 loadGs();
}
async function loadGs(){
 const d=await api('/roster?stage='+$('#gst').value);
 if(!d)return;
 $('#gs').innerHTML=d.students.length?d.students.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join(''):'<option value="">لا يوجد طلاب في هذا الصف</option>';
}
async function addGrade(){
 const b={student:$('#gs').value,subject:+$('#gsb').value,title:$('#gtl').value.trim(),score:$('#gsc').value,max:$('#gmx').value,day:$('#gdy').value};
 if(!b.student){toast('اختر طالبًا');return}
 if(!b.title||b.score===''||!b.max){toast('أكمل العنوان والدرجة والدرجة العظمى');return}
 const d=await api('/grade',b);
 if(d){toast('تمت إضافة الدرجة');$('#gsc').value=''}
}
async function delGrade(id){
 if(!confirm('حذف هذه الدرجة؟'))return;
 const d=await api('/grade/del',{id});
 if(d)loadPf();
}
/* ملفات الطلاب والإنذار المبكر */
function viewStu(){
 $('#app').innerHTML=`<section><button class="link" data-view="${bk()}" style="margin:0 0 10px">→ رجوع</button><h2>ملفات الطلاب</h2>
 <label class="fld">الصف<select id="ss">${stOpts(TR.stage)}</select></label><div class="list" id="sl"><p class="mu">جارٍ التحميل…</p></div></section>`;
 loadStu();
}
async function loadStu(){
 const d=await api('/roster?stage='+$('#ss').value);
 if(!d)return;
 $('#sl').innerHTML=d.students.length?d.students.map(s=>`<button class="row" data-act="open" data-id="${s.id}" data-back="stu"><span class="bd">${esc(s.name[0]||'؟')}</span><span class="tx"><strong dir="auto">${esc(s.name)}</strong></span></button>`).join(''):'<p class="mu">لا يوجد طلاب في هذا الصف.</p>';
}
function viewAlerts(){
 $('#app').innerHTML=`<section><button class="link" data-view="${bk()}" style="margin:0 0 10px">→ رجوع</button><h2>الإنذار المبكر</h2><p class="lead">طلاب بغياب متكرر أو درجات منخفضة أو متراجعة (آخر 30 يومًا للحضور و90 يومًا للدرجات).</p><div class="list" id="al"><p class="mu">جارٍ التحميل…</p></div></section>`;
 loadAlerts();
}
async function loadAlerts(){
 const d=await api('/alerts');
 if(!d)return;
 $('#al').innerHTML=d.list.length?d.list.map(s=>`<button class="row" data-act="open" data-id="${s.id}" data-back="alerts" style="flex-wrap:wrap"><span class="bd bad">${s.alerts.length}</span><span class="tx"><strong dir="auto">${esc(s.name)}</strong><small>${esc(STAGES[s.stage]||'')}</small>${s.alerts.map(a=>`<small dir="auto">⚠️ ${esc(a.t)}</small>`).join('')}</span></button>`).join(''):'<p class="mu">✅ لا توجد تنبيهات حاليًا.</p>';
}
/* الملف الشخصي (للمعلم والطالب وولي الأمر) */
function openProfile(id,back){PF={id,back};V='pf';render();window.scrollTo(0,0)}
function viewPf(){
 $('#app').innerHTML=`<section><button class="link" data-view="${PF.back}" style="margin:0 0 10px">→ رجوع</button><div id="pf"><p class="lead">جارٍ تحميل الملف…</p></div></section>`;
 loadPf();
}
async function loadPf(){
 const d=await api('/student?id='+encodeURIComponent(PF.id));
 if(!d)return;
 drawPf(d);
}
function bars(p){
 if(!p.length)return '';
 const W=300,H=130,n=p.length,slot=(W-20)/n,bw=Math.min(30,slot-8);
 return `<svg class="cht" viewBox="0 0 ${W} ${H}" role="img" aria-label="آخر الدرجات"><line class="axl" x1="10" y1="${H-20}" x2="${W-10}" y2="${H-20}"/>${p.map((v,i)=>{const h=Math.max(2,v*0.85),x=10+i*slot+(slot-bw)/2,y=H-20-h;return `<rect class="br ${v>=80?'':v>=50?'mid':'lo'}" x="${x}" y="${y}" width="${bw}" height="${h}" rx="3"/><text class="bt" x="${x+bw/2}" y="${y-3}">${v}</text>`}).join('')}</svg>`;
}
function drawPf(d){
 const u=d.user,att=d.att,gr=d.grades,from=dago(30);
 const a30=att.filter(x=>x.day>=from),n=a30.length,cnt=k=>a30.filter(x=>x.status===k).length;
 const rate=n?Math.round((cnt('p')+cnt('l')+cnt('e'))/n*100):null;
 const pc=g=>g.max>0?Math.round(g.score*100/g.max):0;
 const sub={};
 gr.forEach(g=>{const k=g.subject==null?'امتحانات إلكترونية':(SUBJ[g.subject]?SUBJ[g.subject][0]:'أخرى');(sub[k]=sub[k]||[]).push(pc(g))});
 const avg=a=>Math.round(a.reduce((s,x)=>s+x,0)/a.length);
 const staffUser=ME.role==='admin'||ME.role==='teacher';
 const last=gr.slice(0,8).map(pc).reverse();
 $('#pf').innerHTML=`<h2 dir="auto">${esc(u.name)}</h2><p class="mu">${esc(STAGES[u.stage]||'')}</p>
 ${d.alerts.length?d.alerts.map(a=>`<div class="tip" dir="auto">⚠️ ${esc(a.t)}</div>`).join(''):'<div class="tip" style="border-color:var(--g)">✅ لا توجد تنبيهات حاليًا</div>'}
 <h3>الحضور (آخر 30 يومًا)</h3>
 ${n?`<div class="bar"><i style="width:${rate}%"></i></div><div><span class="stat">نسبة الحضور <b>${rate}%</b></span><span class="stat">غياب <b>${cnt('a')}</b></span><span class="stat">تأخر <b>${cnt('l')}</b></span><span class="stat">بعذر <b>${cnt('e')}</b></span></div>${cnt('a')?`<p class="mu" dir="auto">أيام الغياب: ${a30.filter(x=>x.status==='a').slice(0,8).map(x=>esc(x.day)).join('، ')}</p>`:''}`:'<p class="mu">لا يوجد حضور مسجّل بعد.</p>'}
 <h3>الدرجات</h3>
 ${gr.length?`${last.length>1?bars(last):''}${Object.keys(sub).map(k=>`<div class="row st"><span class="bd ${avg(sub[k])>=80?'ok':avg(sub[k])>=50?'wa':'bad'}">${avg(sub[k])}</span><span class="tx"><strong dir="auto">${esc(k)}</strong><small>المتوسط % · ${sub[k].length} درجة</small></span></div>`).join('<div style="height:8px"></div>')}
 <h4>آخر الدرجات</h4><div class="list">${gr.slice(0,30).map(g=>{const p=pc(g);return `<div class="row st"><span class="bd ${p>=80?'ok':p>=50?'wa':'bad'}">${p}</span><span class="tx"><strong dir="auto">${esc(g.title)}</strong><small dir="auto">${esc(g.subject==null?'امتحان إلكتروني':(SUBJ[g.subject]?SUBJ[g.subject][0]:''))} · ${g.score}/${g.max} · ${esc(g.day)}</small></span>${staffUser&&(ME.role==='admin'||!g.src)?`<button class="del" data-act="gdel" data-id="${g.id}" aria-label="حذف الدرجة">✕</button>`:''}</div>`}).join('')}</div>`:'<p class="mu">لا توجد درجات مسجّلة بعد.</p>'}`;
}
async function viewKids(){
 $('#app').innerHTML='<section><button class="link" data-view="" style="margin:0 0 10px">→ رجوع</button><h2>أبنائي</h2><div class="list" id="kl"><p class="mu">جارٍ التحميل…</p></div></section>';
 const d=await api('/children');
 if(!d)return;
 if(d.children.length===1){PF={id:d.children[0].id,back:''};V='pf';render();return}
 $('#kl').innerHTML=d.children.length?d.children.map(c=>`<button class="row" data-act="open" data-id="${c.id}" data-back="kids"><span class="bd">${esc(c.name[0]||'؟')}</span><span class="tx"><strong dir="auto">${esc(c.name)}</strong><small>${esc(STAGES[c.stage]||'')}</small></span></button>`).join(''):'<p class="mu">لم تربط الإدارة حسابك بأي طالب بعد.</p>';
}
/* أحداث المتابعة (تُنفَّذ قبل main.js) */
const ACT2={
 mk:x=>{const r=TR.rows.find(r=>r.id===x.dataset.id);if(r){r.s=x.dataset.s;drawAtt()}},
 allp:()=>{TR.rows.forEach(r=>r.s='p');drawAtt()},
 asave:saveAtt,gadd:addGrade,
 open:x=>openProfile(x.dataset.id,x.dataset.back||''),
 gdel:x=>delGrade(x.dataset.id)
};
document.addEventListener('click',e=>{
 const x=e.target.closest('[data-act]');
 if(!x)return;
 const h=ACT2[x.dataset.act];
 if(!h)return;
 e.stopImmediatePropagation();h(x);
});
document.addEventListener('change',e=>{
 const id=e.target.id;
 if(id==='as'){TR.stage=+e.target.value;loadAtt()}
 if(id==='ad'){TR.day=e.target.value||today();loadAtt()}
 if(id==='gst')loadGs();
 if(id==='ss')loadStu();
});
