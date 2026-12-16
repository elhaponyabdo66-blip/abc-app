
/* ---------- المساعد التعليمي + الصوت + Hey ABC ---------- */

const CAPP=()=>({...((window.Capacitor&&window.Capacitor.Plugins)||{}),...(window.ABCSpeechRecognition?{SpeechRecognition:window.ABCSpeechRecognition}:{})});
const hasTTS=()=>!!(CAPP().TextToSpeech||window.speechSynthesis);
const hasSTT=()=>!!(CAPP().SpeechRecognition||window.webkitSpeechRecognition||window.SpeechRecognition);
const isAr=t=>/[\u0600-\u06FF]/.test(t);

let TU=null;

function say(text){
 if(!text)return;

 const lang=isAr(text)?'ar-SA':'en-US',P=CAPP();

 try{
  if(P.TextToSpeech){
   if(P.TextToSpeech.stop)P.TextToSpeech.stop();

   P.TextToSpeech.speak({
    text,
    lang,
    rate:0.95,
    pitch:1,
    volume:1,
    category:'ambient'
   });

   return;
  }

  if(window.speechSynthesis){
   window.speechSynthesis.cancel();

   const u=new SpeechSynthesisUtterance(text);
   u.lang=lang;
   u.rate=0.95;

   window.speechSynthesis.speak(u);
   return;
  }
 }catch(e){}

 toast('القراءة الصوتية غير متاحة على هذا الجهاز');
}

function stopSay(){
 try{
  const P=CAPP();

  if(P.TextToSpeech&&P.TextToSpeech.stop)
   P.TextToSpeech.stop();

  if(window.speechSynthesis)
   window.speechSynthesis.cancel();

 }catch(e){}
}

async function listen(lang){
 const P=CAPP();

 try{
  if(P.SpeechRecognition){
   const SR=P.SpeechRecognition;
   const perm=await SR.requestPermissions();

   if(
    perm&&
    perm.speechRecognition&&
    perm.speechRecognition!=='granted'
   ){
    toast('اسمح للتطبيق باستخدام الميكروفون من إعدادات الهاتف');
    return '';
   }

   const r=await SR.start({
    language:lang,
    maxResults:1,
    prompt:lang.startsWith('ar')?'تحدث الآن':'Speak now',
    partialResults:false,
    popup:true
   });

   return(r&&r.matches&&r.matches[0])||'';
  }

  const W=window.SpeechRecognition||window.webkitSpeechRecognition;

  if(W){
   return await new Promise(res=>{
    const r=new W();

    r.lang=lang;
    r.maxAlternatives=1;

    r.onresult=e=>res(e.results[0][0].transcript);
    r.onerror=()=>res('');
    r.onend=()=>res('');

    r.start();
   });
  }

 }catch(e){
  console.error('Speech recognition error:',e);
  toast('تعذّر تشغيل التعرف على الصوت');
  return '';
 }

 toast('التعرف على الصوت غير متاح');
 return '';
}

/* ---------- التوجيه ---------- */

const _render4=render;

render=function(){
 if(ME&&!ME.must_change&&V==='tutor'&&TU){
  viewTutor();
  return;
 }

 _render4();

 if(ME&&!ME.must_change&&V===''&&hasSTT()){
  const a=$('#app');

  if(a&&typeof a.innerHTML==='string'){
   if(!a.querySelector('[data-act="vcmd"]')){
    a.innerHTML+='<button class="btn b2" data-act="vcmd" style="margin-top:14px">🎤 أمر صوتي: قل ما تريد</button>';
   }
  }
 }
};

/* ---------- زر المساعد في المذكرة وقائمة الألعاب ---------- */

const _vn=viewNote;

viewNote=function(){
 _vn();

 if(ME.role==='student'){
  const a=$('#app');

  if(a&&typeof a.innerHTML==='string'){
   a.innerHTML=a.innerHTML.replace(
    '<button class="btn" data-act="gopen"',
    '<button class="btn b2" data-act="tutor" data-id="'+esc(LBN.it.id)+'">💬 اسأل المساعد عن الدرس</button><button class="btn" data-act="gopen"'
   );
  }
 }
};

const _vg=viewGm;

viewGm=function(){
 _vg();

 if(ME.role==='student'){
  const a=$('#app');

  if(a&&typeof a.innerHTML==='string'){
   a.innerHTML=a.innerHTML.replace(
    '<button class="btn b2" data-act="nopen"',
    '<button class="btn" data-act="tutor" data-id="'+esc(G.it.id)+'">💬 اسأل المساعد عن الدرس</button><button class="btn b2" data-act="nopen"'
   );
  }
 }
};

/* ---------- المساعد التعليمي ---------- */

async function openTutor(id){
 const it=await loadItem(id);
 if(!it)return;

 TU={
  it,
  hist:[],
  busy:false,
  auto:true,
  lang:'ar-SA',
  left:null
 };

 V='tutor';
 render();
 window.scrollTo(0,0);
}

function viewTutor(){
 const t=TU;

 $('#app').innerHTML=`<section>
 <button class="link" data-act="tback" style="margin:0 0 10px">→ رجوع</button>
 <h2>اسأل المساعد</h2>
 <p class="mu" dir="auto">درس: ${esc(t.it.title)}${t.left!=null?' · المتبقي اليوم: '+t.left+' أسئلة':''}</p>

 <div id="tch">
 ${t.hist.length?t.hist.map((h,i)=>`
 <div class="card" style="margin:8px 0">
 <p dir="auto" style="margin:0 0 6px"><b>أنت:</b> ${esc(h.q)}</p>
 <p dir="auto" style="margin:0 0 6px"><b>المساعد:</b> ${esc(h.a)}</p>
 ${hasTTS()?`<button class="del" style="font-size:14px;color:var(--ink);padding:2px 0" data-act="tsay" data-i="${i}">🔊 اسمع</button>`:''}
 </div>`).join(''):'<p class="mu">اسأل أي شيء عن هذا الدرس، وسأجيب بالاعتماد على محتواه.</p>'}
 </div>

 <div style="margin:8px 0">
 ${['اشرح لي الدرس ببساطة','أعطني مثالًا','ما أهم المفاهيم؟'].map(q=>`<button class="chp" data-act="tq" data-q="${esc(q)}">${esc(q)}</button>`).join('')}
 </div>

 <label class="fld">سؤالك
 <textarea id="tqx" rows="2" dir="auto" placeholder="اكتب سؤالك${hasSTT()?' أو اضغط الميكروفون':''}"></textarea>
 </label>

 <div class="two">
 <button class="btn" data-act="tsend" ${t.busy?'disabled':''}>${t.busy?'جارٍ التفكير…':'إرسال'}</button>
 ${hasSTT()?'<button class="btn b2" data-act="tmic">🎤 تحدث</button>':'<span></span>'}
 </div>

 ${hasSTT()?`<label class="fld">لغة الكلام
 <select id="tlang">
 <option value="ar-SA"${t.lang==='ar-SA'?' selected':''}>العربية</option>
 <option value="en-US"${t.lang==='en-US'?' selected':''}>English</option>
 </select>
 </label>`:''}

 ${hasTTS()?`<label class="chk"><input type="checkbox" id="tauto"${t.auto?' checked':''}> قراءة الإجابة بصوت عالٍ تلقائيًا</label>
 <button class="link" data-act="tstop" style="margin:0">⏹ إيقاف الصوت</button>`:''}

 </section>`;
}

async function sendQ(q){
 q=(q||($('#tqx')||{}).value||'').trim();

 if(q.length<2){
  toast('اكتب سؤالك');
  return;
 }

 if(!TU||TU.busy)return;

 TU.busy=true;
 viewTutor();

 const r=await req('/ask',{
  lib:TU.it.id,
  q,
  hist:TU.hist.slice(-3),
  grade:STAGES[ME.stage]||''
 },60000);

 TU.busy=false;

 if(!r||!r.ok){
  if(r){
   toast(r.d.error||'حدث خطأ');

   if(typeof r.d.left==='number')
    TU.left=r.d.left;
  }

  viewTutor();
  $('#tqx').value=q;
  return;
 }

 TU.hist.push({q,a:r.d.a});
 TU.left=r.d.left;

 viewTutor();

 if(TU.auto&&hasTTS())
  say(r.d.a);
}

async function micAsk(){
 const t=await listen(TU.lang);

 if(t){
  $('#tqx').value=t;
  sendQ(t);
 }
}

/* ---------- الأوامر الصوتية المحلية الاحتياطية ---------- */

const VCMDS={
 student:[
  [/ألعاب|العاب|games?|play/i,'games'],
  [/مذكر|ملخص|notes?/i,'notes'],
  [/امتحان|exam|test/i,'sexam'],
  [/تقدم|نقاط|progress|points/i,'me'],
  [/إعلان|اعلان|أخبار|اخبار|announce/i,'ann']
 ],

 teacher:[
  [/تحضير|دروس|درس|lesson/i,'lesson'],
  [/امتحان|exam/i,'exams'],
  [/حضور|غياب|attendance/i,'att'],
  [/درجات|درجة|grades?/i,'grd'],
  [/إنذار|انذار|alert/i,'alerts'],
  [/متابعة|track/i,'track'],
  [/مذكر|ملخص|منشور|library/i,'lib'],
  [/إعلان|اعلان|announce/i,'ann']
 ],

 admin:[
  [/حسابات|مستخدم|accounts|users/i,'users'],
  [/تقارير|تقرير|report/i,'rep'],
  [/استيراد|import/i,'bulk'],
  [/حضور|غياب|attendance/i,'att'],
  [/إنذار|انذار|alert/i,'alerts'],
  [/إعلان|اعلان|announce/i,'ann']
 ],

 parent:[
  [/ابني|أبنائي|ابنائي|مستوى|حضور|kids|child/i,'kids'],
  [/إعلان|اعلان|announce/i,'ann']
 ]
};

/* ---------- ربط الأوامر الصوتية بالذكاء الاصطناعي ---------- */

/*
  هذه الخريطة تربط أسماء الصفحات التي يرجعها الخادم
  بأسماء الصفحات المستخدمة داخل التطبيق.
*/

const AI_VIEWS={
 home:'',
 lib:'lib',
 games:'games',
 exam:'exams',
 lessons:'lesson',
 att:'att',
 grd:'grd',
 track:'track',
 alerts:'alerts',
 ann:'ann',
 users:'users',
 report:'rep',
 kids:'kids'
};

function localVoiceCommand(command){
 if(!ME)return false;

 if(/رجوع|الرئيسية|الرئيسيه|home|back/i.test(command)){
  V='';
  render();
  window.scrollTo(0,0);
  return true;
 }

 const hit=(VCMDS[ME.role]||[])
  .find(c=>c[0].test(command));

 if(!hit)return false;

 V=hit[1];
 render();
 window.scrollTo(0,0);
 return true;
}

/*
  يرسل الكلام إلى الخادم ليفهم المقصود.
  الخادم يعيد اقتراح إجراء فقط.
  لا يتم تنفيذ أي تعديل أو حذف من هذه الدالة.
*/

async function smartVoiceCommand(command){
 command=String(command||'').trim();

 if(command.length<2){
  say('لم أسمع أمرًا واضحًا. حاول مرة أخرى.');
  return;
 }

 try{
  const r=await req('/assistant/command',{
   q:command
  },60000);

  if(!r||!r.ok||!r.d){
   console.warn('AI command endpoint unavailable:',r);
   if(!localVoiceCommand(command))
    say('لم أتمكن من فهم الأمر. حاول صياغته بطريقة أخرى.');
   return;
  }

  const d=r.d;
  const reply=String(d.reply||'').trim();

  /*
    الإجراءات الحساسة لا تنفذ في هذا الإصدار.
    نكتفي بإبلاغ المستخدم بأن الأمر يحتاج إلى تأكيد.
  */

  if(d.requiresConfirmation){
   say(
    (reply?reply+' ':'')+
    'هذا إجراء يحتاج إلى تأكيد وربط تنفيذي. لم يتم تنفيذ أي تغيير.'
   );
   return;
  }

  if(d.action==='navigate'){
   const target=String(d.target||'');
   const allowed=AI_VIEWS;

   if(
    Object.prototype.hasOwnProperty.call(allowed,target)
   ){
    V=allowed[target];
    render();
    window.scrollTo(0,0);

    if(reply)say(reply);
    else say('تم فهم الأمر.');
    return;
   }

   if(reply)say(reply);
   else say('فهمت طلبك، لكن الصفحة المطلوبة غير متاحة.');
   return;
  }

  if(d.action==='answer'){
   if(reply)say(reply);
   else say('كيف يمكنني مساعدتك؟');
   return;
  }

  if(reply){
   say(reply);
   return;
  }

  if(!localVoiceCommand(command))
   say('لم أفهم الأمر. حاول مرة أخرى.');

 }catch(e){
  console.error('Smart voice command error:',e);

  if(!localVoiceCommand(command))
   say('حدث خطأ أثناء فهم الأمر الصوتي.');
 }
}

async function voiceCmd(){
 const t=await listen('ar-SA');

 if(!t)return;

 await smartVoiceCommand(t);
}

/* ---------- الأحداث ---------- */

const ACT5={
 tutor:x=>openTutor(x.dataset.id),

 tback:()=>{
  stopSay();
  TU=null;
  V='notes';
  render();
 },

 tsend:()=>sendQ(),
 tq:x=>sendQ(x.dataset.q),
 tmic:micAsk,
 tsay:x=>{
  if(TU&&TU.hist[+x.dataset.i])
   say(TU.hist[+x.dataset.i].a);
 },
 tstop:stopSay,
 vcmd:voiceCmd
};

document.addEventListener('click',e=>{
 const x=e.target.closest('[data-act]');
 if(!x)return;

 const h=ACT5[x.dataset.act];
 if(!h)return;

 e.stopImmediatePropagation();
 h(x);
});

document.addEventListener('change',e=>{
 if(e.target.id==='tauto'&&TU)
  TU.auto=e.target.checked;

 if(e.target.id==='tlang'&&TU)
  TU.lang=e.target.value;
});

/* ---------- Hey ABC: الاستماع لعبارة التنبيه ---------- */

let heyABCStarted=false;
let heyABCStarting=false;
let heyABCCommandRunning=false;

async function activateHeyABC(){
 if(
  heyABCStarted||
  heyABCStarting||
  !ME||
  ME.must_change||
  !window.startHeyABC
 )return;

 heyABCStarting=true;

 try{
  const result=await window.startHeyABC();
  heyABCStarted=!!(result&&result.started);

  if(heyABCStarted)
   console.log('Hey ABC listening service started');

 }catch(e){
  console.error('Hey ABC activation error:',e);
 }finally{
  heyABCStarting=false;
 }
}

async function deactivateHeyABC(){
 if(!window.stopHeyABC)return;

 try{
  await window.stopHeyABC();
 }catch(e){
  console.error('Hey ABC stop error:',e);
 }

 heyABCStarted=false;
}

async function handleHeyABCWake(){
 if(
  !ME||
  ME.must_change||
  heyABCCommandRunning
 )return;

 heyABCCommandRunning=true;

 // تحرير الميكروفون من خدمة الاستيقاظ قبل التعرف على الأمر.
 await deactivateHeyABC();

 try{
  say('نعم، أنا أستمع. تفضل.');

  const command=await listen('ar-SA');

  if(command){
   if(TU){
    // داخل المساعد التعليمي يبقى السؤال مرتبطًا بمحتوى الدرس.
    const field=$('#tqx');

    if(field)
     field.value=command;

    await sendQ(command);

   }else{
    // خارج المساعد التعليمي نستخدم فهم الأوامر الذكي.
    await smartVoiceCommand(command);
   }
  }

 }catch(e){
  console.error('Hey ABC command error:',e);

 }finally{
  heyABCCommandRunning=false;

  // إعادة تشغيل الاستماع بعد انتهاء الأمر.
  if(ME&&!ME.must_change){
   setTimeout(()=>{
    activateHeyABC();
   },1200);
  }
 }
}

window.addEventListener(
 'abc-hey-wake',
 handleHeyABCWake
);

// تشغيل خدمة التنبيه بعد ظهور واجهة المستخدم وتسجيل الدخول.
const previousHeyRender=render;

render=function(){
 previousHeyRender();

 if(ME&&!ME.must_change){
  activateHeyABC();
 }
};
