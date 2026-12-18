
/* ---------- ABC Voice Floating Button ---------- */
/* زر صوتي عائم متوافق مع tutor.js */

(function () {
  'use strict';

  let button = null;
  let busy = false;

  function createButton() {
    if (document.getElementById('abc-voice-fab')) {
      button = document.getElementById('abc-voice-fab');
      return;
    }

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

    button.addEventListener('click', startVoiceCommand);
    document.body.appendChild(button);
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

    if (!window.ME) {
      if (typeof toast === 'function') {
        toast('سجّل الدخول أولًا');
      }
      return;
    }

    if (window.ME.must_change) {
      if (typeof toast === 'function') {
        toast('غيّر كلمة المرور أولًا');
      }
      return;
    }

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
      if (typeof say === 'function') {
        say('تفضل، أنا أستمع.');
      }

      const command = await listen('ar-SA');

      if (command && command.trim().length >= 2) {
        await smartVoiceCommand(command.trim());
      } else if (typeof say === 'function') {
        say('لم أسمع أمرًا واضحًا. حاول مرة أخرى.');
      }

    } catch (error) {
      console.error('ABC floating voice error:', error);

      if (typeof say === 'function') {
        say('حدث خطأ أثناء الاستماع.');
      }

    } finally {
      busy = false;
      paint('idle');
    }
  }

  function init() {
    createButton();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.ABCVoiceButton = {
    start: startVoiceCommand
  };

})();
