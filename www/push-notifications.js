
(function () {
  'use strict';

  const API = 'https://abc-ai.elhaponyabdo66.workers.dev';
  let started = false;
  let listenersAdded = false;

  function getToken() {
    return typeof TOKEN !== 'undefined' ? TOKEN : '';
  }

  function getMe() {
    return typeof ME !== 'undefined' ? ME : null;
  }

  function getPlugin() {
    return window.Capacitor?.Plugins?.PushNotifications || null;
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
      console.warn('PushNotifications plugin غير متاح');
      return;
    }

    started = true;

    try {
      if (!listenersAdded) {
        listenersAdded = true;

        await Push.addListener('registration', async function (data) {
          try {
            const token = data?.value;
            if (!token) return;

            localStorage.setItem('abc_push_token', token);
            await sendToWorker('/push/register', token);
            console.log('تم تسجيل إشعارات الجهاز');
          } catch (error) {
            console.error('Push registration API error:', error);
          }
        });

        await Push.addListener('registrationError', function (error) {
          console.error('Firebase registration error:', error);
        });

        await Push.addListener('pushNotificationReceived', function (notification) {
          console.log('وصل إشعار:', notification);
        });

        await Push.addListener('pushNotificationActionPerformed', function (action) {
          console.log('تم فتح الإشعار:', action);
        });
      }

      let permission = await Push.checkPermissions();

      if (permission.receive !== 'granted') {
        permission = await Push.requestPermissions();
      }

      if (permission.receive === 'granted') {
        await Push.register();
      } else {
        console.warn('لم يتم منح إذن الإشعارات');
      }

    } catch (error) {
      started = false;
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
