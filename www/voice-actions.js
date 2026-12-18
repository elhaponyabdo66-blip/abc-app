/* ---------- تنفيذ الأوامر الصوتية بعد التأكيد الصوتي ---------- */
/* يُحمَّل بعد tutor.js وقبل main.js */

const _nrm = s => String(s || '')
  .replace(/[\u064B-\u0652\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/\s+/g, ' ').trim().toLowerCase();
const _day = () => new Date(Date.now() + 7200000).toISOString().slice(0, 10);

const YES = /^(نعم|ايوه|اي|تمام|موافق|نفذ|اكد|تاكيد|yes|ok|okay|sure|confirm)/;
const NO = /^(لا|الغ|الغاء|توقف|no|cancel|stop)/;
const ST_AR = { p: 'حاضر', a: 'غائب', l: 'متأخر', e: 'غائب بعذر' };

/* قراءة بصوت عالٍ مع الانتظار حتى ينتهي الكلام، كي لا يلتقط الميكروفون صوت التطبيق */
function sayWait(text) {
  return new Promise(res => {
    if (!text) { res(); return; }
    const lang = isAr(text) ? 'ar-SA' : 'en-US', P = CAPP();
    const guard = setTimeout(res, 25000);
    const done = () => { clearTimeout(guard); setTimeout(res, 300); };
    try {
      if (P.TextToSpeech) {
        if (P.TextToSpeech.stop) P.TextToSpeech.stop();
        Promise.resolve(P.TextToSpeech.speak({ text, lang, rate: 0.95, pitch: 1, volume: 1, category: 'ambient' })).then(done, done);
        return;
      }
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang; u.rate = 0.95; u.onend = done; u.onerror = done;
        window.speechSynthesis.speak(u);
        return;
      }
    } catch (e) { }
    done();
  });
}

/* ---------- تجهيز كل أمر: يرجع ملخصًا يُقرأ للمستخدم ودالة تنفيذ ---------- */

async function prepAnnouncement(p) {
  if (!p.title || !p.body) return { err: 'لم أفهم عنوان الإعلان أو نصه. أعد الأمر بوضوح.' };
  const to = p.stage == null ? 'لجميع الصفوف' : 'إلى ' + (STAGES[p.stage] || 'الصف المحدد');
  return {
    summary: 'سأنشر إعلانًا ' + to + ' بعنوان: ' + p.title + '. والنص: ' + p.body + '.',
    run: async () => {
      const r = await req('/ann/post', { title: p.title, body: p.body, stage: p.stage }, 30000);
      return r && r.ok ? 'تم نشر الإعلان.' : ((r && r.d && r.d.error) || 'تعذّر نشر الإعلان.');
    }
  };
}

async function prepAttendance(p) {
  if (p.stage == null) return { err: 'لم أسمع الصف. قل مثلًا: سجّل غياب أحمد في الصف الثالث.' };
  if (p.names.length && !p.status) return { err: 'لم أفهم حالة الحضور: حاضر أو غائب أو متأخر.' };
  if (!p.names.length && !p.rest_status) return { err: 'لم أسمع أسماء الطلاب.' };
  const day = p.day || _day();
  const g = await req('/att?day=' + day + '&stage=' + p.stage, null, 30000);
  if (!g || !g.ok || !g.d || !Array.isArray(g.d.students)) return { err: 'تعذّر جلب قائمة الصف.' };
  const list = g.d.students;
  if (!list.length) return { err: 'لا يوجد طلاب في هذا الصف.' };

  const named = new Map(), miss = [], amb = [];
  p.names.forEach(n => {
    const q = _nrm(n);
    let hits = list.filter(s => _nrm(s.name) === q);
    if (!hits.length) hits = list.filter(s => _nrm(s.name).includes(q));
    if (hits.length === 1) named.set(hits[0].id, hits[0]);
    else if (hits.length > 1) amb.push(n);
    else miss.push(n);
  });
  if (miss.length) return { err: 'لم أجد في هذا الصف: ' + miss.join('، ') + '.' };
  if (amb.length) return { err: 'الاسم ' + amb.join('، ') + ' يطابق أكثر من طالب. قل الاسم الكامل.' };

  const marks = [];
  named.forEach(s => marks.push({ id: s.id, s: p.status, note: '' }));
  let rest = 0;
  if (p.rest_status) list.forEach(s => { if (!named.has(s.id)) { marks.push({ id: s.id, s: p.rest_status, note: '' }); rest++; } });

  let summary = 'سأسجّل ';
  const parts = [];
  if (named.size) parts.push([...named.values()].map(s => s.name).join(' و') + ' ' + ST_AR[p.status]);
  if (rest) parts.push('وبقية الطلاب، وعددهم ' + rest + '، ' + ST_AR[p.rest_status]);
  summary += parts.join('، ') + ' في ' + (STAGES[p.stage] || 'الصف') + (p.day ? ' بتاريخ ' + p.day : ' اليوم') + '.';

  return {
    summary,
    run: async () => {
      const r = await req('/att', { day, marks }, 30000);
      return r && r.ok ? 'تم حفظ الحضور لـ ' + ((r.d && r.d.saved) || marks.length) + ' طالبًا.' : ((r && r.d && r.d.error) || 'تعذّر حفظ الحضور.');
    }
  };
}

async function prepExam(p) {
  if (!p.code) return { err: 'قل رمز الامتحان المكوّن من ستة أرقام.' };
  return {
    summary: 'سأغلق الامتحان صاحب الرمز ' + p.code.split('').join(' ') + '. ولن يستطيع طلاب جدد الدخول إليه.',
    run: async () => {
      const r = await req('/exam/close', { code: p.code }, 30000);
      return r && r.ok ? 'تم إغلاق الامتحان.' : ((r && r.d && r.d.error) || 'تعذّر إغلاق الامتحان.');
    }
  };
}

/* تسجيل درجة طالب بالصوت: مثال «سجّل لأحمد علي 18 من 20 في اختبار الشهر» */
async function prepGrade(p) {
  if (!p.name) return { err: 'لم أسمع اسم الطالب.' };
  if (p.score == null || p.max == null) return { err: 'قل الدرجة والدرجة العظمى، مثلًا: ثمانية عشر من عشرين.' };
  if (p.score < 0 || p.score > p.max) return { err: 'الدرجة يجب أن تكون بين صفر والدرجة العظمى.' };
  const title = p.title || 'تقييم';
  const g = await req('/roster' + (p.stage != null ? '?stage=' + p.stage : ''), null, 30000);
  if (!g || !g.ok || !g.d || !Array.isArray(g.d.students)) return { err: 'تعذّر جلب قائمة الطلاب.' };
  const q = _nrm(p.name);
  let hits = g.d.students.filter(s => _nrm(s.name) === q);
  if (!hits.length) hits = g.d.students.filter(s => _nrm(s.name).includes(q));
  if (!hits.length) return { err: 'لم أجد طالبًا بهذا الاسم.' };
  if (hits.length > 1) return { err: 'وجدت أكثر من طالب بهذا الاسم. قل الاسم كاملًا أو اذكر الصف.' };
  const s = hits[0];
  return {
    summary: 'سأسجّل للطالب ' + s.name + ' درجة ' + p.score + ' من ' + p.max + ' في ' + title + '.',
    run: async () => {
      const r = await req('/grade', { student: s.id, title, score: p.score, max: p.max }, 30000);
      return r && r.ok ? 'تم حفظ الدرجة.' : ((r && r.d && r.d.error) || 'تعذّر حفظ الدرجة.');
    }
  };
}

const PREP = {
  publish_announcement: prepAnnouncement,
  attendance: prepAttendance,
  exam_management: prepExam,
  grade_entry: prepGrade
};

/* أوامر تفتح صفحتها فقط ليكمل المستخدم منها */
const SOFT_NAV = { lesson_management: 'lessons', user_management: 'users' };

/* اقرأ الملخص، انتظر نعم أو لا، ثم نفّذ */
async function runConfirmed(prep, params) {
  const pr = await prep(params);
  if (pr.err) { await sayWait(pr.err); return; }
  for (let i = 0; i < 2; i++) {
    await sayWait(i ? 'لم أفهم ردك. قل نعم للتنفيذ أو لا للإلغاء.' : pr.summary + ' هل أنفذ؟ قل نعم أو لا.');
    const a = _nrm(await listen('ar-SA'));
    if (YES.test(a)) {
      let m;
      try { m = await pr.run(); } catch (e) { console.error(e); m = 'حدث خطأ أثناء التنفيذ.'; }
      toast(m);
      await sayWait(m);
      return;
    }
    if (NO.test(a)) { await sayWait('تم الإلغاء. لم أنفذ شيئًا.'); return; }
  }
  await sayWait('لم أسمع تأكيدًا، لذلك لم أنفذ أي شيء.');
}

/* ---------- استبدال smartVoiceCommand بنسخة تنفّذ ---------- */

/* فتح الصفحات محليًا وبسرعة دون الخادم */
const _NAVW = {
  home: ['الرئيسية'], lib: ['المكتبة'], games: ['الألعاب'], exam: ['الامتحانات', 'الامتحان'],
  lessons: ['الدروس', 'التحضير'], att: ['الحضور', 'الغياب'], grd: ['الدرجات'],
  track: ['المتابعة', 'متابعة الطلاب'], alerts: ['التنبيهات'], ann: ['الإعلانات', 'الاعلانات'],
  users: ['المستخدمين', 'إدارة المستخدمين'], report: ['التقارير'], kids: ['الأبناء']
};
function quickNav(cmd) {
  const t = _nrm(cmd);
  if (!/^(افتح|اذهب|روح|خذني|وريني|ورني|اعرض)/.test(t)) return false;
  for (const k in _NAVW) {
    if (_NAVW[k].some(w => t.includes(_nrm(w))) && Object.prototype.hasOwnProperty.call(AI_VIEWS, k)) {
      V = AI_VIEWS[k];
      render();
      window.scrollTo(0, 0);
      say('تم فتح الصفحة.');
      return true;
    }
  }
  return false;
}

smartVoiceCommand = async function (command) {
  command = String(command || '').trim();
  if (command.length < 2) { say('لم أسمع أمرًا واضحًا. حاول مرة أخرى.'); return; }
  if (quickNav(command)) return;

  let r = null;
  try { r = await req('/assistant/command', { q: command }, 60000); } catch (e) { console.error(e); }

  if (!r || !r.ok || !r.d) {
    if (localVoiceCommand(command)) return;
    const why = (r && r.d && r.d.error) ? r.d.error : (r ? 'رفض الخادم الطلب (' + (r.s || r.status || '') + ')' : 'تعذر الاتصال بالخادم');
    say('تعذر تنفيذ الأمر: ' + why);
    return;
  }

  const d = r.d, reply = String(d.reply || '').trim();

  if (d.action === 'navigate') {
    const t = String(d.target || '');
    if (Object.prototype.hasOwnProperty.call(AI_VIEWS, t)) {
      V = AI_VIEWS[t];
      render();
      window.scrollTo(0, 0);
      say(reply || 'تم فتح الصفحة.');
    } else {
      say(reply || 'فهمت طلبك، لكن الصفحة المطلوبة غير متاحة.');
    }
    return;
  }

  /* استعلامات يقرؤها الخادم من القاعدة (حضور، درجات طالب، أبناء): نقرأ النتيجة فقط */
  if (d.executed && d.action === 'answer') { say(reply || 'لا توجد نتيجة.'); return; }

  /* أوامر تفتح صفحتها فقط */
  const soft = SOFT_NAV[d.intent];
  if (soft) {
    if (Object.prototype.hasOwnProperty.call(AI_VIEWS, soft)) {
      V = AI_VIEWS[soft];
      render();
      window.scrollTo(0, 0);
      say('فتحت الصفحة لتكمل منها.');
    } else {
      say('فهمت طلبك، لكن الصفحة المطلوبة غير متاحة.');
    }
    return;
  }

  if (d.requiresConfirmation) {
    const prep = PREP[d.intent];
    if (prep) await runConfirmed(prep, d.params || {});
    else say('هذا الأمر لم يُربط بالتنفيذ الصوتي بعد.');
    return;
  }

  say(reply || 'كيف يمكنني مساعدتك؟');
};
