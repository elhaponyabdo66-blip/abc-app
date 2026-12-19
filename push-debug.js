
(function () {
  'use strict';

  const API = 'https://abc-ai.elhaponyabdo66.workers.dev';

  const btn = document.createElement('button');
  btn.textContent = '🔧';
  btn.style.cssText = 'position:fixed;bottom:80px;left:12px;z-index:99999;width:48px;height:48px;border-radius:50%;border:0;background:#333;color:#fff;font-size:22px';

  const box = document.createElement('pre');
  box.style.cssText = 'display:none;position:fixed;inset:60px 8px 8px;z-index:99999;padding:12px;overflow:auto;background:#111;color:#0f0;font-size:13px;white-space:pre-wrap;direction:rtl;text-align:right';

  document.body.append(btn, box);

  btn.onclick = async function () {
    box.style.display = 'block';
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

    log('\nانتهى الفحص. لم نطلب إذنًا ولم نسجل الجهاز.');
  };

})();
