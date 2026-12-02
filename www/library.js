/* ---------- المكتبة السحابية للدروس + ألعاب المراجعة والنقاط ---------- */
MODS.teacher[3]=['المذكرات والملخصات','الدروس المنشورة للطلاب',7,'lib'];
MODS.student[0]=['ألعاب المراجعة','بطاقات وسباق أسئلة ومطابقة',6,'games'];
MODS.student[2]=['مذكراتي','ملخصات دروس صفك ومراجعاتها',7,'notes'];
if(document.head&&document.createElement){
 const st=document.createElement('style');
 st.textContent='.opt.good{border-color:var(--g);background:rgba(15,139,95,.2)}.opt.badp{border-color:var(--r);background:rgba(209,51,46,.15)}.fcard{min-height:170px;display:flex;align-items:center;justify-content:center;text-align:center;padding:20px;margin:8px 0 14px;border-radius:20px;background:var(--card);border:2px solid var(--line);font-size:22px;font-weight:700;cursor:pointer}.fcard.back{border-color:var(--g);background:rgba(15,139,95,.1);font-weight:500;font-size:19px}.mgrid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.mgrid .opt{margin:0;text-align:center;font-size:15px;padding:12px 8px}.opt.done{opacity:.35;pointer-events:none}.big{font:800 40px/1.2 system-ui;text-align:center;margin:8px 0}';
 document.head.appendChild(st);
}
const BG={first:['🌱','البداية'],p100:['⭐','100 نقطة'],p500:['🏅','500 نقطة'],p1000:['🏆','1000 نقطة'],s3:['🔥','3 أيام متتالية'],s7:['⚡','أسبوع كامل'],perfect:['💯','إجابات كاملة'],explorer:['🧭','مستكشف'],all3:['🎮','جرّب كل الألعاب']};
let LBN=null,G=null;
const shuffleA=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const isStaff=()=>ME&&(ME.role==='teacher'||ME.role==='admin');
/* نشر الدرس للطلاب من شاشة التحضير */
const _show=show;
show=function(L){
 _show(L);
 if(isStaff()){
  $('#out').innerHTML+=`<div class="card"><h4 style="margin-top:0">📢 نشر للطلاب</h4><label class="fld">الصف<select id="pbs">${stOpts(S.stage)}</select></label><label class="chk"><input type="checkbox" id="pbq" checked> تضمين الأسئلة في ألعاب المراجعة</label><p class="mu">لا تستخدم الأسئلة المنشورة نفسها في امتحان رسمي، فالطلاب يرون إجاباتها في اللعب.</p><button class="btn" data-act="lpub">نشر للصف</button></div>`;
 }
};
async function pubLesson(){
 if(!CUR)return;
 const d=await api('/lib/publish',{stage:+$('#pbs').value,subject:CUR.subject,title:CUR.title,lang:CUR.lang,plan:CUR.plan,withQ:$('#pbq').checked});
 if(d)toast('تم نشر الدرس لطلاب '+STAGES[+$('#pbs').value]);
}
/* التوجيه */
const _render2=render;
render=function(){
 if(ME&&!ME.must_change){
  const st=ME.role==='student';
  if(V==='lib'&&isStaff()){viewLib();return}
  if(V==='notes'&&st){viewLessons('notes');return}
  if(V==='games'&&st){viewLessons('games');return}
  if(V==='note'&&LBN){viewNote();return}
  if(V==='gm'&&G){viewGm();return}
  if(V==='play'&&G&&G.g){drawGame();return}
  if(V==='gres'&&G&&G.res){viewGres();return}
 }
 _render2();
};
const subName=s=>s==null?'':(SUBJ[s]?SUBJ[s][0]:'');
/* المعلم: الدروس المنشورة */
function viewLib(){
 $('#app').innerHTML=`<section><button class="link" data-view="" style="margin:0 0 10px">→ رجوع</button><h2>الدروس المنشورة</h2><p class="lead">تظهر للطلاب كمذكرات وألعاب مراجعة. انشر الدروس من «محضّر الدروس».</p>
 <label class="fld">الصف<select id="lbs"><option value="">كل الصفوف</option>${STAGES.map((s,i)=>`<option value="${i}">${s}</option>`).join('')}</select></label>
 <div class="list" id="lbl"><p class="mu">جارٍ التحميل…</p></div></section>`;
 loadLib();
}
async function loadLib(){
 const d=await api('/lib?stage='+($('#lbs').value));
 if(!d)return;
 $('#lbl').innerHTML=d.list.length?d.list.map(x=>`<div class="row st" style="flex-wrap:wrap"><span class="bd">${esc((x.title||'؟')[0])}</span><span class="tx"><strong dir="auto">${esc(x.title)}</strong><small dir="auto">${esc(subName(x.subject))} · ${esc(STAGES[x.stage]||'')} · ${esc(x.owner||'')}</small></span><button class="del" style="font-size:14px;color:var(--ink)" data-act="lopen" data-id="${x.id}">معاينة</button><button class="del" style="font-size:14px" data-act="ldel" data-id="${x.id}">حذف</button></div>`).join(''):'<p class="mu">لا توجد دروس منشورة.</p>';
}
async function delLib(id){
 if(!confirm('حذف هذا الدرس من مكتبة الطلاب؟'))return;
 const d=await api('/lib/del',{id});
 if(d)loadLib();
}
/* الطالب: قائمة الدروس (مذكرات أو ألعاب) */
function viewLessons(kind){
 const games=kind==='games';
 $('#app').innerHTML=`<section><button class="link" data-view="" style="margin:0 0 10px">→ رجوع</button><h2>${games?'ألعاب المراجعة':'مذكراتي'}</h2><p class="lead">${games?'اختر درسًا ثم العب واكسب نقاطًا.':'ملخصات دروس صفك التي نشرها معلموك.'}</p><div class="list" id="lbl"><p class="mu">جارٍ التحميل…</p></div></section>`;
 loadLessons(games);
}
async function loadLessons(games){
 const d=await api('/lib');
 if(!d)return;
 $('#lbl').innerHTML=d.list.length?d.list.map(x=>`<button class="row" data-act="${games?'gopen':'nopen'}" data-id="${x.id}"><span class="bd">${esc((x.title||'؟')[0])}</span><span class="tx"><strong dir="auto">${esc(x.title)}</strong><small dir="auto">${esc(subName(x.subject))}</small></span></button>`).join(''):'<p class="mu">لم ينشر معلموك دروسًا لصفك بعد.</p>';
}
async function loadItem(id){
 const d=await api('/lib/item?id='+encodeURIComponent(id));
 return d?d.item:null;
}
/* عرض المذكرة */
async function openNote(id,back){
 const it=await loadItem(id);
 if(!it)return;
 LBN={it,back};V='note';render();window.scrollTo(0,0);
}
function viewNote(){
 const it=LBN.it,p=it.plan,li=a=>(a||[]).map(x=>`<li dir="auto">${esc(x)}</li>`).join('');
 $('#app').innerHTML=`<section><button class="link" data-view="${LBN.back}" style="margin:0 0 10px">→ رجوع</button>
 <h2 dir="auto">${esc(it.title)}</h2><p class="mu">${esc(subName(it.subject))} · ${esc(STAGES[it.stage]||'')}</p>
 ${ME.role==='student'?'<button class="btn" data-act="gopen" data-id="'+esc(it.id)+'">🎮 العب على هذا الدرس</button>':''}
 ${p.concepts&&p.concepts.length?`<h3>المفاهيم</h3><ul>${p.concepts.map(c=>`<li dir="auto"><b>${esc(c.term)}</b>: ${esc(c.meaning)}</li>`).join('')}</ul>`:''}
 ${p.explanation&&p.explanation.length?`<h3>الشرح</h3><ol>${li(p.explanation)}</ol>`:''}
 ${p.summary&&p.summary.length?`<h3>الملخص</h3><ul>${li(p.summary)}</ul>`:''}
 ${p.flow&&p.flow.length?`<h3>مخطط الدرس</h3>${flow(p.flow.slice(0,8))}`:''}</section>`;
}
/* قائمة الألعاب لدرس */
async function openGames(id){
 const it=await loadItem(id);
 if(!it)return;
 G={it,g:null,res:null};V='gm';render();window.scrollTo(0,0);
}
const qPool=p=>{const q=p.questions||{};return[...(q.mcq||[]).map(m=>({t:'mcq',q:m.q,opts:m.options.map((o,i)=>({o,i})),a:m.answer})),...(q.tf||[]).map(m=>({t:'tf',q:m.q,a:m.answer}))]};
function viewGm(){
 const p=G.it.plan,nc=(p.concepts||[]).length,nq=qPool(p).length;
 const row=(g,i,t,s,okk)=>`<button class="row${okk?'':' done'}" ${okk?`data-act="gstart" data-g="${g}"`:'disabled'}><span class="bd">${i}</span><span class="tx"><strong>${t}</strong><small>${s}</small></span></button>`;
 $('#app').innerHTML=`<section><button class="link" data-view="games" style="margin:0 0 10px">→ رجوع</button><h2 dir="auto">${esc(G.it.title)}</h2><p class="lead">اختر لعبة وارفع نقاطك.</p>
 <div class="list">${row('cards','🃏','بطاقات المفاهيم',nc>=2?'اقلب البطاقة واختبر حفظك (5 نقاط)':'لا تتوفر مفاهيم كافية',nc>=2)}${row('quiz','⚡','سباق الأسئلة',nq>=3?'أجب عن أسئلة الدرس (حتى 20 نقطة)':'لم تُنشر أسئلة لهذا الدرس',nq>=3)}${row('match','🔗','مطابقة المفاهيم',nc>=3?'اربط كل مفهوم بمعناه (حتى 15 نقطة)':'لا تتوفر مفاهيم كافية',nc>=3)}</div>
 <button class="btn b2" data-act="nopen" data-id="${esc(G.it.id)}" style="margin-top:14px">📖 اقرأ المذكرة أولًا</button></section>`;
}
function startGame(g){
 const p=G.it.plan;
 if(g==='cards'){const cs=shuffleA(p.concepts).slice(0,12).map(c=>({c,seen:false}));G.g={t:'cards',q:cs,total:cs.length,first:0,flip:false}}
 if(g==='quiz'){const qs=shuffleA(qPool(p)).slice(0,10).map(q=>q.t==='mcq'?Object.assign({},q,{opts:shuffleA(q.opts)}):q);G.g={t:'quiz',qs,i:0,score:0,pick:null}}
 if(g==='match'){const cs=shuffleA(p.concepts).slice(0,6);G.g={t:'match',cs,terms:shuffleA(cs.map((_,i)=>i)),defs:shuffleA(cs.map((_,i)=>i)),sel:null,done:[],wrong:{}}}
 V='play';render();window.scrollTo(0,0);
}
function drawGame(){
 const g=G.g,top=`<section><button class="link" data-act="gquit" style="margin:0 0 10px">→ إنهاء اللعبة</button>`;
 if(g.t==='cards'){
  const c=g.q[0];
  $('#app').innerHTML=`${top}<div class="xt"><span>بطاقات المفاهيم</span><span>المتبقي: ${g.q.length}</span></div><div class="bar"><i style="width:${Math.round((g.total-g.q.length)/g.total*100)}%"></i></div>
  <div class="fcard${g.flip?' back':''}" data-act="gflip" dir="auto">${esc(g.flip?c.c.meaning:c.c.term)}</div><p class="mu" style="text-align:center">${g.flip?'هل عرفتها؟':'اضغط البطاقة لرؤية المعنى'}</p>
  ${g.flip?'<div class="two"><button class="btn b2" data-act="gagain">🔁 أعيدها</button><button class="btn" data-act="gknow">✅ عرفتها</button></div>':''}</section>`;
 }
 if(g.t==='quiz'){
  const q=g.qs[g.i],pk=g.pick;
  const cls=(k,right)=>pk===null?'':right?' good':(pk===k?' badp':'');
  $('#app').innerHTML=`${top}<div class="xt"><span>سؤال ${g.i+1} من ${g.qs.length}</span><span>النقاط: ${g.score}</span></div><div class="bar"><i style="width:${Math.round((g.i+(pk!==null?1:0))/g.qs.length*100)}%"></i></div>
  <h2 class="xq" dir="auto">${esc(q.q)}</h2>
  ${q.t==='mcq'?q.opts.map(o=>`<button class="opt${cls(o.i,o.i===q.a)}" data-act="gpick" data-i="${o.i}" dir="auto" ${pk!==null?'disabled':''}>${esc(o.o)}</button>`).join(''):`<div class="two"><button class="opt${cls(1,q.a===true)}" data-act="gpick" data-i="1" ${pk!==null?'disabled':''}>صح</button><button class="opt${cls(0,q.a===false)}" data-act="gpick" data-i="0" ${pk!==null?'disabled':''}>خطأ</button></div>`}
  ${pk!==null?`<button class="btn" data-act="gnext">${g.i<g.qs.length-1?'التالي':'عرض النتيجة'}</button>`:''}</section>`;
 }
 if(g.t==='match'){
  $('#app').innerHTML=`${top}<div class="xt"><span>مطابقة المفاهيم</span><span>${g.done.length} من ${g.cs.length}</span></div><div class="bar"><i style="width:${Math.round(g.done.length/g.cs.length*100)}%"></i></div>
  <p class="mu">اختر مفهومًا ثم معناه.</p>
  <div class="mgrid"><div>${g.terms.map(i=>`<button class="opt${g.sel===i?' sel':''}${g.done.includes(i)?' done':''}" data-act="mterm" data-i="${i}" dir="auto">${esc(g.cs[i].term)}</button>`).join('<div style="height:10px"></div>')}</div><div>${g.defs.map(i=>`<button class="opt${g.done.includes(i)?' done':''}" data-act="mdef" data-i="${i}" dir="auto">${esc(g.cs[i].meaning)}</button>`).join('<div style="height:10px"></div>')}</div></div></section>`;
 }
}
async function finishGame(game,score,max){
 $('#app').innerHTML='<section><p class="lead">جارٍ حفظ نتيجتك…</p></section>';
 const d=await api('/play',{lib:G.it.id,game,score,max});
 G.res={game,score,max,d};G.g=null;V='gres';render();
}
function viewGres(){
 const r=G.res,d=r.d;
 const nm={cards:'بطاقات المفاهيم',quiz:'سباق الأسئلة',match:'مطابقة المفاهيم'}[r.game];
 $('#app').innerHTML=`<section><div class="hero g"><span class="ltr">${r.score}/${r.max}</span><div><h2>${nm}</h2><p>${r.score===r.max?'ممتاز! نتيجة كاملة 🎉':r.score/r.max>=.6?'أحسنت، استمر!':'حاول مرة أخرى لتتحسن'}</p></div></div>
 ${d?`<div class="card"><div class="big">${d.pts>0?'+'+d.pts+' نقطة':'0 نقطة'}</div><p class="mu" style="text-align:center">${d.capped?'وصلت للحد اليومي من النقاط لهذه اللعبة في هذا الدرس. جرّب لعبة أخرى أو درسًا آخر.':'مجموع نقاطك: '+d.stats.total+' · المستوى '+d.stats.level}</p>${d.stats.streak>1?`<p class="mu" style="text-align:center">🔥 ${d.stats.streak} أيام متتالية</p>`:''}${(d.newBadges||[]).map(k=>`<div class="tip" style="text-align:center">${BG[k]?BG[k][0]+' شارة جديدة: '+BG[k][1]:''}</div>`).join('')}</div>`:'<div class="tip">تعذّر حفظ النقاط. تأكد من الإنترنت.</div>'}
 <div class="two"><button class="btn b2" data-act="gagainall">🔁 العب مجددًا</button><button class="btn" data-act="gmenu">الألعاب</button></div></section>`;
}
/* النقاط والشارات في ملف الطالب */
const _drawPf0=drawPf;
drawPf=function(d){
 _drawPf0(d);
 const p=d.play;
 if(p&&p.plays>0){
  $('#pf').innerHTML+=`<h3>الألعاب والنقاط</h3><div><span class="stat">النقاط <b>${p.total}</b></span><span class="stat">المستوى <b>${p.level}</b></span><span class="stat">🔥 متتالية <b>${p.streak}</b></span></div><div>${p.badges.map(k=>BG[k]?`<span class="stat">${BG[k][0]} ${BG[k][1]}</span>`:'').join('')}</div>`;
 }
};
/* الأحداث */
const ACT3={
 lpub:pubLesson,
 lopen:x=>openNote(x.dataset.id,'lib'),ldel:x=>delLib(x.dataset.id),
 nopen:x=>openNote(x.dataset.id,'notes'),gopen:x=>openGames(x.dataset.id),
 gstart:x=>startGame(x.dataset.g),
 gquit:()=>{G.g=null;V='gm';render()},
 gmenu:()=>{G.res=null;V='gm';render()},
 gagainall:()=>{const g=G.res.game;G.res=null;startGame(g)},
 gflip:()=>{G.g.flip=!G.g.flip;drawGame()},
 gknow:()=>{const g=G.g,c=g.q.shift();if(!c.seen)g.first++;g.flip=false;if(!g.q.length)finishGame('cards',g.first,g.total);else drawGame()},
 gagain:()=>{const g=G.g,c=g.q.shift();c.seen=true;g.q.push(c);g.flip=false;drawGame()},
 gpick:x=>{const g=G.g;if(g.pick!==null)return;const q=g.qs[g.i],v=q.t==='tf'?x.dataset.i==='1':+x.dataset.i;g.pick=q.t==='tf'?(v?1:0):v;if(v===q.a)g.score++;drawGame()},
 gnext:()=>{const g=G.g;if(g.i<g.qs.length-1){g.i++;g.pick=null;drawGame()}else finishGame('quiz',g.score,g.qs.length)},
 mterm:x=>{G.g.sel=+x.dataset.i;drawGame()},
 mdef:x=>{
  const g=G.g;if(g.sel===null){toast('اختر مفهومًا أولًا');return}
  const d=+x.dataset.i;
  if(d===g.sel){g.done.push(d);g.sel=null;if(g.done.length===g.cs.length){finishGame('match',g.cs.length-Object.keys(g.wrong).length,g.cs.length);return}}
  else{g.wrong[g.sel]=1;g.sel=null;toast('غير صحيح، حاول مرة أخرى')}
  drawGame();
 }
};
document.addEventListener('click',e=>{
 const x=e.target.closest('[data-act]');
 if(!x)return;
 const h=ACT3[x.dataset.act];
 if(!h)return;
 e.stopImmediatePropagation();h(x);
});
document.addEventListener('change',e=>{if(e.target.id==='lbs')loadLib()});
