(function () {
  'use strict';

  const API = 'https://abc-ai.elhaponyabdo66.workers.dev';
  const CHANNEL_ID = 'abc_default'; // يجب أن يطابق PUSH_CHANNEL_ID في worker.js
  let started = false;
  let listenersAdded = false;

  // آخر خطوة وصل لها التسجيل أو الاستقبال: اكتب pushDiag() في Console أو اعرضها من أداة الفحص
  function diag(step, extra) {
    try {
      localStorage.setItem('abc_push_diag', JSON.stringify({
        step: step,
        extra: String(extra == null ? '' : extra).slice(0, 200),
        t: new Date().toISOString()
      }));
    } catch (e) {}
  }
  window.pushDiag = function () { return localStorage.getItem('abc_push_diag'); };

  function getToken() {
    return typeof TOKEN !== 'undefined' ? TOKEN : '';
  }

  function getMe() {
    return typeof ME !== 'undefined' ? ME : null;
  }

  function getPlugin() {
    return window.Capacitor?.Plugins?.PushNotifications || null;
  }

  // أندرويد لا يعرض إشعار Firebase والتطبيق مفتوح في المقدمة، فنعرضه شريطًا داخل التطبيق
  function showBanner(title, body) {
    try {
      const old = document.getElementById('abc-push-banner');
      if (old) old.remove();

      const box = document.createElement('div');
      box.id = 'abc-push-banner';
      box.setAttribute('dir', 'rtl');
      box.style.cssText = 'position:fixed;top:12px;left:12px;right:12px;z-index:100001;padding:12px 14px;border-radius:12px;background:#0b5d4b;color:#fff;font-size:15px;line-height:1.5;box-shadow:0 4px 14px rgba(0,0,0,.3)';

      const t = document.createElement('div');
      t.style.fontWeight = '700';
      t.textContent = String(title || '');

      const b = document.createElement('div');
      b.textContent = String(body || '');

      box.append(t, b);
      box.onclick = function () { box.remove(); };
      document.body.appendChild(box);
      setTimeout(function () { box.remove(); }, 8000);
    } catch (e) {}
  }

  async function sendToWorker(path, token) {
    const auth = getToken();
    if (!auth || !token) return;

    const response = await fetch(API + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + auth
      },
      body: JSON.stringify({ token })
    });

    if (!response.ok) {
      throw new Error('Push API error: ' + response.status);
    }

    return response.json();
  }

  async function initPushNotifications() {
    if (started || !getToken() || !getMe()) return;

    const cap = window.Capacitor;
    if (!cap || !cap.isNativePlatform?.()) return;

    const Push = getPlugin();
    if (!Push) {
      diag('no_plugin');
      console.warn('PushNotifications plugin غير متاح');
      return;
    }

    started = true;
    diag('init');

    try {
      if (!listenersAdded) {
        listenersAdded = true;

        await Push.addListener('registration', async function (data) {
          try {
            const token = data?.value;
            if (!token) return;

            localStorage.setItem('abc_push_token', token);
            diag('got_fcm_token');
            await sendToWorker('/push/register', token);
            diag('registered_ok');
            console.log('تم تسجيل إشعارات الجهاز');
          } catch (error) {
            diag('api_error', error && error.message);
            console.error('Push registration API error:', error);
          }
        });

        await Push.addListener('registrationError', function (error) {
          diag('registration_error', JSON.stringify(error));
          console.error('Firebase registration error:', error);
        });

        // يصل هنا الإشعار فقط والتطبيق في المقدمة
        await Push.addListener('pushNotificationReceived', function (notification) {
          diag('received_foreground', notification && notification.title);
          console.log('وصل إشعار:', notification);
          showBanner(notification && notification.title, notification && notification.body);
        });

        await Push.addListener('pushNotificationActionPerformed', function (action) {
          diag('opened_from_notification');
          console.log('تم فتح الإشعار:', action);
        });
      }

      // قناة إشعارات بأهمية عالية (أندرويد 8 فما فوق)
      try {
        if (cap.getPlatform && cap.getPlatform() === 'android' && Push.createChannel) {
          await Push.createChannel({
            id: CHANNEL_ID,
            name: 'إشعارات مدرسة ABC',
            description: 'الإعلانات والتنبيهات المدرسية',
            importance: 5,
            visibility: 1,
            vibration: true
          });
          diag('channel_created');
        }
      } catch (error) {
        diag('channel_error', error && error.message);
        console.warn('Notification channel error:', error);
      }

      let permission = await Push.checkPermissions();

      if (permission.receive !== 'granted') {
        permission = await Push.requestPermissions();
      }

      if (permission.receive === 'granted') {
        diag('register_called');
        await Push.register();
      } else {
        diag('permission_denied');
        console.warn('لم يتم منح إذن الإشعارات');
      }

    } catch (error) {
      started = false;
      diag('init_error', error && error.message);
      console.error('Push initialization error:', error);
    }
  }

  window.initPushNotifications = initPushNotifications;

  // تشغيل الإشعارات بعد تسجيل الدخول
  if (typeof window.setSession === 'function') {
    const originalSetSession = window.setSession;

    window.setSession = function () {
      const result = originalSetSession.apply(this, arguments);
      setTimeout(function () {
        initPushNotifications();
      }, 500);
      return result;
    };
  }

  // إلغاء تسجيل الجهاز قبل تسجيل الخروج
  if (typeof window.logout === 'function') {
    const originalLogout = window.logout;

    window.logout = function () {
      const token = localStorage.getItem('abc_push_token');

      if (token && getToken()) {
        sendToWorker('/push/unregister', token)
          .catch(function (error) {
            console.error('Push unregister error:', error);
          });
      }

      localStorage.removeItem('abc_push_token');
      return originalLogout.apply(this, arguments);
    };
  }

  // تشغيل تلقائي إذا كان المستخدم مسجلاً بالفعل
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPushNotifications);
  } else {
    initPushNotifications();
  }

})();
