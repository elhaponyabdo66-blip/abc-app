/* ---------- جدول الحصص: الإدارة توزع، والمعلم يسجل ما أعطاه، والطالب وولي الأمر يطلعان عليه ---------- */
/* يُحمَّل بعد school.js وقبل speech-bridge.js */

MODS.admin.push(['جدول الحصص', 'أوقات الحصص وتوزيعها على المعلمين وتقرير الحصص', 9, 'ttadm']);
MODS.teacher.push(['حصصي وجدولي', 'حصص اليوم وتسجيل ما أعطيته', 9, 'ttme']);
MODS.student.push(['جدول الحصص', 'جدول حصص صفك', 9, 'ttview']);
MODS.parent.push(['جدول الحصص', 'جدول حصص صف ابنك', 9, 'ttview']);

const DAYN = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
let TTX = { tab: 'plan', fstage: '', periods: [], teachers: null, form: { day: 0, period: '', stage: 0, teacher: '', subject: '' } };

const _renderTT = render;
render = function () {
  if (ME && !ME.must_change) {
    if (V === 'ttadm' && ME.role === 'admin') { viewTtAdm(); return; }
    if (V === 'ttme' && (ME.role === 'teacher' || ME.role === 'admin')) { viewTtMe(); return; }
    if (V === 'ttview' && (ME.role === 'student' || ME.role === 'parent')) { viewTtView(); return; }
  }
  _renderTT();
};

const ttBack = '<button class="link" data-view="" style="margin:0 0 10px">→ رجوع</button>';
const ttFail = '<p class="lead">تعذّر التحميل. تأكد من الاتصال وأعد المحاولة.</p>';

function ttGroup(list) {
  const g = {};
  list.forEach(s => { (g[s.day] = g[s.day] || []).push(s); });
  return Object.keys(g).map(Number).sort((a, b) => a - b)
    .map(d => ({ d, items: g[d].sort((a, b) => a.period_no - b.period_no) }));
}

function ttDays(list, o) {
  const gs = ttGroup(list);
  if (!gs.length) return '<p class="lead">لا توجد حصص بعد.</p>';
  return gs.map(g => `<h4>${DAYN[g.d]}</h4><div class="list">${g.items.map(s =>
    `<div class="row st" style="flex-wrap:wrap"><span class="bd">${s.period_no}</span><span class="tx"><strong dir="auto">${esc(s.subject)}${o.stage ? ' — ' + esc(STAGES[s.stage] || '') : ''}</strong><small>${esc(s.start_time || '')}${s.end_time ? ' – ' + esc(s.end_time) : ''}${o.teacher ? ' · ' + esc(s.teacher) : ''}</small></span>${o.del ? `<button class="del" data-act="ttsdel" data-id="${esc(s.id)}" aria-label="حذف الحصة">✕</button>` : ''}</div>`
  ).join('')}</div>`).join('');
}

/* ================= الإدارة ================= */

function viewTtAdm() {
  const tabs = [['plan', 'التوزيع'], ['periods', 'أوقات الحصص'], ['rep', 'التقرير']];
  $('#app').innerHTML = `<section>${ttBack}<h2>جدول الحصص</h2>
  <div class="chips">${tabs.map(t => `<button class="chp${TTX.tab === t[0] ? ' on p' : ''}" data-act="ttab" data-t="${t[0]}">${t[1]}</button>`).join('')}</div>
  <div id="ttb"><p class="mu">جارٍ التحميل…</p></div></section>`;
  ({ plan: ttLoadPlan, periods: ttLoadPeriods, rep: ttLoadRep }[TTX.tab] || ttLoadPlan)();
}

function ttSaveForm() {
  const f = TTX.form, v = id => { const e = $(id); return e ? e.value : null; };
  if (v('#ttd') !== null) f.day = +v('#ttd');
  if (v('#ttp') !== null) f.period = v('#ttp');
  if (v('#tts') !== null) f.stage = +v('#tts');
  if (v('#ttt') !== null) f.teacher = v('#ttt');
  if (v('#ttsb') !== null) f.subject = v('#ttsb');
}

async function ttLoadPlan() {
  const q = TTX.fstage !== '' ? '?stage=' + TTX.fstage : '';
  const [pr, sl, us] = await Promise.all([
    req('/tt/periods'),
    req('/tt/slots' + q),
    TTX.teachers ? Promise.resolve(null) : req('/admin/users')
  ]);
  if (V !== 'ttadm' || TTX.tab !== 'plan') return;
  const box = $('#ttb');
  if (!pr || !pr.ok || !sl || !sl.ok) { box.innerHTML = ttFail; return; }
  TTX.periods = pr.d.periods || [];
  if (us && us.ok) TTX.teachers = (us.d.users || []).filter(u => (u.role === 'teacher' || u.role === 'admin') && u.active);
  const th = TTX.teachers || [];
  if (!TTX.periods.length) { box.innerHTML = '<p class="lead">أضف أوقات الحصص أولًا من تبويب «أوقات الحصص».</p>'; return; }
  if (!th.length) { box.innerHTML = '<p class="lead">لا يوجد معلمون. أنشئ حسابات المعلمين أولًا من صفحة الحسابات.</p>'; return; }
  const f = TTX.form;
  if (!TTX.periods.some(p => String(p.no) === String(f.period))) f.period = String(TTX.periods[0].no);
  if (!th.some(u => u.id === f.teacher)) f.teacher = th[0].id;
  const opt = (v, t, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(t)}</option>`;
  box.innerHTML = `<h3>حصة جديدة</h3>
  <label class="fld">اليوم<select id="ttd">${DAYN.map((d, i) => opt(i, d, i === f.day)).join('')}</select></label>
  <label class="fld">الحصة<select id="ttp">${TTX.periods.map(p => opt(p.no, 'الحصة ' + p.no + ' (' + p.start_time + ' – ' + p.end_time + ')', String(p.no) === String(f.period))).join('')}</select></label>
  <label class="fld">الصف<select id="tts">${STAGES.map((s, i) => opt(i, s, i === f.stage)).join('')}</select></label>
  <label class="fld">المادة<input id="ttsb" list="ttsl" dir="auto" autocomplete="off" value="${esc(f.subject)}"></label>
  <datalist id="ttsl">${SUBJ.map(s => `<option value="${esc(s[0])}">`).join('')}</datalist>
  <label class="fld">المعلم<select id="ttt">${th.map(u => opt(u.id, u.name, u.id === f.teacher)).join('')}</select></label>
  <button class="btn" data-act="ttsadd">إضافة الحصة</button>
  <h3>الجدول</h3>
  <label class="fld">عرض صف واحد<select id="ttfs"><option value="">كل الصفوف</option>${STAGES.map((s, i) => opt(i, s, String(i) === TTX.fstage)).join('')}</select></label>
  ${ttDays(sl.d.slots || [], { stage: true, teacher: true, del: true })}
  <button class="link" data-view="ttme" style="margin-top:14px">حصصي أنا اليوم</button>`;
}

async function ttAddSlot() {
  ttSaveForm();
  const f = TTX.form;
  if (!f.subject.trim()) { toast('اكتب اسم المادة'); return; }
  const r = await req('/tt/slot', { day: f.day, period: +f.period, stage: f.stage, subject: f.subject.trim(), teacher: f.teacher });
  if (!r) return;
  if (!r.ok) { toast(r.d.error || 'تعذّرت الإضافة'); return; }
  toast('تمت إضافة الحصة');
  ttLoadPlan();
}

async function ttDelSlot(id) {
  if (!confirm('حذف هذه الحصة من الجدول؟ تبقى الحصص التي أُعطيت قبل الحذف في التقرير.')) return;
  const r = await req('/tt/slot/del', { id });
  if (!r) return;
  if (!r.ok) { toast(r.d.error || 'تعذّر الحذف'); return; }
  toast('تم حذف الحصة');
  ttLoadPlan();
}

async function ttLoadPeriods() {
  const r = await req('/tt/periods');
  if (V !== 'ttadm' || TTX.tab !== 'periods') return;
  const box = $('#ttb');
  if (!r || !r.ok) { box.innerHTML = ttFail; return; }
  TTX.periods = r.d.periods || [];
  const next = TTX.periods.length ? Math.max(...TTX.periods.map(p => p.no)) + 1 : 1;
  box.innerHTML = `<p class="lead">عرّف وقت كل حصة مرة واحدة. لتعديل حصة اكتب رقمها نفسه مع الوقت الجديد.</p>
  <div class="list">${TTX.periods.length ? TTX.periods.map(p => `<div class="row st"><span class="bd">${p.no}</span><span class="tx"><strong>الحصة ${p.no}</strong><small>${esc(p.start_time)} – ${esc(p.end_time)}</small></span><button class="del" data-act="ttpdel" data-no="${p.no}" aria-label="حذف الحصة">✕</button></div>`).join('') : '<p class="lead">لا توجد أوقات بعد.</p>'}</div>
  <h3>إضافة أو تعديل</h3>
  <label class="fld">رقم الحصة<input id="tpn" type="number" min="1" max="20" inputmode="numeric" dir="ltr" value="${next}"></label>
  <label class="fld">تبدأ<input id="tps" type="time" dir="ltr" value="08:00"></label>
  <label class="fld">تنتهي<input id="tpe" type="time" dir="ltr" value="08:45"></label>
  <button class="btn" data-act="ttpsave">حفظ وقت الحصة</button>`;
}

async function ttSavePeriod() {
  const no = +$('#tpn').value, start = $('#tps').value, end = $('#tpe').value;
  if (!no || !start || !end) { toast('أكمل رقم الحصة ووقتيها'); return; }
  const r = await req('/tt/period', { no, start, end });
  if (!r) return;
  if (!r.ok) { toast(r.d.error || 'تعذّر الحفظ'); return; }
  toast('تم حفظ وقت الحصة');
  ttLoadPeriods();
}

async function ttDelPeriod(no) {
  if (!confirm('حذف وقت الحصة ' + no + '؟')) return;
  const r = await req('/tt/period/del', { no: +no });
  if (!r) return;
  if (!r.ok) { toast(r.d.error || 'تعذّر الحذف'); return; }
  toast('تم الحذف');
  ttLoadPeriods();
}

async function ttLoadRep() {
  const r = await req('/tt/report');
  if (V !== 'ttadm' || TTX.tab !== 'rep') return;
  const box = $('#ttb');
  if (!r || !r.ok) { box.innerHTML = ttFail; return; }
  const blk = (title, x) => `<h3>${title}</h3>
  <p class="mu">من ${x.from} إلى ${x.to} · مجدولة ${x.total.scheduled} · أُعطيت ${x.total.given} · فائتة ${x.total.missed}</p>
  <div class="list">${x.teachers.length ? x.teachers.map(t => `<div class="row st"><span class="bd ${t.missed ? 'bad' : 'ok'}">${t.missed}</span><span class="tx"><strong dir="auto">${esc(t.name)}</strong><small>مجدولة ${t.scheduled} · أُعطيت ${t.given} · فائتة ${t.missed}</small></span></div>`).join('') : '<p class="lead">لا توجد حصص محتسبة بعد.</p>'}</div>`;
  box.innerHTML = blk('آخر 7 أيام', r.d.week) + blk('آخر 30 يومًا', r.d.month) + `<h3>أيام العطل</h3>
  <p class="lead">لا تُحتسب حصص يوم العطلة ولا يصل تنبيه فيه.</p>
  <label class="fld">التاريخ<input id="tod" type="date" dir="ltr" value="${today()}"></label>
  <div class="two"><button class="btn" data-act="ttoff" data-on="1">تحديد عطلة</button><button class="btn b2" data-act="ttoff" data-on="0">إلغاء العطلة</button></div>`;
}

async function ttSetOff(on) {
  const day = $('#tod').value;
  if (!day) { toast('اختر التاريخ'); return; }
  const r = await req('/tt/off', { day, on });
  if (!r) return;
  if (!r.ok) { toast(r.d.error || 'تعذّر الحفظ'); return; }
  toast(on ? 'تم تحديد العطلة' : 'أُلغيت العطلة');
  ttLoadRep();
}

/* ================= المعلم ================= */

function viewTtMe() {
  $('#app').innerHTML = `<section>${ttBack}<h2>حصصي</h2>
  <h3>اليوم</h3><div id="ttday"><p class="mu">جارٍ التحميل…</p></div>
  <button class="btn b2" data-act="ttrefresh">🔄 تحديث</button>
  <h3>جدولي الأسبوعي</h3><div id="ttwk"></div></section>`;
  ttLoadMe();
}

async function ttLoadMe() {
  const q = ME.role === 'admin' ? '?teacher=' + encodeURIComponent(ME.id) : '';
  const [a, b] = await Promise.all([req('/tt/today'), req('/tt/slots' + q)]);
  if (V !== 'ttme') return;
  const day = $('#ttday'), wk = $('#ttwk');
  if (!a || !a.ok) { day.innerHTML = ttFail; wk.innerHTML = ''; return; }
  const stText = { given: 'تم تسجيلها ✅', upcoming: 'لم تبدأ بعد', open: 'جارية الآن', late: 'انتهى وقتها ولم تُسجَّل' };
  const stCls = { given: 'ok', upcoming: '', open: 'wa', late: 'bad' };
  const d = a.d;
  day.innerHTML = d.off ? '<div class="card"><p class="mu">اليوم عطلة.</p></div>'
    : (d.slots.length ? `<div class="list">${d.slots.map(s => `<div class="row st" style="flex-wrap:wrap"><span class="bd ${stCls[s.state]}">${s.period_no}</span><span class="tx"><strong dir="auto">${esc(s.subject)} — ${esc(s.stage_name)}</strong><small>${esc(s.start_time)} – ${esc(s.end_time)} · ${stText[s.state]}</small></span>${s.can_give ? `<button class="btn" data-act="ttgive" data-id="${esc(s.id)}" style="margin:8px 0 0;width:100%">أعطيت الحصة</button>` : ''}</div>`).join('')}</div>` : '<p class="lead">لا توجد لك حصص اليوم.</p>');
  wk.innerHTML = b && b.ok ? ttDays(b.d.slots || [], { stage: true, teacher: false, del: false }) : ttFail;
}

async function ttGive(id) {
  if (!confirm('تأكيد: أعطيت هذه الحصة؟')) return;
  const r = await req('/tt/give', { slot: id });
  if (!r) return;
  if (!r.ok) { toast(r.d.error || 'تعذّر التسجيل'); return; }
  toast(r.d.already ? 'سُجّلت هذه الحصة من قبل' : 'تم تسجيل الحصة');
  ttLoadMe();
}

/* ================= الطالب وولي الأمر ================= */

async function viewTtView() {
  $('#app').innerHTML = `<section>${ttBack}<h2>جدول الحصص</h2><div id="ttv"><p class="mu">جارٍ التحميل…</p></div></section>`;
  const r = await req('/tt/slots');
  if (V !== 'ttview') return;
  $('#ttv').innerHTML = r && r.ok ? ttDays(r.d.slots || [], { stage: ME.role === 'parent', teacher: true, del: false }) : ttFail;
}

/* ================= الأحداث ================= */

const ACTT = {
  ttab: x => { ttSaveForm(); TTX.tab = x.dataset.t; viewTtAdm(); },
  ttsadd: ttAddSlot,
  ttsdel: x => ttDelSlot(x.dataset.id),
  ttpsave: ttSavePeriod,
  ttpdel: x => ttDelPeriod(x.dataset.no),
  ttoff: x => ttSetOff(x.dataset.on === '1'),
  ttgive: x => ttGive(x.dataset.id),
  ttrefresh: ttLoadMe
};
document.addEventListener('click', e => {
  const x = e.target.closest('[data-act]');
  if (!x) return;
  const h = ACTT[x.dataset.act];
  if (!h) return;
  e.stopImmediatePropagation();
  h(x);
});
document.addEventListener('change', e => {
  if (e.target.id === 'ttfs') { ttSaveForm(); TTX.fstage = e.target.value; ttLoadPlan(); }
});
