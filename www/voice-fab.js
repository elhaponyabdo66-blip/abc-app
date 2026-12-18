
/* ---------- ABC Voice Floating Button ---------- */
/* زر صوتي عائم متوافق مع tutor.js */

(function () {
  'use strict';

  let button = null;
  let busy = false;

  // قراءة المستخدم الحالي من نظام تسجيل الدخول
  function getCurrentUser() {
    try {
      if (typeof ME !== 'undefined' && ME) {
        return ME;
      }

      if (window.ME) {
        return window.ME;
      }

      return null;
    } catch (error) {
      console.error('ABC user check error:', error);
      return window.ME || null;
    }
  }

  // إنشاء الزر
  function createButton() {
    const existing = document.getElementById('abc-voice-fab');

    if (existing) {
      button = existing;
      return;
    }

    button = document.createElement('button');
    button.id = 'abc-voice-fab';
    button.type = 'button';
    button.textContent = '🎤';

    button.setAttribute(
      'aria-label',
      'تشغيل المساعد الصوتي'
    );

    button.style.cssText = [
      'position:fixed',
      'left:16px',
      'bottom:calc(20px + env(safe-area-inset-bottom,0px))',
      'width:60px',
      'height:60px',
      'border:0',
      'border-radius:50%',
      'background:#0B2545',
      'color:white',
      'font-size:26px',
      'z-index:9999',
      'box-shadow:0 3px 12px rgba(0,0,0,.3)',
      'cursor:pointer'
    ].join(';');

    button.addEventListener('click', startVoiceCommand);

    document.body.appendChild(button);
  }

  // تحديث شكل الزر
  function paint(state) {
    if (!button) return;

    if (state === 'busy') {
      button.style.background = '#d32f2f';
      button.textContent = '…';
      button.disabled = true;
    } else {
      button.style.background = '#0B2545';
      button.textContent = '🎤';
      button.disabled = false;
    }
  }

  // تشغيل الأمر الصوتي
  async function startVoiceCommand() {
    if (busy) return;

    const user = getCurrentUser();

    // التحقق من تسجيل الدخول
    if (!user) {
      if (typeof toast === 'function') {
        toast('سجّل الدخول أولًا');
      }
      return;
    }

    // التحقق من تغيير كلمة المرور
    if (user.must_change) {
      if (typeof toast === 'function') {
        toast('غيّر كلمة المرور أولًا');
      }
      return;
    }

    // التأكد من جاهزية وظائف الصوت
    if (
      typeof listen !== 'function' ||
      typeof smartVoiceCommand !== 'function'
    ) {
      if (typeof toast === 'function') {
        toast('المساعد الصوتي غير جاهز');
      }
      return;
    }

    busy = true;
    paint('busy');

    try {
      // إيقاف Hey ABC مؤقتًا أثناء الأمر اليدوي
      if (typeof deactivateHeyABC === 'function') {
        await deactivateHeyABC();
      }

      // تنبيه المستخدم
      if (typeof say === 'function') {
        await say('تفضل، أنا أستمع.');
      }

      // الاستماع إلى الأمر
      const command = await listen('ar-SA');

      if (command && command.trim().length >= 2) {
        await smartVoiceCommand(command.trim());
      } else {
        if (typeof say === 'function') {
          await say('لم أسمع أمرًا واضحًا. حاول مرة أخرى.');
        }
      }

    } catch (error) {
      console.error('ABC floating voice error:', error);

      if (typeof say === 'function') {
        await say('حدث خطأ أثناء الاستماع.');
      }

    } finally {
      busy = false;
      paint('idle');

      // إعادة تشغيل Hey ABC بعد انتهاء الأمر
      const currentUser = getCurrentUser();

      if (
        currentUser &&
        !currentUser.must_change &&
        typeof activateHeyABC === 'function'
      ) {
        try {
          await activateHeyABC();
        } catch (error) {
          console.error('ABC wake restart error:', error);
        }
      }
    }
  }

  // تهيئة الزر
  function init() {
    createButton();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // إتاحة التشغيل لبقية ملفات التطبيق
  window.ABCVoiceButton = {
    start: startVoiceCommand
  };

})();
