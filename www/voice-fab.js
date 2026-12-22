
/* ---------- ABC Voice Floating Button ---------- */
/* متوافق مع tutor.js و voice-actions.js */

(function () {
  'use strict';

  let button = null;
  let busy = false;
  let wakeWasStopped = false;

  function getCurrentUser() {
    try {
      if (typeof ME !== 'undefined' && ME) return ME;
      if (window.ME) return window.ME;
      return null;
    } catch (error) {
      console.error('ABC user check error:', error);
      return window.ME || null;
    }
  }

  function notify(message) {
    if (typeof toast === 'function') {
      toast(message);
    } else {
      console.log(message);
    }
  }

  function createButton() {
    const existing = document.getElementById('abc-voice-fab');

    if (existing) {
      button = existing;

      if (button.dataset.abcVoiceBound === '1') return;
    } else {
      button = document.createElement('button');
      button.id = 'abc-voice-fab';
      button.type = 'button';
      button.textContent = '🎤';

      button.setAttribute('aria-label', 'تشغيل المساعد الصوتي');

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

      document.body.appendChild(button);
    }

    button.dataset.abcVoiceBound = '1';
    button.addEventListener('click', startVoiceCommand);
  }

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

  async function startVoiceCommand() {
    if (busy) return;

    const user = getCurrentUser();

    if (!user) {
      notify('سجّل الدخول أولًا');
      return;
    }

    if (user.must_change) {
      notify('غيّر كلمة المرور أولًا');
      return;
    }

    if (
      typeof listen !== 'function' ||
      typeof smartVoiceCommand !== 'function'
    ) {
      notify('المساعد الصوتي غير جاهز');
      return;
    }

    busy = true;
    wakeWasStopped = false;
    paint('busy');

    try {
      // إيقاف الاستماع الدائم مؤقتًا
      if (typeof deactivateHeyABC === 'function') {
        await deactivateHeyABC();
        wakeWasStopped = true;
      }

      if (typeof say === 'function') {
        await say('تفضل، أنا أستمع.');
      }

      const command = await listen('ar-SA');

      if (typeof command === 'string' && command.trim().length >= 2) {
        // تمرير الأمر إلى voice-actions.js
        // وهو المسؤول عن معالجة الأمر والرد والتأكيد.
        await smartVoiceCommand(command.trim());
      } else {
        if (typeof say === 'function') {
          await say('لم أسمع أمرًا واضحًا. حاول مرة أخرى.');
        }
      }

    } catch (error) {
      console.error('ABC floating voice error:', error);

      if (typeof say === 'function') {
        try {
          await say('حدث خطأ أثناء تنفيذ الأمر الصوتي.');
        } catch (speechError) {
          console.error('ABC speech error:', speechError);
        }
      }

    } finally {
      busy = false;
      paint('idle');

      // لا نعيد تشغيل Hey ABC إلا إذا أوقفناه من هنا.
      const currentUser = getCurrentUser();

      if (
        wakeWasStopped &&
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

      wakeWasStopped = false;
    }
  }

  function init() {
    createButton();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  window.ABCVoiceButton = {
    start: startVoiceCommand,
    init: init
  };

})();
