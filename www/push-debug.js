
(function () {
  'use strict';

  const API = 'https://abc-ai.elhaponyabdo66.workers.dev';

  const btn = document.createElement('button');
  btn.textContent = '🔧';
  btn.style.cssText = 'position:fixed;bottom:80px;left:12px;z-index:99999;width:48px;height:48px;border-radius:50%;border:0;background:#333;color:#fff;font-size:22px';

  const box = document.createElement('pre');
  box.style.cssText = 'display:none;position:fixed;inset:60px 8px 8px;z-index:99999;padding:12px;overflow:auto;background:#111;color:#0f0;font-size:13px;white-space:pre-wrap;direction:rtl;text-align:right';

  const send = document.createElement('button');
  send.textContent = 'إرسال إشعار تجريبي';
  send.style.cssText = 'position:fixed;top:14px;left:12px;z-index:100000;padding:10px 14px;border:0;border-radius:8px;background:#c60;color:#fff;font-size:15px;display:none';

  document.body.append(btn, box, send);

  btn.onclick = async function () {
    box.style.display = box.style.display === 'none' ? 'block' : 'none';
    send.style.display = box.style.display === 'none' ? 'none' : 'block';

    if (box.textContent) return;

    box.textContent = 'جاري الفحص...\n';
    const log = t => box.textContent += t + '\n';

    const Push = window.Capacitor?.Plugins?.PushNotifications;

    log('TOKEN: ' + (typeof TOKEN !== 'undefined' && TOKEN ? 'موجود' : 'غير موجود'));
    log('ME: ' + (typeof ME !== 'undefined' && ME ? 'موجود' : 'غير موجود'));
    log('تطبيق أصلي: ' + (window.Capacitor?.isNativePlatform?.() ? 'نعم' : 'لا'));
    log('PushNotifications: ' + (Push ? 'موجودة' : 'غير موجودة'));
    log('رمز محفوظ: ' + (localStorage.getItem('abc_push_token') ? 'نعم' : 'لا'));

    if (Push) {
      try {
        const p = await Push.checkPermissions();
        log('إذن الإشعارات: ' + p.receive);
      } catch (e) {
        log('خطأ الإذن: ' + e.message);
      }
    }

    log('آخر تشخيص: ' + (localStorage.getItem('abc_push_diag') || 'لا يوجد'));

    try {
      const r = await fetch(API + '/');
      log('Worker: ' + r.status);
    } catch (e) {
      log('Worker: فشل الاتصال');
    }

    log('\nانتهى الفحص.');
  };

  send.onclick = async function () {
    send.disabled = true;
    send.textContent = 'جاري الإرسال...';

    const log = t => box.textContent += t + '\n';

    log('\n--- إرسال إشعار تجريبي ---');

    try {
      const auth = typeof TOKEN !== 'undefined' ? TOKEN : '';

      const r = await fetch(API + '/push/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + auth
        },
        body: '{}'
      });

      const result = await r.text();
      log('HTTP: ' + r.status);
      log('النتيجة: ' + result.slice(0, 1000));

    } catch (e) {
      log('خطأ الاتصال: ' + e.message);
    }

    send.disabled = false;
    send.textContent = 'إرسال إشعار تجريبي';
  };

})();
