/* ---------- نطق عربي واضح للمساعد الصوتي ---------- */
/* يُحمَّل بعد tutor.js وقبل voice-actions.js */
/* يحوّل الأوقات والتواريخ والرموز إلى كلام عربي مفهوم، ويقرأ ببطء أوضح وبأفضل صوت عربي متاح */

(function () {
  'use strict';

  const SPEECH = { rate: 0.85, pitch: 1, volume: 1, chunk: 280 };
  window.ABC_VOICE = SPEECH; // يمكن تعديل السرعة: ABC_VOICE.rate = 0.8

  const ONES_M = ['صفر', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
  const ONES_F = ['', 'واحدة', 'اثنتان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثماني', 'تسع', 'عشر', 'إحدى عشرة', 'اثنتا عشرة', 'ثلاث عشرة', 'أربع عشرة', 'خمس عشرة', 'ست عشرة', 'سبع عشرة', 'ثماني عشرة', 'تسع عشرة'];
  const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  const HUND = ['', 'مئة', 'مئتان', 'ثلاثمئة', 'أربعمئة', 'خمسمئة', 'ستمئة', 'سبعمئة', 'ثمانمئة', 'تسعمئة'];
  const HOUR_ORD = ['', 'الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة', 'التاسعة', 'العاشرة', 'الحادية عشرة', 'الثانية عشرة'];
  const ORD = ['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  /* عدد أصلي مذكر حتى 9999 */
  function cardM(n) {
    if (n < 20) return ONES_M[n];
    if (n < 100) { const t = Math.floor(n / 10), u = n % 10; return u ? ONES_M[u] + ' و' + TENS[t] : TENS[t]; }
    if (n < 1000) { const h = Math.floor(n / 100), r = n % 100; return r ? HUND[h] + ' و' + cardM(r) : HUND[h]; }
    const th = Math.floor(n / 1000), r = n % 1000;
    const head = th === 1 ? 'ألف' : th === 2 ? 'ألفان' : th <= 10 ? ONES_M[th] + ' آلاف' : cardM(th) + ' ألفًا';
    return r ? head + ' و' + cardM(r) : head;
  }

  const TENS_ACC = ['', '', 'عشرين', 'ثلاثين', 'أربعين', 'خمسين'];

  /* عدد مؤنث 1..59 للدقائق. acc = منصوب بعد إلا: خمس وعشرين دقيقة */
  function cardF(n, acc) {
    if (n < 20) return ONES_F[n];
    const t = Math.floor(n / 10), u = n % 10, tens = acc ? TENS_ACC[t] : TENS[t];
    return u ? (u === 1 ? 'إحدى' : ONES_F[u]) + ' و' + tens : tens;
  }

  function minutesPhrase(n, acc) {
    if (n === 1) return 'دقيقة واحدة';
    if (n === 2) return acc ? 'دقيقتين' : 'دقيقتان';
    return cardF(n, acc) + (n <= 10 ? ' دقائق' : ' دقيقة');
  }

  function ordDay(n) {
    const u = n % 10, ordU = x => (x === 1 ? 'الحادي' : ORD[x]);
    if (n <= 10) return ORD[n];
    if (n < 20) return ordU(n - 10) + ' عشر';
    if (n === 20) return 'العشرون';
    if (n === 30) return 'الثلاثون';
    return ordU(u) + ' و' + (n < 30 ? 'العشرون' : 'الثلاثون');
  }

  function spokenTime(h, m, lead) {
    const h12 = (h % 12) || 12, nx = (h12 % 12) + 1;
    let s;
    if (m === 0) s = HOUR_ORD[h12];
    else if (m === 15) s = HOUR_ORD[h12] + ' والربع';
    else if (m === 30) s = HOUR_ORD[h12] + ' والنصف';
    else if (m === 45) s = HOUR_ORD[nx] + ' إلا ربعًا';
    else if (m < 30) s = HOUR_ORD[h12] + ' و' + minutesPhrase(m);
    else s = HOUR_ORD[nx] + ' إلا ' + minutesPhrase(60 - m, true);
    return (lead ? 'الساعة ' : '') + s;
  }

  function spokenDate(y, mo, d) {
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const wd = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
    return 'يوم ' + WEEKDAYS[wd] + '، ' + ordDay(d) + ' من ' + MONTHS[mo - 1] + '، ' + cardM(y);
  }

  const T = '([01]?\\d|2[0-3]):([0-5]\\d)';
  const RANGE = new RegExp('(?:من\\s+)?(?:الساعة\\s*)?' + T + '\\s*(?:إلى|[–—-])\\s*(?:الساعة\\s*)?' + T, 'g');
  const SINGLE = new RegExp('(?:الساعة\\s*)?(?<![\\d:])' + T + '(?![\\d:])', 'g');

  /* يحوّل النص المكتوب إلى نص مناسب للنطق. النص غير العربي يبقى كما هو */
  function arSpeakable(text) {
    let s = String(text == null ? '' : text);
    if (!/[\u0600-\u06FF]/.test(s)) return s;

    s = s.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m, y, mo, d) => spokenDate(+y, +mo, +d) || m);

    s = s.replace(RANGE, (m, h1, m1, h2, m2) =>
      'من ' + spokenTime(+h1, +m1, true) + ' إلى ' + spokenTime(+h2, +m2, false));
    s = s.replace(SINGLE, (m, h, mi) => spokenTime(+h, +mi, true));

    s = s.replace(/(\d+(?:\.\d+)?)\s*%/g, '$1 بالمئة');
    s = s.replace(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g, '$1 من $2');

    s = s.replace(/(^|[\s(،:])أ\.\s*/g, '$1الأستاذ ');
    s = s.replace(/(^|[\s(،:])د\.\s*/g, '$1الدكتور ');

    s = s.replace(/\bHey ABC\b/gi, 'هاي إيه بي سي').replace(/\bABC\b/g, 'إيه بي سي').replace(/\bGemini\b/gi, 'جيميناي');

    s = s.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '');
    s = s.replace(/\s*[—–·•|→←]+\s*/g, '، ');
    s = s.replace(/[*_#`~^<>]+/g, '');
    s = s.replace(/\n+/g, '. ');
    s = s.replace(/\s{2,}/g, ' ').replace(/(،\s*){2,}/g, '، ').replace(/،\s*\./g, '.').replace(/\.\s*\./g, '.');
    return s.trim();
  }

  function chunks(text) {
    const parts = text.split(/(?<=[.!?؟…])\s+/), out = [];
    let cur = '';
    parts.forEach(p => {
      if ((cur + ' ' + p).trim().length > SPEECH.chunk && cur) { out.push(cur.trim()); cur = p; }
      else cur = (cur + ' ' + p).trim();
    });
    if (cur) out.push(cur.trim());
    return out.length ? out : [text];
  }

  let gen = 0, arIndex = null;

  async function pluginVoiceIndex(P) {
    if (arIndex !== null) return arIndex;
    arIndex = -1;
    try {
      if (P.TextToSpeech.getSupportedVoices) {
        const r = await P.TextToSpeech.getSupportedVoices();
        const vs = (r && r.voices) || [];
        let i = vs.findIndex(v => /^ar[-_]SA/i.test(v.lang || ''));
        if (i < 0) i = vs.findIndex(v => /^ar/i.test(v.lang || ''));
        arIndex = i;
      }
    } catch (e) { /* نكمل بالصوت الافتراضي */ }
    return arIndex;
  }

  function webVoice() {
    try {
      const vs = window.speechSynthesis.getVoices() || [];
      return vs.find(v => /^ar[-_]SA/i.test(v.lang)) || vs.find(v => /^ar/i.test(v.lang)) || null;
    } catch (e) { return null; }
  }

  async function speakPart(text, lang, token) {
    if (token !== gen) return;
    const P = (typeof CAPP === 'function') ? CAPP() : (window.Capacitor && window.Capacitor.Plugins) || {};

    if (P.TextToSpeech) {
      const opts = { text, lang, rate: lang === 'ar-SA' ? SPEECH.rate : 0.95, pitch: SPEECH.pitch, volume: SPEECH.volume, category: 'ambient' };
      if (lang === 'ar-SA') {
        const idx = await pluginVoiceIndex(P);
        if (idx >= 0) opts.voice = idx;
      }
      await Promise.race([Promise.resolve(P.TextToSpeech.speak(opts)), new Promise(r => setTimeout(r, 30000))]);
      return;
    }

    if (window.speechSynthesis) {
      await new Promise(res => {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang;
        u.rate = lang === 'ar-SA' ? SPEECH.rate : 0.95;
        u.pitch = SPEECH.pitch;
        const v = lang === 'ar-SA' ? webVoice() : null;
        if (v) u.voice = v;
        u.onend = res; u.onerror = res;
        setTimeout(res, 30000);
        window.speechSynthesis.speak(u);
      });
    }
  }

  function stopAll() {
    gen++;
    try {
      const P = (typeof CAPP === 'function') ? CAPP() : {};
      if (P.TextToSpeech && P.TextToSpeech.stop) P.TextToSpeech.stop();
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch (e) { /* لا شيء */ }
  }

  /* ينطق النص بوضوح ويعيد وعدًا ينتهي عند انتهاء الكلام */
  async function speakClear(text) {
    const raw = String(text == null ? '' : text);
    if (!raw.trim()) return;
    const lang = /[\u0600-\u06FF]/.test(raw) ? 'ar-SA' : 'en-US';
    stopAll();
    const token = gen;
    try {
      for (const part of chunks(arSpeakable(raw))) {
        if (token !== gen) return;
        await speakPart(part, lang, token);
      }
    } catch (e) {
      console.error('ABC speakClear error:', e);
    }
  }

  window.arSpeakable = arSpeakable;
  window.speakClear = speakClear;

  /* استبدال say و stopSay في tutor.js ليستفيد منهما كل التطبيق */
  try {
    const legacySay = window.say;
    window.say = function (text) {
      if (!text) return;
      speakClear(text).catch(() => { if (typeof legacySay === 'function') legacySay(text); });
    };
    window.stopSay = stopAll;
  } catch (e) {
    console.error('ABC voice override error:', e);
  }

  /* التنقل الصوتي إلى جدول الحصص حسب دور المستخدم */
  try {
    if (typeof AI_VIEWS === 'object' && !Object.prototype.hasOwnProperty.call(AI_VIEWS, 'tt')) {
      Object.defineProperty(AI_VIEWS, 'tt', {
        enumerable: true,
        get() {
          const r = (typeof ME !== 'undefined' && ME) ? ME.role : '';
          return r === 'admin' ? 'ttadm' : (r === 'teacher' ? 'ttme' : 'ttview');
        }
      });
    }
  } catch (e) {
    console.error('ABC voice nav error:', e);
  }
})();
