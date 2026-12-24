/* ---------- Hey ABC: تفعيل الاستماع تلقائيًا مع مؤشر حالة وتشخيص ---------- */
/* يُحمَّل بعد tutor.js و arabic-voice.js وقبل voice-actions.js */

(function () {
  'use strict';

  const KEY = 'abc_hey_enabled';     // '0' إذا أوقفه المستخدم بنفسه
  const MAX_FAILS = 5;               // بعدها نتوقف حتى يرجع التطبيق للواجهة
  const WATCH_MS = 20000;

  let chip = null;
  let failures = 0;
  let state = 'off';                 // on | off | mic | stopped
  let last = '';

  const isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const enabled = () => { try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; } };
  const loggedIn = () => typeof ME !== 'undefined' && ME && !ME.must_change;

  const TEXT = {
    on: ['هاي ABC شغّال', '#0b5d4b'],
    off: ['هاي ABC غير نشط', '#8a6d00'],
    mic: ['يلزم إذن الميكروفون', '#b3261e'],
    stopped: ['هاي ABC متوقف', '#555']
  };

  function paint() {
    if (!chip) return;
    const show = isNative() && loggedIn();
    chip.style.display = show ? 'block' : 'none';
    const t = TEXT[state] || TEXT.off;
    chip.textContent = '🎙️ ' + t[0];
    chip.style.background = t[1];
  }

  function setState(s, why) {
    state = s;
    if (why !== undefined) last = String(why).slice(0, 160);
    paint();
  }

  window.heyDiag = function () {
    return JSON.stringify({
      state, enabled: enabled(), failures, last,
      started: typeof heyABCStarted !== 'undefined' ? heyABCStarted : null,
      native: isNative(), visible: document.visibilityState
    });
  };

  /* إذن الميكروفون قبل التشغيل، مع رسالة عربية واضحة عند الرفض */
  async function ensureMic() {
    try {
      const R = window.ABCSpeechRecognition;
      if (R && R.checkPermissions) {
        let p = await R.checkPermissions();
        if (p && p.speechRecognition !== 'granted' && R.requestPermissions) p = await R.requestPermissions();
        return !(p && p.speechRecognition && p.speechRecognition !== 'granted');
      }
    } catch (e) {
      last = 'mic check: ' + (e && e.message);
    }
    return true; // إن لم نستطع الفحص نترك الإضافة الأصلية تحاول
  }

  /* غلاف فوق activateHeyABC الأصلية في tutor.js، فتستفيد منه كل المواضع التي تستدعيها */
  const baseActivate = activateHeyABC;

  window.activateHeyABC = async function () {
    if (!isNative() || !enabled() || !loggedIn()) { paint(); return; }

    if (!(await ensureMic())) {
      failures = MAX_FAILS; // لا فائدة من إعادة المحاولة قبل منح الإذن
      setState('mic', 'permission denied');
      if (typeof toast === 'function') toast('فعّل إذن الميكروفون للتطبيق من إعدادات الهاتف ليعمل هاي ABC');
      return;
    }

    try { await baseActivate(); } catch (e) { last = 'start: ' + (e && e.message); }

    if (heyABCStarted) { failures = 0; setState('on', 'listening'); }
    else { failures++; setState('off', last || 'not started'); }
  };

  /* زر المؤشر: نقرة تشغّل أو توقف، ونقرة مطوّلة تعرض التشخيص */
  async function toggle() {
    if (enabled()) {
      try { localStorage.setItem(KEY, '0'); } catch (e) {}
      await deactivateHeyABC();
      setState('stopped');
      if (typeof toast === 'function') toast('تم إيقاف هاي ABC');
    } else {
      try { localStorage.setItem(KEY, '1'); } catch (e) {}
      failures = 0;
      await window.activateHeyABC();
      if (typeof toast === 'function') toast(state === 'on' ? 'تم تشغيل هاي ABC' : 'تعذّر تشغيل هاي ABC. اضغط مطولًا لعرض السبب');
    }
  }

  function createChip() {
    if (document.getElementById('abc-hey-chip')) { chip = document.getElementById('abc-hey-chip'); return; }
    chip = document.createElement('button');
    chip.id = 'abc-hey-chip';
    chip.type = 'button';
    chip.setAttribute('dir', 'rtl');
    chip.style.cssText = 'position:fixed;right:12px;bottom:calc(24px + env(safe-area-inset-bottom,0px));z-index:9998;border:0;border-radius:18px;padding:8px 12px;color:#fff;font-size:13px;box-shadow:0 2px 8px rgba(0,0,0,.3);display:none';

    let timer = null, long = false;
    chip.addEventListener('touchstart', () => { long = false; timer = setTimeout(() => { long = true; alert(window.heyDiag()); }, 700); }, { passive: true });
    chip.addEventListener('touchend', () => clearTimeout(timer), { passive: true });
    chip.addEventListener('click', () => { if (long) { long = false; return; } toggle(); });
    document.body.appendChild(chip);
    paint();
  }

  /* مراقبة خفيفة: إن توقف الاستماع نعيد التشغيل بعدد محاولات محدود */
  setInterval(() => {
    paint();
    if (!isNative() || !enabled() || !loggedIn()) return;
    if (failures >= MAX_FAILS) return;
    if (typeof heyABCStarted !== 'undefined' && !heyABCStarted && !heyABCStarting && !heyABCCommandRunning) {
      window.activateHeyABC();
    }
  }, WATCH_MS);

  /* عند عودة التطبيق للواجهة نعيد تأكيد التشغيل ونصفّر المحاولات */
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    failures = 0;
    if (typeof heyABCStarted !== 'undefined' && !heyABCCommandRunning) heyABCStarted = false;
    window.activateHeyABC();
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', createChip);
  else createChip();
})();
