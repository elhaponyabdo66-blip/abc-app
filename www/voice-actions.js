/* ---------- ABC Voice Actions ---------- */
/* يُحمَّل بعد tutor.js وقبل main.js */

const _nrm = s => String(s || '')
  .replace(/[\u064B-\u0652\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/\s+/g, ' ').trim().toLowerCase();

const _day = () => new Date(Date.now() + 7200000)
  .toISOString().slice(0, 10);

const YES = /^(نعم|ايوه|اي|تمام|موافق|نفذ|اكد|تاكيد|yes|ok|okay|sure|confirm)/;
const NO = /^(لا|الغ|الغاء|توقف|no|cancel|stop)/;

const ST_AR = {
  p: 'حاضر',
  a: 'غائب',
  l: 'متأخر',
  e: 'غائب بعذر'
};

/* ---------- القراءة الصوتية ---------- */

function sayWait(text) {
  /* النطق الواضح من arabic-voice.js: تحويل الأوقات والتواريخ وقراءة بطيئة وبصوت عربي */
  if (typeof speakClear === 'function') {
    const after = () => new Promise(r => setTimeout(r, 300));
    return speakClear(text).then(after, after);
  }

  return sayWaitLegacy(text);
}

function sayWaitLegacy(text) {
  return new Promise(res => {
    if (!text) return res();

    const lang = isAr(text) ? 'ar-SA' : 'en-US';
    const P = CAPP();
    let finished = false;

    const done = () => {
      if (finished) return;
      finished = true;
      clearTimeout(guard);
      setTimeout(res, 300);
    };

    const guard = setTimeout(done, 25000);

    try {
      if (P.TextToSpeech) {
        if (P.TextToSpeech.stop) P.TextToSpeech.stop();

        Promise.resolve(
          P.TextToSpeech.speak({
            text,
            lang,
            rate: 0.95,
            pitch: 1,
            volume: 1,
            category: 'ambient'
          })
        ).then(done, done);

        return;
      }

      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();

        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang;
        u.rate = 0.95;
        u.onend = done;
        u.onerror = done;

        window.speechSynthesis.speak(u);
        return;
      }
    } catch (e) {
      console.error('ABC TTS error:', e);
    }

    done();
  });
}

/* ---------- الإعلان ---------- */

async function prepAnnouncement(p) {
  if (!p.title || !p.body) {
    return {
      err: 'لم أفهم عنوان الإعلان أو نصه. أعد الأمر بوضوح.'
    };
  }

  const to = p.stage == null
    ? 'لجميع الصفوف'
    : 'إلى ' + (STAGES[p.stage] || 'الصف المحدد');

  return {
    summary:
      'سأنشر إعلانًا ' + to +
      ' بعنوان: ' + p.title +
      '. والنص: ' + p.body + '.',

    run: async () => {
      const r = await req(
        '/ann/post',
        {
          title: p.title,
          body: p.body,
          stage: p.stage,
          push: true
        },
        30000
      );

      return r && r.ok
        ? 'تم نشر الإعلان.'
        : ((r && r.d && r.d.error) || 'تعذّر نشر الإعلان.');
    }
  };
}

/* ---------- تسجيل الحضور ---------- */

async function prepAttendance(p) {
  if (p.stage == null) {
    return {
      err: 'لم أسمع الصف. قل مثلًا: سجّل غياب أحمد في الصف الثالث.'
    };
  }

  if (!Array.isArray(p.names)) {
    return {
      err: 'لم تصل أسماء الطلاب بصورة صحيحة. أعد الأمر.'
    };
  }

  if (p.names.length && !p.status) {
    return {
      err: 'لم أفهم حالة الحضور: حاضر أو غائب أو متأخر.'
    };
  }

  if (!p.names.length && !p.rest_status) {
    return {
      err: 'لم أسمع أسماء الطلاب أو حالة بقية الصف.'
    };
  }

  const day = p.day || _day();

  const g = await req(
    '/att?day=' + encodeURIComponent(day) +
    '&stage=' + encodeURIComponent(p.stage),
    undefined,
    30000
  );

  if (!g || !g.ok || !g.d ||
      !Array.isArray(g.d.students)) {
    return {
      err: 'تعذّر جلب قائمة الصف.'
    };
  }

  const list = g.d.students;

  if (!list.length) {
    return {
      err: 'لا يوجد طلاب في هذا الصف.'
    };
  }

  const named = new Map();
  const miss = [];
  const amb = [];

  p.names.forEach(n => {
    const q = _nrm(n);

    let hits = list.filter(
      s => _nrm(s.name) === q
    );

    if (!hits.length) {
      hits = list.filter(
        s => _nrm(s.name).includes(q)
      );
    }

    if (hits.length === 1) {
      named.set(hits[0].id, hits[0]);
    } else if (hits.length > 1) {
      amb.push(n);
    } else {
      miss.push(n);
    }
  });

  if (miss.length) {
    return {
      err: 'لم أجد في هذا الصف: ' +
        miss.join('، ') + '.'
    };
  }

  if (amb.length) {
    return {
      err: 'الاسم ' + amb.join('، ') +
        ' يطابق أكثر من طالب. قل الاسم الكامل.'
    };
  }

  const marks = [];

  named.forEach(s => {
    marks.push({
      id: s.id,
      s: p.status,
      note: ''
    });
  });

  let rest = 0;

  if (p.rest_status) {
    list.forEach(s => {
      if (!named.has(s.id)) {
        marks.push({
          id: s.id,
          s: p.rest_status,
          note: ''
        });

        rest++;
      }
    });
  }

  const parts = [];

  if (named.size) {
    parts.push(
      [...named.values()]
        .map(s => s.name)
        .join(' و') +
      ' ' + ST_AR[p.status]
    );
  }

  if (rest) {
    parts.push(
      'وبقية الطلاب وعددهم ' +
      rest + '، ' +
      ST_AR[p.rest_status]
    );
  }

  const summary =
    'سأسجّل ' +
    parts.join('، ') +
    ' في ' +
    (STAGES[p.stage] || 'الصف') +
    (p.day ? ' بتاريخ ' + p.day : ' اليوم') +
    '.';

  return {
    summary,

    run: async () => {
      const r = await req(
        '/att',
        {
          day,
          marks
        },
        30000
      );

      return r && r.ok
        ? 'تم حفظ الحضور لـ ' +
          ((r.d && r.d.saved) || marks.length) +
          ' طالبًا.'
        : ((r && r.d && r.d.error) ||
          'تعذّر حفظ الحضور.');
    }
  };
}

/* ---------- إدارة الامتحان ---------- */

async function prepExam(p) {
  if (!p.code) {
    return {
      err: 'قل رمز الامتحان المكوّن من ستة أرقام.'
    };
  }

  if (!/^\d{6}$/.test(String(p.code))) {
    return {
      err: 'رمز الامتحان يجب أن يتكون من ستة أرقام.'
    };
  }

  return {
    summary:
      'سأغلق الامتحان صاحب الرمز ' +
      p.code.split('').join(' ') +
      '. ولن يستطيع طلاب جدد الدخول إليه.',

    run: async () => {
      const r = await req(
        '/exam/close',
        { code: p.code },
        30000
      );

      return r && r.ok
        ? 'تم إغلاق الامتحان.'
        : ((r && r.d && r.d.error) ||
          'تعذّر إغلاق الامتحان.');
    }
  };
}

/* ---------- تسجيل الدرجات ---------- */

async function prepGrade(p) {
  if (!p.name) {
    return { err: 'لم أسمع اسم الطالب.' };
  }

  if (p.score == null || p.max == null) {
    return {
      err: 'قل الدرجة والدرجة العظمى، مثلًا: ثمانية عشر من عشرين.'
    };
  }

  if (
    !Number.isFinite(Number(p.score)) ||
    !Number.isFinite(Number(p.max)) ||
    Number(p.score) < 0 ||
    Number(p.score) > Number(p.max)
  ) {
    return {
      err: 'الدرجة يجب أن تكون بين صفر والدرجة العظمى.'
    };
  }

  const title = p.title || 'تقييم';

  const g = await req(
    '/roster' +
    (p.stage != null ? '?stage=' + p.stage : ''),
    undefined,
    30000
  );

  if (!g || !g.ok || !g.d ||
      !Array.isArray(g.d.students)) {
    return {
      err: 'تعذّر جلب قائمة الطلاب.'
    };
  }

  const q = _nrm(p.name);

  let hits = g.d.students.filter(
    s => _nrm(s.name) === q
  );

  if (!hits.length) {
    hits = g.d.students.filter(
      s => _nrm(s.name).includes(q)
    );
  }

  if (!hits.length) {
    return {
      err: 'لم أجد طالبًا بهذا الاسم.'
    };
  }

  if (hits.length > 1) {
    return {
      err: 'وجدت أكثر من طالب بهذا الاسم. قل الاسم كاملًا أو اذكر الصف.'
    };
  }

  const s = hits[0];

  return {
    summary:
      'سأسجّل للطالب ' +
      s.name +
      ' درجة ' + p.score +
      ' من ' + p.max +
      ' في ' + title + '.',

    run: async () => {
      const r = await req(
        '/grade',
        {
          student: s.id,
          title,
          score: Number(p.score),
          max: Number(p.max)
        },
        30000
      );

      return r && r.ok
        ? 'تم حفظ الدرجة.'
        : ((r && r.d && r.d.error) ||
          'تعذّر حفظ الدرجة.');
    }
  };
}

/* ---------- ربط الأوامر ---------- */

const PREP = {
  publish_announcement: prepAnnouncement,
  attendance: prepAttendance,
  exam_management: prepExam,
  grade_entry: prepGrade
};

const SOFT_NAV = {
  lesson_management: 'lessons',
  user_management: 'users'
};

/* ---------- التأكيد الصوتي ---------- */

/* pr = { err } أو { summary, run }: يقرأ الملخص، ينتظر نعم أو لا، وينفذ run عند التأكيد */
async function confirmAndRun(pr) {
  if (pr.err) {
    await sayWait(pr.err);
    return;
  }

  for (let i = 0; i < 2; i++) {
    await sayWait(
      i
        ? 'لم أفهم ردك. قل نعم للتنفيذ أو لا للإلغاء.'
        : pr.summary + ' هل أنفذ؟ قل نعم أو لا.'
    );

    let answer = '';

    try {
      answer = _nrm(await listen('ar-SA'));
    } catch (e) {
      console.error('ABC confirmation listening error:', e);
    }

    if (YES.test(answer)) {
      let message;

      try {
        message = await pr.run();
      } catch (e) {
        console.error('ABC action error:', e);
        message = 'حدث خطأ أثناء التنفيذ.';
      }

      toast(message);
      await sayWait(message);
      return;
    }

    if (NO.test(answer)) {
      await sayWait('تم الإلغاء. لم أنفذ شيئًا.');
      return;
    }
  }

  await sayWait(
    'لم أسمع تأكيدًا، لذلك لم أنفذ أي شيء.'
  );
}

/* المسار القديم: تجهيز الأمر من الواجهة (يُستخدم إن لم تدعم نسخة الخادم التنفيذ) */
async function runConfirmed(prep, params) {
  await confirmAndRun(await prep(params));
}

/* المسار الجديد: الخادم جهّز المعاينة وهو الذي ينفذ بعد التأكيد ويعيد التحقق من الصلاحيات */
async function runServerSide(d) {
  const summary = String(d.reply || '')
    .replace(/\s*هل تؤكد\s*[؟?]?\s*$/, '')
    .trim();

  await confirmAndRun({
    summary,

    run: async () => {
      const r = await req(
        d.execute,
        {
          intent: d.intent,
          params: d.params || {},
          confirm: true
        },
        30000
      );

      const x = r && r.d;

      return (x && (x.reply || x.error)) ||
        'تعذّر تنفيذ الأمر.';
    }
  });
}

/* ---------- التنقل السريع ---------- */

const _NAVW = {
  home: ['الرئيسية'],
  lib: ['المكتبة'],
  games: ['الألعاب'],
  exam: ['الامتحانات', 'الامتحان'],
  lessons: ['الدروس', 'التحضير'],
  att: ['الحضور', 'الغياب'],
  grd: ['الدرجات'],
  track: ['المتابعة', 'متابعة الطلاب'],
  alerts: ['التنبيهات'],
  ann: ['الإعلانات', 'الاعلانات'],
  users: ['المستخدمين', 'إدارة المستخدمين'],
  report: ['التقارير'],
  kids: ['الأبناء'],
  tt: ['جدول الحصص', 'الجدول', 'حصصي']
};

function quickNav(cmd) {
  const t = _nrm(cmd);

  /* أفعال الفتح الصريحة فقط. وريني واعرض تُترك للخادم لأنها غالبًا سؤال عن بيانات */
  if (!/^(افتح|اذهب|روح|خذني)/.test(t)) {
    return false;
  }

  for (const k in _NAVW) {
    if (
      _NAVW[k].some(w => t.includes(_nrm(w))) &&
      Object.prototype.hasOwnProperty.call(AI_VIEWS, k)
    ) {
      V = AI_VIEWS[k];
      render();
      window.scrollTo(0, 0);
      say('تم فتح الصفحة.');
      return true;
    }
  }

  return false;
}

/* ---------- المساعد الصوتي الرئيسي ---------- */

smartVoiceCommand = async function(command) {
  command = String(command || '').trim();

  if (command.length < 2) {
    say('لم أسمع أمرًا واضحًا. حاول مرة أخرى.');
    return;
  }

  /* التنقل الصريح فقط */
  if (quickNav(command)) return;

  let r = null;

  try {
    r = await req(
      '/assistant/command',
      { q: command },
      60000
    );
  } catch (e) {
    console.error('ABC assistant request error:', e);
  }

  if (!r || !r.ok || !r.d) {
    if (localVoiceCommand(command)) return;

    const why =
      (r && r.d && r.d.error)
        ? r.d.error
        : (r
            ? 'رفض الخادم الطلب (' + (r.s || r.status || '') + ')'
            : 'تعذر الاتصال بالخادم');

    say('تعذر تنفيذ الأمر: ' + why);
    return;
  }

  const d = r.d;
  const reply = String(d.reply || '').trim();

  /*
   * أولوية الأوامر الإدارية التي تتطلب تأكيدًا.
   * يجب فحصها قبل التنقل حتى لا يفتح صفحة الحضور فقط.
   */
  if (d.requiresConfirmation) {
    /* نسخة الخادم الجديدة: معاينة وتنفيذ من الخادم */
    if (d.execute && d.intent) {
      await runServerSide(d);
      return;
    }

    /* نسخة الخادم القديمة: التجهيز والتنفيذ من الواجهة */
    const prep = PREP[d.intent];

    if (prep) {
      await runConfirmed(prep, d.params || {});
    } else {
      say(
        'فهمت أنك تريد تنفيذ إجراء إداري، ' +
        'لكن هذا الإجراء غير مربوط بالتنفيذ الصوتي بعد.'
      );
    }

    return;
  }

  /* استعلامات القراءة فقط */
  if (d.executed && d.action === 'answer') {
    say(reply || 'لا توجد نتيجة.');
    return;
  }

  /* التنقل الذي أعاده الخادم */
  if (d.action === 'navigate') {
    const t = String(d.target || '');

    if (Object.prototype.hasOwnProperty.call(AI_VIEWS, t)) {
      V = AI_VIEWS[t];
      render();
      window.scrollTo(0, 0);
      say(reply || 'تم فتح الصفحة.');
    } else {
      say(reply || 'الصفحة المطلوبة غير متاحة.');
    }

    return;
  }

  /* صفحات تفتح فقط ليكمل المستخدم منها */
  const soft = SOFT_NAV[d.intent];

  if (soft) {
    if (Object.prototype.hasOwnProperty.call(AI_VIEWS, soft)) {
      V = AI_VIEWS[soft];
      render();
      window.scrollTo(0, 0);
      say('فتحت الصفحة لتكمل منها.');
    } else {
      say('الصفحة المطلوبة غير متاحة.');
    }

    return;
  }

  say(reply || 'كيف يمكنني مساعدتك؟');
};
