const MODELS = ['gemini-flash-lite-latest', 'gemini-flash-latest'];
const LIMIT = 4;
const ITER = 5000;
const TTL = 30 * 86400 * 1000;
const GEM = 'https://generativelanguage.googleapis.com/v1beta/models/';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type,authorization,x-uid',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS'
};
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, 'content-type': 'application/json' } });
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const unhex = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ub64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const rid = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const eq = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const normU = s => String(s || '').trim().toLowerCase().slice(0, 64);
const pub = u => ({ id: u.id, role: u.role, username: u.username, name: u.name, stage: u.stage, must_change: u.must_change });
const ROLES = ['admin', 'teacher', 'student', 'parent'];
const body = async req => { try { const b = await req.json(); return b && typeof b === 'object' ? b : {}; } catch (e) { return {}; } };
const intOrNull = x => (x !== null && x !== undefined && x !== '' && Number.isInteger(+x)) ? +x : null;
const fit = m => { for (const k of ['t', 'a']) { if (enc.encode(JSON.stringify(m)).length <= 1000) break; delete m[k]; } return m; };

async function pbk(pw, salt, iter) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, k, 256);
}
async function hashPw(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: hex(salt), hash: ITER + '$' + hex(await pbk(pw, salt, ITER)) };
}
async function checkPw(pw, u) {
  const [it, h] = String(u.hash).split('$');
  return eq(hex(await pbk(pw, unhex(u.salt), +it)), h || '');
}
const hmKey = env => crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
async function mint(env, u) {
  const p = b64u(enc.encode(JSON.stringify({ u: u.id, e: Date.now() + TTL })));
  return p + '.' + b64u(await crypto.subtle.sign('HMAC', await hmKey(env), enc.encode(p)));
}
async function who(req, env) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  const [p, s] = t.split('.');
  if (!p || !s) return null;
  try {
    if (!(await crypto.subtle.verify('HMAC', await hmKey(env), ub64u(s), enc.encode(p)))) return null;
    const o = JSON.parse(new TextDecoder().decode(ub64u(p)));
    if (!o.e || o.e < Date.now()) return null;
    const u = await env.DB.prepare('SELECT id,role,username,name,stage,must_change,active FROM users WHERE id=?').bind(o.u).first();
    return u && u.active ? u : null;
  } catch (e) { return null; }
}
const gate = async (env, k, max) => parseInt((await env.LIMITS.get(k)) || '0', 10) >= max;
const bump = async (env, k) => env.LIMITS.put(k, String(parseInt((await env.LIMITS.get(k)) || '0', 10) + 1), { expirationTtl: 900 });

function checkNew(b) {
  const un = normU(b.username), name = String(b.name || '').trim(), pw = String(b.password || '');
  if (!/^[a-z0-9._-]{3,30}$/.test(un)) return 'اسم المستخدم: 3 إلى 30 حرفًا إنجليزيًا صغيرًا أو أرقامًا أو ( . _ - )';
  if (name.length < 2 || name.length > 60) return 'الاسم من 2 إلى 60 حرفًا';
  if (pw.length < 6 || pw.length > 64) return 'كلمة المرور من 6 إلى 64 حرفًا';
  return '';
}
async function createUser(env, b, role, mustChange) {
  const id = 'u' + rid(7), h = await hashPw(String(b.password));
  const stage = role === 'student' ? intOrNull(b.stage) : null;
  await env.DB.prepare('INSERT INTO users (id,role,username,name,salt,hash,stage,phone,must_change,active,created) VALUES (?,?,?,?,?,?,?,?,?,1,?)')
    .bind(id, role, normU(b.username), String(b.name).trim(), h.salt, h.hash, stage, String(b.phone || '').trim().slice(0, 30), mustChange, Date.now()).run();
  return { id, role, username: normU(b.username), name: String(b.name).trim(), stage, must_change: mustChange };
}

/* استدعاء Gemini مع تجربة النماذج بالترتيب */
async function gemini(env, payload, timeout) {
  const list = [...new Set(env.MODEL ? [env.MODEL, ...MODELS] : MODELS)];
  let text = '', err = '';
  for (const m of list) {
    try {
      const r = await fetch(GEM + m + ':generateContent', {
        method: 'POST',
        headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeout)
      });
      const d = await r.json().catch(() => ({}));
      const t = (d.candidates?.[0]?.content?.parts || []).map(x => x.text || '').join('');
      if (r.ok && t) { text = t; break; }
      err = d.error?.message || ('status ' + r.status);
      if (!r.ok && ![429, 500, 502, 503, 504].includes(r.status)) break;
    } catch (e) { err = String(e); }
  }
  return { text, err };
}

/* ---------- Firebase Cloud Messaging ---------- */

class FcmError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'FcmError';
    this.code = code;
  }
}

const FCM_TIMEOUT = 10000;
let fcmCache = null;

const FCM_HINTS = {
  UNREGISTERED: 'الرمز لم يعد صالحًا وحُذف تلقائيًا. سجّل الدخول من التطبيق ليُسجَّل رمز جديد.',
  NOT_FOUND: 'الرمز أو المشروع غير موجود لدى Firebase، وحُذف الرمز. إن تكرر مع كل الأجهزة فتحقق من project_id.',
  SENDER_ID_MISMATCH: 'الرمز تابع لمشروع Firebase مختلف عن مشروع حساب الخدمة. طابق project_id مع google-services.json في التطبيق.',
  PERMISSION_DENIED: 'فعّل Firebase Cloud Messaging API في Google Cloud، وتأكد أن لحساب الخدمة صلاحية إرسال الإشعارات.',
  UNAUTHENTICATED: 'رفضت Firebase رمز المصادقة. تحقق من حساب الخدمة وأعد المحاولة.',
  INVALID_ARGUMENT: 'طلب غير صالح أو رمز جهاز غير صالح.',
  QUOTA_EXCEEDED: 'تجاوزت حصة الإرسال. أعد المحاولة لاحقًا.',
  UNAVAILABLE: 'خدمة Firebase غير متاحة مؤقتًا. أعد المحاولة.',
  INTERNAL: 'خطأ داخلي في Firebase. أعد المحاولة.',
  TIMEOUT: 'انتهت مهلة الاتصال بـ Firebase.',
  NETWORK: 'تعذّر الاتصال بـ Firebase.'
};

function pemToArrayBuffer(pem) {
  const text = String(pem);

  if (/BEGIN RSA PRIVATE KEY/.test(text)) {
    throw new FcmError('KEY_FORMAT', 'المفتاح الخاص بصيغة RSA قديمة، المطلوب PKCS8 (BEGIN PRIVATE KEY)');
  }

  const base64 = text
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s/g, '');

  if (!base64) throw new FcmError('KEY_FORMAT', 'المفتاح الخاص فارغ');

  let binary;
  try {
    binary = atob(base64);
  } catch {
    throw new FcmError('KEY_FORMAT', 'المفتاح الخاص ليس Base64 صالحًا (قد يكون مقطوعًا)');
  }

  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes.buffer;
}

function readServiceAccount(env) {
  let svc = env.FCM_SERVICE_ACCOUNT_JSON;

  if (svc === undefined || svc === null || svc === '') {
    throw new FcmError('SA_MISSING', 'السر FCM_SERVICE_ACCOUNT_JSON غير مضبوط');
  }

  if (typeof svc === 'string') {
    // إزالة BOM والمسافات الزائدة
    let s = svc.replace(/^\uFEFF/, '').trim();

    // إذا لم يبدأ بـ { أو " فنعتبره Base64
    if (s && s[0] !== '{' && s[0] !== '"') {
      try {
        s = atob(s.replace(/\s/g, '')).replace(/^\xEF\xBB\xBF/, '').replace(/^\uFEFF/, '').trim();
      } catch {
        throw new FcmError('SA_JSON_INVALID', 'القيمة ليست JSON ولا Base64 صالحًا');
      }
    }

    // رسائل أخطاء JSON.parse الأصلية قد تقتبس جزءًا من النص، لذلك نستبدلها برسالة ثابتة
    try {
      svc = JSON.parse(s);
      // حالة نص JSON مغلّف بعلامات اقتباس (مُرمَّز مرتين)
      if (typeof svc === 'string') svc = JSON.parse(svc.trim());
    } catch {
      throw new FcmError('SA_JSON_INVALID', 'محتوى FCM_SERVICE_ACCOUNT_JSON ليس JSON صالحًا (قد يكون مقطوعًا أو ملصوقًا ناقصًا)');
    }
  }

  if (!svc || typeof svc !== 'object' || Array.isArray(svc)) {
    throw new FcmError('SA_JSON_INVALID', 'محتوى FCM_SERVICE_ACCOUNT_JSON ليس كائن JSON');
  }

  // أشهر خطأ: وضع ملف google-services.json الخاص بالتطبيق بدل مفتاح حساب الخدمة
  if ((svc.project_info || svc.client) && !svc.private_key) {
    throw new FcmError(
      'SA_WRONG_FILE',
      'هذا ملف google-services.json الخاص بالتطبيق وليس مفتاح حساب الخدمة. ' +
      'حمّل مفتاح حساب الخدمة من Firebase: Project settings ثم Service accounts ثم Generate new private key'
    );
  }

  const missing = ['type', 'project_id', 'client_email', 'private_key'].filter(k => !svc[k]);
  if (missing.length) {
    // أسماء الحقول الموجودة فقط (دون قيمها) للمساعدة في التشخيص
    const found = Object.keys(svc).join(', ').slice(0, 120);
    throw new FcmError('SA_INCOMPLETE', 'حساب الخدمة ناقص: ' + missing.join(', ') + '. الحقول الموجودة: ' + found);
  }

  if (svc.type !== 'service_account') {
    throw new FcmError('SA_INCOMPLETE', 'قيمة type يجب أن تكون service_account');
  }

  if (!String(svc.client_email).includes('@')) {
    throw new FcmError('SA_INCOMPLETE', 'client_email غير صالح');
  }

  // بعض طرق اللصق تحوّل أسطر المفتاح إلى \n نصية، ونوحّد نهايات الأسطر
  const privateKey = String(svc.private_key).replace(/\\n/g, '\n').replace(/\r/g, '').trim();

  if (!privateKey.includes('BEGIN PRIVATE KEY')) {
    throw new FcmError('KEY_FORMAT', 'private_key لا يبدأ بـ BEGIN PRIVATE KEY (قد يكون ناقصًا)');
  }

  return {
    projectId: String(svc.project_id),
    clientEmail: String(svc.client_email),
    privateKey
  };
}

async function getFcmAccessToken(env) {
  const svc = readServiceAccount(env);
  const now = Math.floor(Date.now() / 1000);

  if (fcmCache && fcmCache.email === svc.clientEmail && fcmCache.exp - 60 > now) {
    return { accessToken: fcmCache.token, projectId: svc.projectId };
  }

  const endpoint = 'https://oauth2.googleapis.com/token';

  const header = { alg: 'RS256', typ: 'JWT' };
  const claims = {
    iss: svc.clientEmail,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: endpoint,
    iat: now,
    exp: now + 3600
  };

  const unsigned =
    b64u(enc.encode(JSON.stringify(header))) + '.' +
    b64u(enc.encode(JSON.stringify(claims)));

  let signature;

  try {
    const privateKey = await crypto.subtle.importKey(
      'pkcs8',
      pemToArrayBuffer(svc.privateKey),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign']
    );

    signature = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      privateKey,
      enc.encode(unsigned)
    );
  } catch (e) {
    if (e instanceof FcmError) throw e;
    throw new FcmError('KEY_INVALID', 'تعذّر قراءة المفتاح الخاص private_key (تالف أو غير مكتمل)');
  }

  const assertion = unsigned + '.' + b64u(signature);

  let response;

  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion
      }),
      signal: AbortSignal.timeout(FCM_TIMEOUT)
    });
  } catch (e) {
    throw new FcmError('OAUTH_NETWORK', 'تعذّر الاتصال بخدمة مصادقة Google');
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok || !data.access_token) {
    const why = [data.error, data.error_description].filter(Boolean).join(' - ').slice(0, 150);
    throw new FcmError('OAUTH_REJECTED', 'رفضت Google المصادقة (' + response.status + ')' + (why ? ': ' + why : ''));
  }

  fcmCache = {
    email: svc.clientEmail,
    token: data.access_token,
    exp: now + (Number(data.expires_in) || 3600)
  };

  return {
    accessToken: data.access_token,
    projectId: svc.projectId
  };
}

function isUnregisteredFcmToken(result) {
  const err = result?.error || {};
  const details = err.details || [];
  return details.some(x => x.errorCode === 'UNREGISTERED') || err.status === 'NOT_FOUND';
}

function fcmErrorInfo(status, data) {
  const err = (data && data.error) || {};
  const detail = (err.details || []).find(x => x && x.errorCode);
  return {
    code: String((detail && detail.errorCode) || err.status || ('HTTP_' + status)),
    status,
    message: String(err.message || '').slice(0, 200)
  };
}

const PUSH_CHANNEL_ID = 'abc_default';
const PUSH_MAX = 200;
const PUSH_CONCURRENCY = 10;
const CTXS = new WeakMap();

/* الإرسال إلى قائمة رموز أجهزة. يحذف الرمز فقط عند UNREGISTERED أو NOT_FOUND */
async function sendPushToTokens(env, tokens, title, message, extraData = {}) {
  const list = [...new Set((tokens || []).filter(Boolean))];
  const result = { devices: list.length, sent: 0, failed: 0, errors: [], projectId: null, truncated: 0 };

  if (!list.length) return result;

  const targets = list.slice(0, PUSH_MAX);
  result.truncated = list.length - targets.length;

  let auth = await getFcmAccessToken(env);
  result.projectId = auth.projectId;

  const endpoint =
    'https://fcm.googleapis.com/v1/projects/' +
    encodeURIComponent(auth.projectId) +
    '/messages:send';

  const data = {};

  for (const [key, value] of Object.entries(extraData || {})) {
    if (/^[a-zA-Z0-9_-]{1,40}$/.test(key)) {
      data[key] = String(value).slice(0, 500);
    }
  }

  const seen = {};
  const note = (code, status, msg) => {
    if (!seen[code]) {
      seen[code] = { code, status, count: 0, message: msg, hint: FCM_HINTS[code] || '' };
      result.errors.push(seen[code]);
    }
    seen[code].count++;
  };

  const sendOne = token => fetch(endpoint, {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + auth.accessToken,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      message: {
        token,
        notification: {
          title: String(title).slice(0, 100),
          body: String(message).slice(0, 500)
        },
        data,
        android: {
          priority: 'HIGH',
          // قناة الإشعارات التي ينشئها التطبيق؛ إن لم تكن موجودة على الجهاز تستخدم Firebase القناة الافتراضية
          notification: { channel_id: PUSH_CHANNEL_ID, sound: 'default' }
        }
      }
    }),
    signal: AbortSignal.timeout(FCM_TIMEOUT)
  });

  // تجديد رمز الوصول مرة واحدة مشتركة بين كل الأجهزة عند 401
  let refreshing = null;
  const refresh = () => (refreshing = refreshing || (async () => {
    fcmCache = null;
    auth = await getFcmAccessToken(env);
  })());

  const deliver = async token => {
    try {
      let response = await sendOne(token);

      if (response.status === 401) {
        await refresh();
        response = await sendOne(token);
      }

      const responseData = await response.json().catch(() => ({}));

      if (response.ok) {
        result.sent++;
        return;
      }

      result.failed++;
      const info = fcmErrorInfo(response.status, responseData);
      note(info.code, info.status, info.message);

      // الحذف فقط عند UNREGISTERED أو NOT_FOUND.
      // لا نحذف عند SENDER_ID_MISMATCH أو PERMISSION_DENIED أو غيرها لأن السبب في الإعدادات.
      if (isUnregisteredFcmToken(responseData)) {
        await env.DB.prepare(
          'DELETE FROM push_tokens WHERE token=?'
        ).bind(token).run();
      }
    } catch (e) {
      result.failed++;
      if (e instanceof FcmError) note(e.code, 0, e.message);
      else note(e && e.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK', 0, '');
    }
  };

  for (let i = 0; i < targets.length; i += PUSH_CONCURRENCY) {
    await Promise.all(targets.slice(i, i + PUSH_CONCURRENCY).map(deliver));
  }

  if (result.errors.length) {
    console.error('FCM send errors:', JSON.stringify(result.errors.map(x => ({ code: x.code, status: x.status, count: x.count, message: x.message }))));
  }

  return result;
}

/* إرسال إلى كل أجهزة مستخدم واحد */
async function sendPushToUser(env, userId, title, message, extraData = {}) {
  const rows = await env.DB.prepare(
    'SELECT token FROM push_tokens WHERE user_id=?'
  ).bind(userId).all();

  return sendPushToTokens(env, (rows.results || []).map(r => r.token), title, message, extraData);
}

/* إرسال إلى جمهور إعلان بنفس قواعد ظهور الإعلانات في /ann:
   stage = null: كل الحسابات الفعّالة. stage = رقم: الإدارة والمعلمون، وطلاب الصف، وأولياء أمورهم */
async function sendPushToAudience(env, stage, title, message, extraData = {}) {
  const st = stage === null || stage === undefined ? null : +stage;

  const rows = st === null
    ? await env.DB.prepare(
        'SELECT pt.token AS token FROM push_tokens pt JOIN users u ON u.id=pt.user_id WHERE u.active=1'
      ).all()
    : await env.DB.prepare(
        "SELECT pt.token AS token FROM push_tokens pt JOIN users u ON u.id=pt.user_id WHERE u.active=1 AND (u.role IN ('admin','teacher') OR (u.role='student' AND u.stage=?) OR (u.role='parent' AND u.id IN (SELECT l.parent_id FROM links l JOIN users s ON s.id=l.student_id WHERE s.stage=? AND s.active=1)))"
      ).bind(st, st).all();

  return sendPushToTokens(env, (rows.results || []).map(r => r.token), title, message, extraData);
}

/* ---------- التطبيق والمسارات ---------- */

export default {
  async fetch(req, env, ctx) {
    CTXS.set(req, ctx);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const u = new URL(req.url), p = u.pathname, post = req.method === 'POST';
    if (p === '/' && !post) return new Response('ok', { headers: CORS });
    if (!env.DB || !env.SESSION_SECRET || !env.LIMITS) return J({ error: 'إعداد الخادم ناقص (DB أو SESSION_SECRET أو LIMITS)' }, 500);

    try {
      if (p === '/auth/setup' && post) return await setup(req, env);
      if (p === '/auth/login' && post) return await login(req, env);

      const me = await who(req, env);
      if (!me) return J({ error: 'انتهت الجلسة، سجّل الدخول من جديد', auth: 1 }, 401);

      /* ---------- إشعارات الهاتف ---------- */
      if (p === '/push/register' && post) return await registerPush(req, env, me);
      if (p === '/push/unregister' && post) return await unregisterPush(req, env, me);

      if (p === '/push/test' && post) {
        if (me.role !== 'admin') {
          return J({ error: 'اختبار الإشعارات متاح للمدير فقط' }, 403);
        }

        if (!env.FCM_SERVICE_ACCOUNT_JSON) {
          return J({ error: 'إعداد Firebase غير مكتمل على الخادم', code: 'SA_MISSING' }, 500);
        }

        try {
          const result = await sendPushToUser(
            env,
            me.id,
            'ABC School',
            'تم اختبار نظام الإشعارات بنجاح.',
            { type: 'test' }
          );

          const out = {
            ok: result.sent > 0,
            sent: result.sent,
            failed: result.failed,
            devices: result.devices,
            errors: result.errors,
            project_id: result.projectId
          };

          // لا توجد أجهزة مسجلة
          if (!result.devices) {
            out.message = 'لا توجد أجهزة مسجلة لحسابك الحالي. سجّل الدخول من التطبيق على الهاتف أولًا.';
            return J({ ...out, error: out.message }, 404);
          }

          // توجد أجهزة وفشلت كل عمليات الإرسال
          if (result.sent === 0) {
            out.message = 'فشل إرسال الإشعار إلى كل الأجهزة (' + result.failed + '). راجع حقل errors.';
            return J({ ...out, error: out.message }, 502);
          }

          out.message = result.failed
            ? 'تم الإرسال إلى ' + result.sent + ' من ' + result.devices + ' أجهزة.'
            : 'تم إرسال الإشعار عبر Firebase.';
          return J(out);
        } catch (e) {
          const code = e instanceof FcmError ? e.code : 'SERVER_ERROR';
          console.error('FCM test failed [' + code + ']: ' + (e && e.message));
          return J({
            error: 'تعذّر إرسال اختبار Firebase. تحقق من إعدادات الخدمة.',
            code,
            detail: String((e && e.message) || e).slice(0, 200)
          }, 502);
        }
      }

      if (p === '/me') return J({ user: pub(me) });
      if (p === '/auth/change' && post) return await change(req, env, me);
      if (p.startsWith('/admin/')) { if (me.role !== 'admin') return J({ error: 'للإدارة فقط' }, 403); return await admin(req, env, u, p, me); }
      if (p === '/' && post) { if (me.role !== 'teacher' && me.role !== 'admin') return J({ error: 'للمعلمين فقط' }, 403); return await lesson(req, env, me); }
      if (['/roster', '/att', '/grade', '/grade/del', '/student', '/children', '/alerts'].includes(p)) return await track(req, env, u, p, me);
      if (['/lib', '/lib/item', '/lib/publish', '/lib/del', '/play'].includes(p)) return await libx(req, env, u, p, me);
      if (['/ann', '/ann/post', '/ann/del', '/report'].includes(p)) return await school(req, env, u, p, me);
      if (p === '/ask' && post) return await ask(req, env, me);
      if (p === '/assistant/command' && post) return await assistantCommand(req, env, me);
      if (p === '/assistant/execute' && post) return await assistantExecute(req, env, me);
      if (p.startsWith('/tt/')) return await tt(req, env, u, p, me);
      if (p.startsWith('/exam/')) return await exam(req, env, u, p, me);
      return J({ error: 'مسار غير معروف' }, 404);
    } catch (e) {
      console.error(e);
      return J({ error: 'خطأ في الخادم' }, 500);
    }
  },

  /* Cron Trigger كل دقيقة: تنبيهات الحصص */
  async scheduled(event, env, ctx) {
    ctx.waitUntil(classReminders(env).catch(e => console.error('class reminders failed:', e && e.message)));
  }
};

/* تسجيل رمز إشعار الهاتف لجميع الحسابات المسجلة */
const PUSH_TOKEN_RE = /^[A-Za-z0-9_:.\-]{20,4096}$/;
const PUSH_MAX_PER_USER = 10;

async function registerPush(req, env, me) {
  if (!ROLES.includes(me.role)) {
    return J({ error: 'نوع الحساب غير مسموح' }, 403);
  }

  const b = await body(req);
  const token = typeof b.token === 'string' ? b.token.trim() : '';

  if (!PUSH_TOKEN_RE.test(token)) {
    return J({ error: 'رمز الإشعار غير صالح' }, 400);
  }

  const now = Date.now();

  await env.DB.prepare(`
    INSERT INTO push_tokens (user_id, token, platform, created_at, updated_at)
    VALUES (?, ?, 'android', ?, ?)
    ON CONFLICT(token) DO UPDATE SET
      user_id = excluded.user_id,
      platform = 'android',
      updated_at = excluded.updated_at
  `).bind(me.id, token, now, now).run();

  // حد أقصى لأجهزة كل مستخدم: نحذف الأقدم (لا يؤثر على نجاح التسجيل إن فشل)
  try {
    await env.DB.prepare(
      'DELETE FROM push_tokens WHERE user_id=? AND token NOT IN (SELECT token FROM push_tokens WHERE user_id=? ORDER BY updated_at DESC LIMIT ?)'
    ).bind(me.id, me.id, PUSH_MAX_PER_USER).run();
  } catch (e) {
    console.error('push token cleanup failed:', e && e.message);
  }

  return J({
    ok: true,
    message: 'تم تسجيل جهاز الإشعارات بنجاح'
  });
}

/* إلغاء تسجيل جهاز المستخدم الحالي فقط */
async function unregisterPush(req, env, me) {
  if (!ROLES.includes(me.role)) {
    return J({ error: 'نوع الحساب غير مسموح' }, 403);
  }

  const b = await body(req);
  const token = typeof b.token === 'string' ? b.token.trim() : '';

  if (!token || token.length > 4096) {
    return J({ error: 'رمز الإشعار غير صالح' }, 400);
  }

  await env.DB.prepare(
    'DELETE FROM push_tokens WHERE user_id=? AND token=?'
  ).bind(me.id, token).run();

  return J({
    ok: true,
    message: 'تم إلغاء تسجيل جهاز الإشعارات'
  });
}

async function setup(req, env) {
  const ip = req.headers.get('cf-connecting-ip') || 'x';
  if (await gate(env, 'fs:' + ip, 6)) return J({ error: 'محاولات كثيرة. انتظر 15 دقيقة.' }, 429);
  const b = await body(req);
  if (!env.APP_CODE || b.code !== env.APP_CODE) { await bump(env, 'fs:' + ip); return J({ error: 'رمز الإعداد غير صحيح' }, 401); }
  const c = await env.DB.prepare("SELECT COUNT(*) AS c FROM users WHERE role='admin'").first();
  if (c.c > 0) return J({ error: 'تم إعداد المدرسة مسبقًا. سجّل الدخول.' }, 403);
  const v = checkNew(b); if (v) return J({ error: v }, 400);
  const user = await createUser(env, b, 'admin', 0);
  return J({ token: await mint(env, user), user });
}
async function login(req, env) {
  const b = await body(req), un = normU(b.username);
  if (!un) return J({ error: 'أدخل اسم المستخدم' }, 400);
  if (await gate(env, 'f:' + un, 8)) return J({ error: 'محاولات كثيرة. انتظر 15 دقيقة ثم أعد المحاولة.' }, 429);
  const row = await env.DB.prepare('SELECT * FROM users WHERE username=?').bind(un).first();
  const ok = row && row.active && await checkPw(String(b.password || ''), row);
  if (!ok) { await bump(env, 'f:' + un); return J({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' }, 401); }
  return J({ token: await mint(env, row), user: pub(row) });
}
async function change(req, env, me) {
  const b = await body(req), pw = String(b.password || '');
  if (pw.length < 6 || pw.length > 64) return J({ error: 'كلمة المرور من 6 إلى 64 حرفًا' }, 400);
  const row = await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(me.id).first();
  if (!(await checkPw(String(b.old || ''), row))) return J({ error: 'كلمة المرور الحالية غير صحيحة' }, 401);
  const h = await hashPw(pw);
  await env.DB.prepare('UPDATE users SET salt=?,hash=?,must_change=0 WHERE id=?').bind(h.salt, h.hash, me.id).run();
  return J({ ok: true, user: { ...pub(me), must_change: 0 } });
}
async function admin(req, env, u, p, me) {
  if (p === '/admin/users' && req.method === 'GET') {
    const us = (await env.DB.prepare('SELECT id,role,username,name,stage,phone,active,must_change,created FROM users ORDER BY created DESC LIMIT 500').all()).results;
    const ls = (await env.DB.prepare('SELECT parent_id,student_id FROM links').all()).results;
    const by = {}; us.forEach(x => by[x.id] = x);
    us.forEach(x => { if (x.role === 'parent') x.children = ls.filter(l => l.parent_id === x.id && by[l.student_id]).map(l => ({ id: l.student_id, name: by[l.student_id].name })); });
    return J({ users: us });
  }
  if (req.method !== 'POST') return J({ error: 'مسار غير معروف' }, 404);
  const b = await body(req);
  if (p === '/admin/user') {
    if (!ROLES.includes(b.role)) return J({ error: 'نوع الحساب غير صحيح' }, 400);
    const v = checkNew(b); if (v) return J({ error: v }, 400);
    if (await env.DB.prepare('SELECT 1 AS x FROM users WHERE username=?').bind(normU(b.username)).first()) return J({ error: 'اسم المستخدم مستخدم من قبل' }, 409);
    return J({ user: await createUser(env, b, b.role, 1) });
  }
  if (p === '/admin/reset') {
    const pw = String(b.password || ''); if (pw.length < 6 || pw.length > 64) return J({ error: 'كلمة المرور من 6 إلى 64 حرفًا' }, 400);
    const row = await env.DB.prepare('SELECT id FROM users WHERE id=?').bind(String(b.id)).first();
    if (!row) return J({ error: 'الحساب غير موجود' }, 404);
    const h = await hashPw(pw);
    await env.DB.prepare('UPDATE users SET salt=?,hash=?,must_change=1 WHERE id=?').bind(h.salt, h.hash, row.id).run();
    return J({ ok: true });
  }
  if (p === '/admin/active') {
    if (String(b.id) === me.id) return J({ error: 'لا يمكنك تعطيل حسابك' }, 400);
    await env.DB.prepare('UPDATE users SET active=? WHERE id=?').bind(b.active ? 1 : 0, String(b.id)).run();
    return J({ ok: true });
  }
  if (p === '/admin/link') {
    const pa = await env.DB.prepare('SELECT role FROM users WHERE id=?').bind(String(b.parent)).first();
    const st = await env.DB.prepare('SELECT role FROM users WHERE id=?').bind(String(b.student)).first();
    if (!pa || pa.role !== 'parent' || !st || st.role !== 'student') return J({ error: 'اختر ولي أمر وطالبًا' }, 400);
    if (b.on === false) await env.DB.prepare('DELETE FROM links WHERE parent_id=? AND student_id=?').bind(String(b.parent), String(b.student)).run();
    else await env.DB.prepare('INSERT OR IGNORE INTO links (parent_id,student_id) VALUES (?,?)').bind(String(b.parent), String(b.student)).run();
    return J({ ok: true });
  }
  if (p === '/admin/edit') {
    const row = await env.DB.prepare('SELECT id,role FROM users WHERE id=?').bind(String(b.id)).first();
    if (!row) return J({ error: 'الحساب غير موجود' }, 404);
    const name = b.name === undefined ? null : String(b.name).trim();
    if (name !== null && (name.length < 2 || name.length > 60)) return J({ error: 'الاسم من 2 إلى 60 حرفًا' }, 400);
    const stage = row.role === 'student' ? intOrNull(b.stage) : null;
    const phone = b.phone === undefined ? null : String(b.phone).trim().slice(0, 30);
    await env.DB.prepare('UPDATE users SET name=COALESCE(?,name), stage=COALESCE(?,stage), phone=COALESCE(?,phone) WHERE id=?').bind(name, stage, phone, row.id).run();
    return J({ ok: true });
  }
  return J({ error: 'مسار غير معروف' }, 404);
}

async function lesson(req, env, me) {
  const day = new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10);
  const kk = 'u:' + me.id + ':' + day;
  const used = parseInt((await env.LIMITS.get(kk)) || '0', 10);
  if (used >= LIMIT) return J({ error: 'استهلكت تحضيراتك اليومية (' + LIMIT + '). جرّب غدًا.', left: 0 }, 429);
  const b = await body(req);
  if (!b.prompt || typeof b.prompt !== 'string') return J({ error: 'لا يوجد نص' }, 400);
  if (!env.GEMINI_API_KEY) return J({ error: 'مفتاح Gemini غير مضبوط على الخادم' }, 500);
  const parts = [{ text: b.prompt.slice(0, 30000) }];
  if (b.image) {
    if (typeof b.image !== 'string' || b.image.length > 8000000) return J({ error: 'الصورة كبيرة جدًا' }, 413);
    parts.push({ inline_data: { mime_type: String(b.mime || 'image/jpeg').slice(0, 40), data: b.image } });
  }
  const { text, err } = await gemini(env, { contents: [{ parts }], generationConfig: { responseMimeType: 'application/json' } }, 35000);
  if (!text) return J({ error: err || 'لا يوجد رد' }, 502);
  await env.LIMITS.put(kk, String(used + 1), { expirationTtl: 172800 });
  return J({ text, left: LIMIT - used - 1 });
}

async function newCode(env) {
  for (let i = 0; i < 8; i++) {
    const c = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
    if (!(await env.LIMITS.get('exam:' + c))) return c;
  }
  throw new Error('code');
}
const isT = me => me.role === 'teacher' || me.role === 'admin';

async function exam(req, env, u, p, me) {
  const K = env.LIMITS;
  if (p === '/exam/publish' && req.method === 'POST') {
    if (!isT(me)) return J({ error: 'للمعلمين فقط' }, 403);
    const e = (await body(req)).exam;
    if (!e || !Array.isArray(e.questions) || !e.questions.length || e.questions.length > 50) return J({ error: 'امتحان غير صالح (من 1 إلى 50 سؤالًا)' }, 400);
    if (!e.questions.every(q => q && q.id && q.type && Array.isArray(q.v) && q.v.length)) return J({ error: 'أسئلة غير صالحة' }, 400);
    const code = await newCode(env);
    const pubx = {
      title: String(e.title || 'امتحان').slice(0, 100),
      duration: Math.min(Math.max(+e.duration || 30, 5), 240),
      settings: e.settings && typeof e.settings === 'object' ? e.settings : {},
      created: Date.now(),
      questions: e.questions.map(q => ({ id: q.id, type: q.type, pts: +q.pts || 1, v: q.v.map(v => ({ q: v.q, options: v.options })) }))
    };
    const key = {};
    e.questions.forEach(q => { key[q.id] = q.v.map(v => v.a == null ? null : v.a); });
    await K.put('exam:' + code, JSON.stringify({ pub: pubx, key, owner: me.id }), { expirationTtl: 60 * 86400 });
    return J({ code });
  }
  if (p === '/exam/join' && req.method === 'POST') {
    if (me.role !== 'student') return J({ error: 'الدخول للامتحان بحساب طالب' }, 403);
    const code = String((await body(req)).code || '').trim();
    if (!/^\d{6}$/.test(code)) return J({ error: 'أدخل رمز الامتحان' }, 400);
    const raw = await K.get('exam:' + code);
    if (!raw) return J({ error: 'رمز الامتحان غير موجود' }, 404);
    const ex = JSON.parse(raw);
    if (await K.get('res:' + code + ':' + me.id)) return J({ error: 'سبق أن أنهيت هذا الامتحان' }, 409);
    let att = JSON.parse((await K.get('att:' + code + ':' + me.id)) || 'null');
    if (!att) {
      if (await K.get('closed:' + code)) return J({ error: 'هذا الامتحان مغلق' }, 403);
      att = { id: rid(8), seed: Math.floor(Math.random() * 2147483647), start: Date.now(), name: me.name };
      await K.put('att:' + code + ':' + me.id, JSON.stringify(att), { expirationTtl: 60 * 86400, metadata: { n: me.name, st: att.start } });
    }
    const left = ex.pub.duration * 60000 - (Date.now() - att.start);
    return J({ exam: ex.pub, seed: att.seed, attemptId: att.id, leftMs: Math.max(0, left), name: att.name });
  }
  if (p === '/exam/submit' && req.method === 'POST') {
    if (me.role !== 'student') return J({ error: 'للطلاب فقط' }, 403);
    const b = await body(req);
    const code = String(b.code || '').slice(0, 20);
    const raw = await K.get('exam:' + code);
    if (!raw) return J({ error: 'الامتحان غير موجود' }, 404);
    const att = JSON.parse((await K.get('att:' + code + ':' + me.id)) || 'null');
    if (!att || att.id !== b.attemptId) return J({ error: 'جلسة غير صالحة' }, 403);
    if (await K.get('res:' + code + ':' + me.id)) return J({ error: 'تم التسليم مسبقًا' }, 409);
    const ex = JSON.parse(raw);
    const byId = {};
    (Array.isArray(b.answers) ? b.answers.slice(0, 50) : []).forEach(a => { if (a && a.id) byId[a.id] = a; });
    let score = 0, max = 0, essayMax = 0;
    const ans = [], essay = {};
    ex.pub.questions.forEach(q => {
      const a = byId[q.id] || {};
      const vi = Math.max(0, Math.min(q.v.length - 1, +a.vi || 0));
      const ms = Math.min(+a.ms || 0, 99999999);
      if (q.type === 'essay') { essay[q.id] = String(a.a || '').slice(0, 2000); essayMax += q.pts; ans.push({ vi, a: 'e', ms }); return; }
      max += q.pts;
      const k = ex.key[q.id] ? ex.key[q.id][vi] : null;
      const ok = a.a !== undefined && a.a !== null && a.a === k;
      if (ok) score += q.pts;
      ans.push({ vi, a: a.a == null ? '-' : (typeof a.a === 'boolean' ? (a.a ? 1 : 0) : a.a), ms });
    });
    const late = Date.now() - att.start > ex.pub.duration * 60000 + 30000;
    const lg = b.log && typeof b.log === 'object' ? b.log : {};
    const ex2 = (Array.isArray(lg.exits) ? lg.exits : []).slice(0, 30).map(x => Math.round((+x || 0) / 1000));
    const meta = fit({
      n: att.name, u: me.id, s: score, m: max, e: essayMax, st: att.start, en: Date.now(), l: late ? 1 : 0,
      x: ex2.length, aw: Math.round((+lg.away || 0) / 1000), p: Math.min(+lg.paste || 0, 99), r: String(b.reason || '').slice(0, 12),
      a: ans.map(x => x.vi + '.' + x.a).join(','), t: ans.map(x => Math.round(x.ms / 1000)).join(',')
    });
    await K.put('res:' + code + ':' + me.id, JSON.stringify({ essay, exits: ex2 }), { expirationTtl: 60 * 86400, metadata: meta });
    if (max > 0) {
      try {
        await env.DB.prepare("INSERT INTO grades (id,student_id,subject,title,score,max,day,src,by_id,ts) VALUES (?,?,NULL,?,?,?,?,'exam',NULL,?)")
          .bind('g' + rid(7), me.id, ex.pub.title, score, max, dayNow(), Date.now()).run();
      } catch (e) { console.error(e); }
    }
    const show = !!(ex.pub.settings && ex.pub.settings.showResult);
    return J(show ? { done: true, score, max, essayMax } : { done: true });
  }
  const code = (u.searchParams.get('code') || '').slice(0, 20);
  const raw = await K.get('exam:' + code);
  if (p === '/exam/results' && req.method === 'GET') {
    if (!isT(me)) return J({ error: 'للمعلمين فقط' }, 403);
    if (!raw) return J({ error: 'الامتحان غير موجود' }, 404);
    const ex = JSON.parse(raw);
    if (me.role !== 'admin' && ex.owner !== me.id) return J({ error: 'هذا الامتحان ليس لك' }, 403);
    const rl = await K.list({ prefix: 'res:' + code + ':', limit: 1000 });
    const al = await K.list({ prefix: 'att:' + code + ':', limit: 1000 });
    const done = new Set(rl.keys.map(k => k.name.slice(('res:' + code + ':').length)));
    const inProgress = al.keys.filter(k => !done.has(k.name.slice(('att:' + code + ':').length))).map(k => k.metadata || {});
    return J({
      title: ex.pub.title, duration: ex.pub.duration, settings: ex.pub.settings, questions: ex.pub.questions, key: ex.key,
      closed: !!(await K.get('closed:' + code)),
      results: rl.keys.map(k => k.metadata || {}), inProgress
    });
  }
  if (p === '/exam/result' && req.method === 'GET') {
    if (!isT(me)) return J({ error: 'للمعلمين فقط' }, 403);
    if (!raw) return J({ error: 'الامتحان غير موجود' }, 404);
    const ex = JSON.parse(raw);
    if (me.role !== 'admin' && ex.owner !== me.id) return J({ error: 'هذا الامتحان ليس لك' }, 403);
    const name = u.searchParams.get('name') || '';
    const rl = await K.list({ prefix: 'res:' + code + ':', limit: 1000 });
    const hit = rl.keys.find(k => (k.metadata || {}).n === name);
    const v = hit ? await K.get(hit.name) : null;
    return v ? J(JSON.parse(v)) : J({ error: 'غير موجود' }, 404);
  }
  if (p === '/exam/close' && req.method === 'POST') {
    if (!isT(me)) return J({ error: 'للمعلمين فقط' }, 403);
    const c = String((await body(req)).code || '').slice(0, 20);
    const r2 = await K.get('exam:' + c);
    if (!r2) return J({ error: 'الامتحان غير موجود' }, 404);
    const ex = JSON.parse(r2);
    if (me.role !== 'admin' && ex.owner !== me.id) return J({ error: 'هذا الامتحان ليس لك' }, 403);
    await K.put('closed:' + c, '1', { expirationTtl: 60 * 86400 });
    return J({ closed: true });
  }
  return J({ error: 'مسار غير معروف' }, 404);
}

const dayNow = () => new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10);
const dayAgo = n => new Date(Date.now() + 2 * 3600 * 1000 - n * 86400000).toISOString().slice(0, 10);
const okDay = x => /^\d{4}-\d{2}-\d{2}$/.test(String(x)) && !isNaN(Date.parse(x));
const staff = me => me.role === 'teacher' || me.role === 'admin';
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

function alertsFor(att, grades) {
  const out = [], from = dayAgo(30);
  const a30 = att.filter(x => x.day >= from), n = a30.length;
  const ab = a30.filter(x => x.status === 'a').length, la = a30.filter(x => x.status === 'l').length;
  if (ab >= 3 && n >= 5 && ab / n >= 0.2) out.push({ k: 'abs', t: 'غياب متكرر: ' + ab + ' أيام من ' + n + ' في آخر 30 يومًا' });
  if (la >= 4) out.push({ k: 'late', t: 'تأخر متكرر: ' + la + ' مرات في آخر 30 يومًا' });
  const pc = grades.filter(g => g.max > 0).map(g => g.score * 100 / g.max);
  if (pc.length >= 2 && mean(pc.slice(0, 5)) < 50) out.push({ k: 'low', t: 'مستوى منخفض: متوسط آخر الدرجات ' + Math.round(mean(pc.slice(0, 5))) + '%' });
  if (pc.length >= 6) {
    const r = mean(pc.slice(0, 3)), o = mean(pc.slice(3, 6));
    if (o - r >= 15) out.push({ k: 'drop', t: 'تراجع في الدرجات: من ' + Math.round(o) + '% إلى ' + Math.round(r) + '%' });
  }
  return out;
}

async function track(req, env, u, p, me) {
  const get = req.method === 'GET', db = env.DB;
  if (p === '/children') {
    if (me.role !== 'parent') return J({ error: 'لأولياء الأمور فقط' }, 403);
    const r = await db.prepare('SELECT u.id,u.name,u.stage FROM links l JOIN users u ON u.id=l.student_id WHERE l.parent_id=? AND u.active=1 ORDER BY u.name').bind(me.id).all();
    return J({ children: r.results });
  }
  if (p === '/student' && get) {
    const id = u.searchParams.get('id') || (me.role === 'student' ? me.id : '');
    let ok = staff(me) || (me.role === 'student' && id === me.id);
    if (!ok && me.role === 'parent') ok = !!(await db.prepare('SELECT 1 AS x FROM links WHERE parent_id=? AND student_id=?').bind(me.id, id).first());
    if (!ok) return J({ error: 'غير مسموح' }, 403);
    const st = await db.prepare("SELECT id,name,stage,username FROM users WHERE id=? AND role='student'").bind(id).first();
    if (!st) return J({ error: 'الطالب غير موجود' }, 404);
    const att = (await db.prepare('SELECT day,status FROM attendance WHERE student_id=? ORDER BY day DESC LIMIT 120').bind(id).all()).results;
    const grades = (await db.prepare('SELECT id,subject,title,score,max,day,src FROM grades WHERE student_id=? ORDER BY day DESC, ts DESC LIMIT 100').bind(id).all()).results;
    let play = null;
    try { play = await playStats(db, id); } catch (e) { console.error(e); }
    return J({ user: st, att, grades, alerts: alertsFor(att, grades), play });
  }
  if (!staff(me)) return J({ error: 'للمعلمين والإدارة فقط' }, 403);
  if (p === '/roster' && get) {
    const sv = u.searchParams.get('stage');
    if (sv !== null && sv !== '' && !Number.isInteger(+sv)) return J({ error: 'صف غير صحيح' }, 400);
    const r = sv === null || sv === ''
      ? await db.prepare("SELECT id,name,stage FROM users WHERE role='student' AND active=1 ORDER BY name LIMIT 500").all()
      : await db.prepare("SELECT id,name,stage FROM users WHERE role='student' AND active=1 AND stage=? ORDER BY name LIMIT 500").bind(+sv).all();
    return J({ students: r.results });
  }
  if (p === '/att' && get) {
    const day = u.searchParams.get('day') || dayNow(), sv = u.searchParams.get('stage');
    if (!okDay(day)) return J({ error: 'تاريخ غير صحيح' }, 400);
    if (sv === null || sv === '' || !Number.isInteger(+sv)) return J({ error: 'اختر الصف' }, 400);
    const stage = +sv;
    const sts = (await db.prepare("SELECT id,name FROM users WHERE role='student' AND active=1 AND stage=? ORDER BY name LIMIT 500").bind(stage).all()).results;
    const ms = (await db.prepare('SELECT student_id,status,note FROM attendance WHERE day=?').bind(day).all()).results;
    const by = {}; ms.forEach(m => by[m.student_id] = m);
    return J({ day, students: sts.map(s => ({ id: s.id, name: s.name, status: by[s.id] ? by[s.id].status : null, note: by[s.id] ? by[s.id].note : '' })) });
  }
  if (p === '/att' && req.method === 'POST') {
    const b = await body(req);
    if (!okDay(b.day)) return J({ error: 'تاريخ غير صحيح' }, 400);
    const list = (Array.isArray(b.marks) ? b.marks : []).slice(0, 300).filter(m => m && ['p', 'a', 'l', 'e'].includes(m.s));
    if (!list.length) return J({ error: 'لا توجد بيانات' }, 400);
    const known = new Set((await db.prepare("SELECT id FROM users WHERE role='student'").all()).results.map(x => x.id));
    const sql = 'INSERT INTO attendance (student_id,day,status,note,by_id,ts) VALUES (?,?,?,?,?,?) ON CONFLICT(student_id,day) DO UPDATE SET status=excluded.status,note=excluded.note,by_id=excluded.by_id,ts=excluded.ts';
    const now = Date.now(), ok = list.filter(m => known.has(String(m.id)));
    if (ok.length) await db.batch(ok.map(m => db.prepare(sql).bind(String(m.id), b.day, m.s, String(m.note || '').slice(0, 100), me.id, now)));
    return J({ saved: ok.length });
  }
  if (p === '/grade' && req.method === 'POST') {
    const b = await body(req);
    const score = +b.score, max = +b.max, title = String(b.title || '').trim().slice(0, 60);
    const day = b.day ? String(b.day) : dayNow();
    if (!title || !isFinite(score) || !isFinite(max) || max <= 0 || max > 1000 || score < 0 || score > max) return J({ error: 'تحقق من العنوان والدرجة والدرجة العظمى' }, 400);
    if (!okDay(day)) return J({ error: 'تاريخ غير صحيح' }, 400);
    const st = await db.prepare("SELECT id FROM users WHERE id=? AND role='student'").bind(String(b.student)).first();
    if (!st) return J({ error: 'اختر طالبًا' }, 400);
    const sub = intOrNull(b.subject);
    const id = 'g' + rid(7);
    await db.prepare('INSERT INTO grades (id,student_id,subject,title,score,max,day,src,by_id,ts) VALUES (?,?,?,?,?,?,?,NULL,?,?)').bind(id, st.id, sub, title, score, max, day, me.id, Date.now()).run();
    return J({ id });
  }
  if (p === '/grade/del' && req.method === 'POST') {
    const b = await body(req);
    const g = await db.prepare('SELECT id,src,by_id FROM grades WHERE id=?').bind(String(b.id)).first();
    if (!g) return J({ error: 'غير موجود' }, 404);
    if (me.role !== 'admin' && (g.src || g.by_id !== me.id)) return J({ error: 'لا يمكنك حذف هذه الدرجة' }, 403);
    await db.prepare('DELETE FROM grades WHERE id=?').bind(g.id).run();
    return J({ ok: true });
  }
  if (p === '/alerts' && get) return J({ list: await alertList(db) });
  return J({ error: 'مسار غير معروف' }, 404);
}

const dayShift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const CAP = { cards: 1, quiz: 3, match: 2 };

async function playStats(db, id) {
  const rows = (await db.prepare('SELECT lib_id,game,score,max,pts,day FROM play WHERE student_id=? ORDER BY day DESC LIMIT 1000').bind(id).all()).results;
  const total = rows.reduce((s, r) => s + r.pts, 0);
  const days = [...new Set(rows.map(r => r.day))];
  const has = new Set(days);
  let streak = 0, d = dayNow();
  if (!has.has(d)) d = dayShift(d, -1);
  while (has.has(d)) { streak++; d = dayShift(d, -1); }
  let best = 0, run = 0, prev = null;
  [...days].sort().forEach(x => { run = prev && dayShift(prev, 1) === x ? run + 1 : 1; prev = x; if (run > best) best = run; });
  const badges = [];
  if (rows.length >= 1) badges.push('first');
  if (total >= 100) badges.push('p100');
  if (total >= 500) badges.push('p500');
  if (total >= 1000) badges.push('p1000');
  if (best >= 3) badges.push('s3');
  if (best >= 7) badges.push('s7');
  if (rows.some(r => r.game === 'quiz' && r.max > 0 && r.score === r.max)) badges.push('perfect');
  if (new Set(rows.map(r => r.lib_id)).size >= 5) badges.push('explorer');
  if (new Set(rows.map(r => r.game)).size >= 3) badges.push('all3');
  return { total, level: Math.floor(total / 100) + 1, streak, best, badges, plays: rows.length };
}

function cleanPlan(p, withQ) {
  const arr = (a, n) => (Array.isArray(a) ? a : []).slice(0, n);
  const str = (x, n) => String(x == null ? '' : x).slice(0, n);
  const out = {
    concepts: arr(p.concepts, 30).map(c => ({ term: str(c && c.term, 80), meaning: str(c && c.meaning, 300) })).filter(c => c.term && c.meaning),
    explanation: arr(p.explanation, 20).map(x => str(x, 500)),
    summary: arr(p.summary, 10).map(x => str(x, 300)),
    flow: arr(p.flow, 10).map(x => str(x, 80))
  };
  if (withQ !== false) {
    const q = p.questions || {};
    out.questions = {
      mcq: arr(q.mcq, 20).filter(m => m && m.q && Array.isArray(m.options) && m.options.length >= 2 && Number.isInteger(m.answer) && m.answer >= 0 && m.answer < Math.min(m.options.length, 6))
        .map(m => ({ q: str(m.q, 300), options: m.options.slice(0, 6).map(o => str(o, 150)), answer: m.answer })),
      tf: arr(q.tf, 20).filter(m => m && m.q && typeof m.answer === 'boolean').map(m => ({ q: str(m.q, 300), answer: m.answer }))
    };
  }
  return out;
}

async function libx(req, env, u, p, me) {
  const db = env.DB, get = req.method === 'GET';
  if (me.role === 'parent') return J({ error: 'غير متاح لولي الأمر' }, 403);
  if (p === '/lib' && get) {
    let stage = u.searchParams.get('stage');
    if (me.role === 'student') { if (me.stage === null || me.stage === undefined) return J({ list: [] }); stage = String(me.stage); }
    if (stage !== null && stage !== '' && !Number.isInteger(+stage)) return J({ error: 'صف غير صحيح' }, 400);
    const base = 'SELECT l.id,l.stage,l.subject,l.title,l.ts,u.name AS owner FROM lib l LEFT JOIN users u ON u.id=l.owner';
    const r = stage === null || stage === ''
      ? await db.prepare(base + ' ORDER BY l.ts DESC LIMIT 100').all()
      : await db.prepare(base + ' WHERE l.stage=? ORDER BY l.ts DESC LIMIT 100').bind(+stage).all();
    return J({ list: r.results });
  }
  if (p === '/lib/item' && get) {
    const it = await db.prepare('SELECT id,owner,stage,subject,title,lang,plan FROM lib WHERE id=?').bind(String(u.searchParams.get('id') || '')).first();
    if (!it) return J({ error: 'الدرس غير موجود' }, 404);
    if (me.role === 'student' && it.stage !== me.stage) return J({ error: 'هذا الدرس ليس لصفك' }, 403);
    return J({ item: { id: it.id, stage: it.stage, subject: it.subject, title: it.title, lang: it.lang, plan: JSON.parse(it.plan) } });
  }
  if (p === '/play' && req.method === 'POST') {
    if (me.role !== 'student') return J({ error: 'للطلاب فقط' }, 403);
    const b = await body(req);
    const game = String(b.game), score = Math.round(+b.score), max = Math.round(+b.max);
    if (!CAP[game] || !isFinite(score) || !isFinite(max) || max < 1 || max > 50 || score < 0 || score > max) return J({ error: 'بيانات غير صحيحة' }, 400);
    const it = await db.prepare('SELECT id,stage FROM lib WHERE id=?').bind(String(b.lib)).first();
    if (!it || it.stage !== me.stage) return J({ error: 'الدرس غير متاح' }, 403);
    const before = await playStats(db, me.id), day = dayNow();
    const c = await db.prepare('SELECT COUNT(*) AS c FROM play WHERE student_id=? AND lib_id=? AND game=? AND day=? AND pts>0').bind(me.id, it.id, game, day).first();
    let pts = game === 'cards' ? 5 : game === 'quiz' ? Math.round(score / max * 20) : Math.round(score / max * 15);
    if (c.c >= CAP[game]) pts = 0;
    await db.prepare('INSERT INTO play (id,student_id,lib_id,game,score,max,pts,day,ts) VALUES (?,?,?,?,?,?,?,?,?)').bind('y' + rid(7), me.id, it.id, game, score, max, pts, day, Date.now()).run();
    const after = await playStats(db, me.id);
    return J({ pts, capped: c.c >= CAP[game], stats: after, newBadges: after.badges.filter(x => !before.badges.includes(x)) });
  }
  if (me.role !== 'teacher' && me.role !== 'admin') return J({ error: 'للمعلمين فقط' }, 403);
  if (p === '/lib/publish' && req.method === 'POST') {
    const b = await body(req);
    const stage = Number.isInteger(+b.stage) && b.stage !== null && b.stage !== '' ? +b.stage : -1;
    if (stage < 0 || stage > 40 || !b.plan || typeof b.plan !== 'object') return J({ error: 'بيانات غير صحيحة' }, 400);
    const plan = cleanPlan(b.plan, b.withQ);
    if (!plan.explanation.length && !plan.concepts.length) return J({ error: 'الدرس فارغ' }, 400);
    const title = String(b.title || '').trim().slice(0, 100) || 'درس';
    const sub = intOrNull(b.subject);
    const id = 'l' + rid(7);
    await db.prepare('INSERT INTO lib (id,owner,stage,subject,title,lang,plan,ts) VALUES (?,?,?,?,?,?,?,?)').bind(id, me.id, stage, sub, title, String(b.lang || '').slice(0, 8), JSON.stringify(plan), Date.now()).run();
    return J({ id });
  }
  if (p === '/lib/del' && req.method === 'POST') {
    const b = await body(req);
    const it = await db.prepare('SELECT id,owner FROM lib WHERE id=?').bind(String(b.id)).first();
    if (!it) return J({ error: 'غير موجود' }, 404);
    if (me.role !== 'admin' && it.owner !== me.id) return J({ error: 'ليس درسك' }, 403);
    await db.prepare('DELETE FROM lib WHERE id=?').bind(it.id).run();
    return J({ ok: true });
  }
  return J({ error: 'مسار غير معروف' }, 404);
}

async function alertList(db) {
  const sts = (await db.prepare("SELECT id,name,stage FROM users WHERE role='student' AND active=1 LIMIT 500").all()).results;
  const at = (await db.prepare('SELECT student_id,day,status FROM attendance WHERE day>=?').bind(dayAgo(30)).all()).results;
  const gr = (await db.prepare('SELECT student_id,score,max,day,ts FROM grades WHERE day>=? ORDER BY day DESC, ts DESC LIMIT 5000').bind(dayAgo(90)).all()).results;
  const A = {}, G = {};
  at.forEach(x => (A[x.student_id] = A[x.student_id] || []).push({ day: x.day, status: x.status }));
  gr.forEach(x => (G[x.student_id] = G[x.student_id] || []).push(x));
  const out = [];
  sts.forEach(s => { const al = alertsFor(A[s.id] || [], G[s.id] || []); if (al.length) out.push({ id: s.id, name: s.name, stage: s.stage, alerts: al }); });
  out.sort((a, b) => b.alerts.length - a.alerts.length);
  return out;
}

async function school(req, env, u, p, me) {
  const db = env.DB, get = req.method === 'GET';
  if (p === '/ann' && get) {
    const base = 'SELECT a.id,a.stage,a.title,a.body,a.ts,u.name AS author FROM ann a LEFT JOIN users u ON u.id=a.author';
    let rows;
    if (me.role === 'student') {
      rows = (await db.prepare(base + ' WHERE a.stage IS NULL OR a.stage=? ORDER BY a.ts DESC LIMIT 50').bind(me.stage === undefined ? null : me.stage).all()).results;
    } else if (me.role === 'parent') {
      const st = (await db.prepare('SELECT DISTINCT u.stage AS stage FROM links l JOIN users u ON u.id=l.student_id WHERE l.parent_id=? AND u.stage IS NOT NULL').bind(me.id).all()).results.map(x => x.stage);
      rows = (await db.prepare(base + ' WHERE a.stage IS NULL' + (st.length ? ' OR a.stage IN (' + st.map(() => '?').join(',') + ')' : '') + ' ORDER BY a.ts DESC LIMIT 50').bind(...st).all()).results;
    } else {
      rows = (await db.prepare(base + ' ORDER BY a.ts DESC LIMIT 50').all()).results;
    }
    return J({ list: rows });
  }
  if (p === '/ann/post' && req.method === 'POST') {
    if (!staff(me)) return J({ error: 'للمعلمين والإدارة فقط' }, 403);
    const b = await body(req);
    const title = String(b.title || '').trim().slice(0, 100), text = String(b.body || '').trim().slice(0, 1500);
    if (title.length < 2 || !text) return J({ error: 'اكتب عنوانًا ونصًا للإعلان' }, 400);
    const stage = b.stage === null || b.stage === undefined || b.stage === '' ? null : (Number.isInteger(+b.stage) && +b.stage >= 0 && +b.stage <= 40 ? +b.stage : -1);
    if (stage === -1) return J({ error: 'صف غير صحيح' }, 400);
    const id = 'a' + rid(7);
    await db.prepare('INSERT INTO ann (id,author,stage,title,body,ts) VALUES (?,?,?,?,?,?)').bind(id, me.id, stage, title, text, Date.now()).run();
    // إشعار اختياري: يُرسل فقط إذا طلب التطبيق ذلك صراحة (push: true). لا يؤثر على نشر الإعلان إن فشل.
    if (b.push === true) {
      const job = sendPushToAudience(env, stage, title, text.slice(0, 200), { type: 'announcement', id })
        .catch(e => console.error('announcement push failed [' + (e && e.code || 'ERR') + ']: ' + (e && e.message)));
      const cx = CTXS.get(req);
      if (cx && cx.waitUntil) cx.waitUntil(job); else await job;
    }
    return J({ id, push: b.push === true });
  }
  if (p === '/ann/del' && req.method === 'POST') {
    if (!staff(me)) return J({ error: 'للمعلمين والإدارة فقط' }, 403);
    const b = await body(req);
    const a = await db.prepare('SELECT id,author FROM ann WHERE id=?').bind(String(b.id)).first();
    if (!a) return J({ error: 'غير موجود' }, 404);
    if (me.role !== 'admin' && a.author !== me.id) return J({ error: 'ليس إعلانك' }, 403);
    await db.prepare('DELETE FROM ann WHERE id=?').bind(a.id).run();
    return J({ ok: true });
  }
  if (p === '/report' && get) {
    if (me.role !== 'admin') return J({ error: 'للإدارة فقط' }, 403);
    const out = {}, q = async (sql, ...a) => (await db.prepare(sql).bind(...a).all()).results;
    out.users = await q('SELECT role, COUNT(*) AS c FROM users WHERE active=1 GROUP BY role');
    const tryq = async (k, f, d) => { try { out[k] = await f(); } catch (e) { console.error(e); out[k] = d; } };
    await tryq('attToday', () => q('SELECT u.stage AS stage, a.status AS status, COUNT(*) AS c FROM attendance a JOIN users u ON u.id=a.student_id WHERE a.day=? GROUP BY u.stage, a.status', dayNow()), []);
    await tryq('att7', () => q('SELECT status, COUNT(*) AS c FROM attendance WHERE day>=? GROUP BY status', dayAgo(6)), []);
    await tryq('grades', () => q('SELECT u.stage AS stage, AVG(g.score*100.0/g.max) AS avg, COUNT(*) AS n FROM grades g JOIN users u ON u.id=g.student_id WHERE g.max>0 AND g.day>=? GROUP BY u.stage ORDER BY u.stage', dayAgo(90)), []);
    await tryq('top', () => q('SELECT u.name AS name, u.stage AS stage, SUM(p.pts) AS pts FROM play p JOIN users u ON u.id=p.student_id GROUP BY p.student_id ORDER BY pts DESC LIMIT 5'), []);
    await tryq('lessons', async () => (await db.prepare('SELECT COUNT(*) AS c FROM lib').first()).c, null);
    await tryq('alerts', async () => (await alertList(db)).length, null);
    return J(out);
  }
  return J({ error: 'مسار غير معروف' }, 404);
}

async function ask(req, env, me) {
  if (me.role === 'parent') return J({ error: 'غير متاح' }, 403);
  if (!env.GEMINI_API_KEY) return J({ error: 'مفتاح Gemini غير مضبوط على الخادم' }, 500);
  const db = env.DB, b = await body(req);
  const q = String(b.q || '').trim().slice(0, 300);
  if (q.length < 2) return J({ error: 'اكتب سؤالك' }, 400);
  const lim = me.role === 'student' ? 10 : 30, kk = 'q:' + me.id + ':' + dayNow();
  const used = parseInt((await env.LIMITS.get(kk)) || '0', 10);
  if (used >= lim) return J({ error: 'استهلكت أسئلتك اليومية (' + lim + '). جرّب غدًا.', left: 0 }, 429);
  const it = await db.prepare('SELECT id,stage,title,plan FROM lib WHERE id=?').bind(String(b.lib)).first();
  if (!it) return J({ error: 'الدرس غير موجود' }, 404);
  if (me.role === 'student' && it.stage !== me.stage) return J({ error: 'هذا الدرس ليس لصفك' }, 403);
  const pl = JSON.parse(it.plan);
  const ctx = ('العنوان: ' + it.title + '\nالمفاهيم:\n' + (pl.concepts || []).map(c => '- ' + c.term + ': ' + c.meaning).join('\n') + '\nالشرح:\n' + (pl.explanation || []).map((x, i) => (i + 1) + '. ' + x).join('\n') + '\nالملخص:\n' + (pl.summary || []).join('\n')).slice(0, 6000);
  const hist = (Array.isArray(b.hist) ? b.hist : []).slice(-3).map(h => 'الطالب: ' + String((h && h.q) || '').slice(0, 300) + '\nالمساعد: ' + String((h && h.a) || '').slice(0, 500)).join('\n');
  const prompt = 'أنت مساعد تعليمي لطلاب المدارس في ليبيا. أجب عن سؤال الطالب بالاعتماد على محتوى الدرس أدناه.\n' +
    'الشروط:\n- أجب بلغة سؤال الطالب (عربي أو English).\n- المستوى مناسب للصف: ' + String(b.grade || '').slice(0, 40) + '. اجعل الإجابة من 2 إلى 5 جمل بسيطة وواضحة، ويمكنك إضافة مثال قصير.\n' +
    '- إن لم يكن الجواب في الدرس فقل ذلك بوضوح، وأعطِ معلومة عامة قصيرة فقط إن كنت متأكدًا منها علميًا، ثم انصحه بسؤال معلمه. لا تخترع معلومات.\n' +
    '- لا تحل الواجبات أو الامتحانات بدل الطالب؛ ساعده على الفهم بإرشاده خطوة بخطوة.\n- لا تستخدم أي رموز تنسيق (نجوم أو عناوين أو قوائم)، لأن الإجابة ستُقرأ بصوت عالٍ. اكتب جملًا عادية فقط.\n\n' +
    'محتوى الدرس:\n' + ctx + '\n\n' + (hist ? 'المحادثة السابقة:\n' + hist + '\n\n' : '') + 'سؤال الطالب: ' + q;
  const r = await gemini(env, { contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, maxOutputTokens: 1024 } }, 30000);
  const text = r.text.replace(/[*_#`>]+/g, '').replace(/\n{2,}/g, '\n').trim();
  if (!text) return J({ error: r.err || 'تعذّر الحصول على إجابة، حاول مرة أخرى' }, 502);
  await env.LIMITS.put(kk, String(used + 1), { expirationTtl: 172800 });
  return J({ a: text, left: lim - used - 1 });
}

/* ---------- جدول الحصص والتنبيه قبل الحصة وتسجيل الحصص المعطاة ---------- */

/* الجداول تُنشأ تلقائيًا عند أول استخدام (IF NOT EXISTS) ولا تمس أي جدول موجود */
const TT_DDL = [
  'CREATE TABLE IF NOT EXISTS tt_periods (no INTEGER PRIMARY KEY, start_time TEXT NOT NULL, end_time TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS tt_slots (id TEXT PRIMARY KEY, day INTEGER NOT NULL, period_no INTEGER NOT NULL, stage INTEGER NOT NULL, subject TEXT NOT NULL, teacher_id TEXT NOT NULL, created_day TEXT NOT NULL, deleted_day TEXT)',
  'CREATE UNIQUE INDEX IF NOT EXISTS tt_slot_teacher ON tt_slots(day, period_no, teacher_id) WHERE deleted_day IS NULL',
  'CREATE UNIQUE INDEX IF NOT EXISTS tt_slot_stage ON tt_slots(day, period_no, stage) WHERE deleted_day IS NULL',
  'CREATE TABLE IF NOT EXISTS tt_given (slot_id TEXT NOT NULL, day TEXT NOT NULL, teacher_id TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (slot_id, day))',
  'CREATE TABLE IF NOT EXISTS tt_notified (slot_id TEXT NOT NULL, day TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (slot_id, day))',
  'CREATE TABLE IF NOT EXISTS tt_off (day TEXT PRIMARY KEY)'
];
let ttReady = false;

async function ensureTT(env) {
  if (ttReady) return;
  await env.DB.batch(TT_DDL.map(s => env.DB.prepare(s)));
  ttReady = true;
}

/* التوقيت المحلي (ليبيا UTC+2) و dow: 0 = الأحد */
function localNow() {
  const iso = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
  const day = iso.slice(0, 10);
  return { day, hm: iso.slice(11, 16), dow: new Date(day + 'T00:00:00Z').getUTCDay() };
}
const okHM = x => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(x));
const hmMin = s => +String(s).slice(0, 2) * 60 + +String(s).slice(3, 5);
const stageLabel = n => STAGE_NAMES[n] || 'الصف';

async function tt(req, env, u, p, me) {
  await ensureTT(env);

  const db = env.DB, get = req.method === 'GET', post = req.method === 'POST';
  const isAdmin = me.role === 'admin';
  const canTeach = me.role === 'teacher' || me.role === 'admin';

  /* ---- قراءة ---- */
  if (p === '/tt/periods' && get) {
    return J({ periods: (await db.prepare('SELECT no,start_time,end_time FROM tt_periods ORDER BY no').all()).results });
  }

  if (p === '/tt/slots' && get) {
    let sql = 'SELECT s.id,s.day,s.period_no,s.stage,s.subject,s.teacher_id,u.name AS teacher,p.start_time,p.end_time FROM tt_slots s JOIN users u ON u.id=s.teacher_id LEFT JOIN tt_periods p ON p.no=s.period_no WHERE s.deleted_day IS NULL';
    const args = [];

    if (me.role === 'teacher') {
      sql += ' AND s.teacher_id=?'; args.push(me.id);
    } else if (me.role === 'student') {
      if (me.stage === null || me.stage === undefined) return J({ slots: [] });
      sql += ' AND s.stage=?'; args.push(me.stage);
    } else if (me.role === 'parent') {
      const st = (await db.prepare('SELECT DISTINCT u.stage AS stage FROM links l JOIN users u ON u.id=l.student_id WHERE l.parent_id=? AND u.stage IS NOT NULL').bind(me.id).all()).results.map(x => x.stage);
      if (!st.length) return J({ slots: [] });
      sql += ' AND s.stage IN (' + st.map(() => '?').join(',') + ')'; args.push(...st);
    } else {
      const sv = u.searchParams.get('stage'), tv = u.searchParams.get('teacher');
      if (sv !== null && sv !== '') {
        if (!Number.isInteger(+sv)) return J({ error: 'صف غير صحيح' }, 400);
        sql += ' AND s.stage=?'; args.push(+sv);
      }
      if (tv) { sql += ' AND s.teacher_id=?'; args.push(String(tv)); }
    }

    sql += ' ORDER BY s.day, s.period_no';
    return J({ slots: (await db.prepare(sql).bind(...args).all()).results });
  }

  if (p === '/tt/today' && get) {
    if (!canTeach) return J({ error: 'للمعلمين فقط' }, 403);
    const t = localNow();
    const off = !!(await db.prepare('SELECT 1 AS x FROM tt_off WHERE day=?').bind(t.day).first());
    const rows = (await db.prepare(
      'SELECT s.id,s.period_no,s.stage,s.subject,p.start_time,p.end_time,g.ts AS given_ts FROM tt_slots s JOIN tt_periods p ON p.no=s.period_no LEFT JOIN tt_given g ON g.slot_id=s.id AND g.day=? WHERE s.teacher_id=? AND s.day=? AND s.deleted_day IS NULL AND s.created_day<=? ORDER BY s.period_no'
    ).bind(t.day, me.id, t.dow, t.day).all()).results;

    return J({
      day: t.day, off,
      slots: rows.map(r => {
        const given = !!r.given_ts;
        const started = t.hm >= r.start_time, ended = t.hm >= r.end_time;
        return {
          id: r.id, period_no: r.period_no, start_time: r.start_time, end_time: r.end_time,
          stage: r.stage, stage_name: stageLabel(r.stage), subject: r.subject, given,
          can_give: !off && !given && started,
          state: given ? 'given' : (!started ? 'upcoming' : (ended ? 'late' : 'open'))
        };
      })
    });
  }

  if (p === '/tt/report' && get) {
    if (!isAdmin) return J({ error: 'للإدارة فقط' }, 403);
    return J(await ttReport(env));
  }

  if (!post) return J({ error: 'مسار غير معروف' }, 404);

  /* ---- المعلم: أعطيت الحصة ---- */
  if (p === '/tt/give') {
    if (!canTeach) return J({ error: 'للمعلمين فقط' }, 403);
    const b = await body(req);
    const t = localNow();
    const s = await db.prepare('SELECT s.id,s.day,s.teacher_id,p.start_time FROM tt_slots s JOIN tt_periods p ON p.no=s.period_no WHERE s.id=? AND s.deleted_day IS NULL').bind(String(b.slot)).first();
    if (!s || s.teacher_id !== me.id) return J({ error: 'الحصة غير موجودة في جدولك' }, 404);
    if (s.day !== t.dow) return J({ error: 'هذه الحصة ليست في جدول اليوم' }, 400);
    if (await db.prepare('SELECT 1 AS x FROM tt_off WHERE day=?').bind(t.day).first()) return J({ error: 'اليوم عطلة' }, 400);
    if (t.hm < s.start_time) return J({ error: 'لم تبدأ الحصة بعد' }, 400);
    if (await db.prepare('SELECT 1 AS x FROM tt_given WHERE slot_id=? AND day=?').bind(s.id, t.day).first()) return J({ ok: true, already: true });
    await db.prepare('INSERT OR IGNORE INTO tt_given (slot_id, day, teacher_id, ts) VALUES (?,?,?,?)').bind(s.id, t.day, me.id, Date.now()).run();
    return J({ ok: true, already: false });
  }

  /* ---- الإدارة فقط ---- */
  if (!isAdmin) return J({ error: 'للإدارة فقط' }, 403);
  const b = await body(req);

  if (p === '/tt/period') {
    const no = intOrNull(b.no), st = String(b.start || ''), en = String(b.end || '');
    if (no === null || no < 1 || no > 20) return J({ error: 'رقم الحصة من 1 إلى 20' }, 400);
    if (!okHM(st) || !okHM(en) || st >= en) return J({ error: 'وقت البداية والنهاية غير صحيح (مثال 08:00 و08:45)' }, 400);
    const others = (await db.prepare('SELECT no,start_time,end_time FROM tt_periods WHERE no<>?').bind(no).all()).results;
    const clash = others.find(o => st < o.end_time && en > o.start_time);
    if (clash) return J({ error: 'يتداخل وقتها مع الحصة رقم ' + clash.no }, 409);
    await db.prepare('INSERT INTO tt_periods (no,start_time,end_time) VALUES (?,?,?) ON CONFLICT(no) DO UPDATE SET start_time=excluded.start_time,end_time=excluded.end_time').bind(no, st, en).run();
    return J({ ok: true });
  }

  if (p === '/tt/period/del') {
    const no = intOrNull(b.no);
    if (no === null) return J({ error: 'رقم غير صحيح' }, 400);
    if (await db.prepare('SELECT 1 AS x FROM tt_slots WHERE period_no=? AND deleted_day IS NULL').bind(no).first()) return J({ error: 'توجد حصص في الجدول بهذا الرقم. احذفها أولًا' }, 409);
    await db.prepare('DELETE FROM tt_periods WHERE no=?').bind(no).run();
    return J({ ok: true });
  }

  if (p === '/tt/slot') {
    const day = intOrNull(b.day), period = intOrNull(b.period), stage = intOrNull(b.stage);
    const subject = String(b.subject || '').trim().slice(0, 40);
    if (day === null || day < 0 || day > 6) return J({ error: 'اليوم غير صحيح' }, 400);
    if (stage === null || stage < 0 || stage > 40) return J({ error: 'اختر الصف' }, 400);
    if (!subject) return J({ error: 'اكتب اسم المادة' }, 400);
    const per = period === null ? null : await db.prepare('SELECT no,end_time FROM tt_periods WHERE no=?').bind(period).first();
    if (!per) return J({ error: 'الحصة غير معرّفة. أضف وقتها أولًا' }, 400);
    const th = await db.prepare("SELECT id,name FROM users WHERE id=? AND active=1 AND role IN ('teacher','admin')").bind(String(b.teacher)).first();
    if (!th) return J({ error: 'اختر معلمًا' }, 400);

    const c1 = await db.prepare('SELECT stage FROM tt_slots WHERE day=? AND period_no=? AND teacher_id=? AND deleted_day IS NULL').bind(day, period, th.id).first();
    if (c1) return J({ error: 'المعلم ' + th.name + ' لديه حصة في هذا الوقت مع ' + stageLabel(c1.stage) }, 409);
    const c2 = await db.prepare('SELECT u.name AS teacher FROM tt_slots s JOIN users u ON u.id=s.teacher_id WHERE s.day=? AND s.period_no=? AND s.stage=? AND s.deleted_day IS NULL').bind(day, period, stage).first();
    if (c2) return J({ error: stageLabel(stage) + ' لديه حصة في هذا الوقت مع المعلم ' + c2.teacher }, 409);

    // إن كانت حصة اليوم قد انتهت وقتها فلا تُحسب فائتة، ويبدأ احتسابها من الغد
    const t = localNow();
    const createdDay = day === t.dow && t.hm >= per.end_time ? dayShift(t.day, 1) : t.day;
    const id = 'tt' + rid(7);
    try {
      await db.prepare('INSERT INTO tt_slots (id,day,period_no,stage,subject,teacher_id,created_day) VALUES (?,?,?,?,?,?,?)').bind(id, day, period, stage, subject, th.id, createdDay).run();
    } catch (e) {
      if (/UNIQUE/i.test(String(e && e.message))) return J({ error: 'يوجد تعارض في هذا الوقت' }, 409);
      throw e;
    }
    return J({ id });
  }

  if (p === '/tt/slot/del') {
    // حذف ناعم: تبقى الحصص التي أُعطيت قبل الحذف ضمن الإحصاء
    await db.prepare('UPDATE tt_slots SET deleted_day=? WHERE id=? AND deleted_day IS NULL').bind(localNow().day, String(b.id)).run();
    return J({ ok: true });
  }

  if (p === '/tt/off') {
    if (!okDay(b.day)) return J({ error: 'تاريخ غير صحيح' }, 400);
    if (b.on === false) await db.prepare('DELETE FROM tt_off WHERE day=?').bind(String(b.day)).run();
    else await db.prepare('INSERT OR IGNORE INTO tt_off (day) VALUES (?)').bind(String(b.day)).run();
    return J({ ok: true });
  }

  return J({ error: 'مسار غير معروف' }, 404);
}

/* تقرير الحصص المعطاة والفائتة لكل معلم: أسبوع (آخر 7 أيام) وشهر (آخر 30 يومًا) */
async function ttReport(env) {
  const db = env.DB, t = localNow();
  const slots = (await db.prepare('SELECT s.id,s.day,s.teacher_id,s.created_day,s.deleted_day,u.name AS teacher,p.end_time FROM tt_slots s JOIN users u ON u.id=s.teacher_id JOIN tt_periods p ON p.no=s.period_no').all()).results;
  const from30 = dayShift(t.day, -29);
  const given = new Set((await db.prepare('SELECT slot_id,day FROM tt_given WHERE day>=? AND day<=?').bind(from30, t.day).all()).results.map(r => r.slot_id + '|' + r.day));
  const off = new Set((await db.prepare('SELECT day FROM tt_off WHERE day>=?').bind(from30).all()).results.map(r => r.day));

  const build = n => {
    const from = dayShift(t.day, -(n - 1)), by = {};
    for (let i = 0; i < n; i++) {
      const date = dayShift(from, i);
      if (off.has(date)) continue;
      const dow = new Date(date + 'T00:00:00Z').getUTCDay();
      for (const s of slots) {
        if (s.day !== dow || date < s.created_day || (s.deleted_day && date >= s.deleted_day)) continue;
        if (date === t.day && t.hm < s.end_time) continue; // لم تنتهِ حصة اليوم بعد
        const r = by[s.teacher_id] = by[s.teacher_id] || { id: s.teacher_id, name: s.teacher, scheduled: 0, given: 0, missed: 0 };
        r.scheduled++;
        if (given.has(s.id + '|' + date)) r.given++; else r.missed++;
      }
    }
    const teachers = Object.values(by).sort((a, b) => b.missed - a.missed || a.name.localeCompare(b.name));
    return {
      from, to: t.day, teachers,
      total: teachers.reduce((a, x) => ({ scheduled: a.scheduled + x.scheduled, given: a.given + x.given, missed: a.missed + x.missed }), { scheduled: 0, given: 0, missed: 0 })
    };
  };

  return { today: t.day, week: build(7), month: build(30) };
}

/* تنبيه المعلم قبل حصته بدقيقة. يعمل من Cron Trigger كل دقيقة، ولا يكرر التنبيه لنفس الحصة */
async function classReminders(env) {
  if (!env.DB || !env.FCM_SERVICE_ACCOUNT_JSON) return;
  await ensureTT(env);

  const t = localNow();
  if (await env.DB.prepare('SELECT 1 AS x FROM tt_off WHERE day=?').bind(t.day).first()) return;

  const nowMin = hmMin(t.hm);
  const rows = (await env.DB.prepare(
    'SELECT s.id,s.stage,s.subject,s.teacher_id,p.start_time FROM tt_slots s JOIN tt_periods p ON p.no=s.period_no JOIN users u ON u.id=s.teacher_id WHERE s.day=? AND s.deleted_day IS NULL AND s.created_day<=? AND u.active=1'
  ).bind(t.dow, t.day).all()).results;

  for (const r of rows) {
    const diff = hmMin(r.start_time) - nowMin;
    if (diff < 0 || diff > 1) continue; // دقيقة قبل البداية، أو لحظة البداية إن تأخر التشغيل

    const claim = await env.DB.prepare('INSERT OR IGNORE INTO tt_notified (slot_id, day, ts) VALUES (?,?,?)').bind(r.id, t.day, Date.now()).run();
    if (!(claim && claim.meta && claim.meta.changes)) continue;

    try {
      await sendPushToUser(env, r.teacher_id, diff ? 'حصتك بعد دقيقة' : 'حصتك تبدأ الآن', stageLabel(r.stage) + ' — ' + r.subject, { type: 'class_reminder', slot: r.id });
    } catch (e) {
      console.error('class reminder failed [' + (e && e.code || 'ERR') + ']: ' + (e && e.message));
    }
  }
}

/* ---------- مساعد ABC الذكي: تحليل الأوامر ---------- */

const PERMISSIONS = {
  admin: ['navigation', 'attendance', 'attendance_query', 'publish_announcement', 'student_lookup', 'grade_entry', 'reports', 'lesson_management', 'exam_management', 'user_management'],
  teacher: ['navigation', 'attendance', 'attendance_query', 'publish_announcement', 'student_lookup', 'grade_entry', 'lesson_management', 'exam_management'],
  student: ['navigation', 'student_progress', 'lesson_questions', 'games', 'notes', 'exams'],
  parent: ['navigation', 'children_progress', 'announcements']
};
const SENSITIVE = ['attendance', 'grade_entry', 'publish_announcement', 'lesson_management', 'exam_management', 'user_management'];
const ALL_ACTIONS = [...new Set(Object.values(PERMISSIONS).flat()), 'none'];
const PAGES = {
  admin: ['home', 'lib', 'games', 'exam', 'lessons', 'att', 'grd', 'track', 'alerts', 'ann', 'users', 'report'],
  teacher: ['home', 'lib', 'games', 'exam', 'lessons', 'att', 'grd', 'track', 'alerts', 'ann'],
  student: ['home', 'lib', 'games', 'exam'],
  parent: ['home', 'kids', 'ann']
};
const TARGETS = {
  home: 'home', 'الرئيسية': 'home',
  lib: 'lib', 'المكتبة': 'lib',
  games: 'games', 'الألعاب': 'games', 'الالعاب': 'games',
  exam: 'exam', 'الامتحانات': 'exam',
  lessons: 'lessons', 'الدروس': 'lessons',
  att: 'att', 'الحضور': 'att', 'الغياب': 'att', 'الحضور والغياب': 'att',
  grd: 'grd', 'الدرجات': 'grd',
  track: 'track', 'المتابعة': 'track', 'متابعة الطلاب': 'track',
  alerts: 'alerts', 'التنبيهات': 'alerts',
  ann: 'ann', 'الإعلانات': 'ann', 'الاعلانات': 'ann',
  users: 'users', 'المستخدمين': 'users', 'إدارة المستخدمين': 'users',
  report: 'report', 'التقارير': 'report',
  kids: 'kids', 'الأبناء': 'kids', 'الابناء': 'kids'
};

const STAGE_NAMES = ['الصف الأول أساسي', 'الصف الثاني أساسي', 'الصف الثالث أساسي', 'الصف الرابع أساسي', 'الصف الخامس أساسي', 'الصف السادس أساسي', 'الصف السابع أساسي', 'الصف الثامن أساسي', 'الصف التاسع أساسي', 'الأول الثانوي', 'الثاني الثانوي', 'الثالث الثانوي'];
const QWORD = { a: 'المتغيبون', l: 'المتأخرون', e: 'الغائبون بعذر', p: 'الحاضرون' };

const nrm = s => String(s || '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim().toLowerCase();

async function summarize(env, st) {
  const att = (await env.DB.prepare('SELECT day,status FROM attendance WHERE student_id=? ORDER BY day DESC LIMIT 120').bind(st.id).all()).results;
  const gr = (await env.DB.prepare('SELECT title,score,max,day FROM grades WHERE student_id=? ORDER BY day DESC, ts DESC LIMIT 100').bind(st.id).all()).results;
  const a30 = att.filter(x => x.day >= dayAgo(30));
  const c = s => a30.filter(x => x.status === s).length;
  const pc = gr.filter(g => g.max > 0).map(g => g.score * 100 / g.max);
  let t = st.name + ': ';
  t += a30.length ? 'في آخر 30 يومًا حضر ' + c('p') + ' وغاب ' + c('a') + ' وتأخر ' + c('l') + ' مرات. ' : 'لا يوجد سجل حضور. ';
  t += pc.length ? 'متوسط آخر الدرجات ' + Math.round(mean(pc.slice(0, 5))) + ' بالمئة، وآخر درجة ' + gr[0].title + ' ' + gr[0].score + ' من ' + gr[0].max + '. ' : 'لا توجد درجات بعد. ';
  const al = alertsFor(att, gr);
  if (al.length) t += 'تنبيه: ' + al.map(x => x.t).join('، ') + '.';
  return t.trim();
}

async function progressQuery(env, me, intent, name) {
  let list;
  if (intent === 'student_progress') list = [me];
  else if (intent === 'children_progress') {
    list = (await env.DB.prepare('SELECT u.id,u.name FROM links l JOIN users u ON u.id=l.student_id WHERE l.parent_id=? AND u.active=1').bind(me.id).all()).results;
    if (name) list = list.filter(x => nrm(x.name).includes(nrm(name)));
  } else {
    if (!name) return 'من هو الطالب؟ اذكر اسمه.';
    list = (await env.DB.prepare("SELECT id,name FROM users WHERE role='student' AND active=1 AND name LIKE ? LIMIT 5").bind('%' + name + '%').all()).results;
    if (list.length > 1) return 'وجدت عدة طلاب: ' + list.map(x => x.name).join('، ') + '. اذكر الاسم كاملًا.';
  }
  if (!list.length) return 'لم أجد طالبًا بهذا الاسم.';
  const out = [];
  for (const s of list.slice(0, 3)) out.push(await summarize(env, s));
  return out.join(' ');
}

async function attendanceQuery(env, p) {
  const day = p.day || dayNow(), st = p.status || 'a';
  const when = day === dayNow() ? 'اليوم' : 'بتاريخ ' + day;
  const sName = p.stage == null ? '' : (STAGE_NAMES[p.stage] || 'الصف المحدد');
  const args = p.stage == null ? [day] : [day, p.stage];
  const stg = p.stage == null ? '' : ' AND u.stage=?';
  const tot = await env.DB.prepare('SELECT COUNT(*) AS c FROM attendance a JOIN users u ON u.id=a.student_id WHERE a.day=? AND u.active=1' + stg).bind(...args).first();
  if (!tot || !tot.c) return { reply: 'لم يُسجَّل الحضور ' + when + (sName ? ' في ' + sName : '') + ' بعد.', data: { day, status: st, total: 0, groups: [] } };
  const rows = (await env.DB.prepare('SELECT u.name AS name, u.stage AS stage FROM attendance a JOIN users u ON u.id=a.student_id WHERE a.day=? AND a.status=? AND u.active=1' + stg + ' ORDER BY u.stage, u.name LIMIT 300')
    .bind(...(p.stage == null ? [day, st] : [day, st, p.stage])).all()).results;
  const groups = [];
  rows.forEach(r => {
    let g = groups.find(x => x.stage === r.stage);
    if (!g) { g = { stage: r.stage, label: STAGE_NAMES[r.stage] || 'بدون صف', names: [] }; groups.push(g); }
    g.names.push(r.name);
  });
  const head = QWORD[st] + ' ' + when + (sName ? ' في ' + sName : '');
  if (!rows.length) return { reply: 'لا يوجد ' + (st === 'a' ? 'متغيبون' : st === 'l' ? 'متأخرون' : st === 'e' ? 'غائبون بعذر' : 'حاضرون') + ' ' + when + (sName ? ' في ' + sName : '') + '.', data: { day, status: st, total: tot.c, groups } };
  let reply;
  if (st === 'p') {
    reply = head + ': ' + rows.length + ' طالبًا. ' + groups.map(g => g.label + ' ' + g.names.length).join('، ') + '.';
  } else {
    let left = 25;
    const parts = groups.map(g => { const take = g.names.slice(0, Math.max(left, 0)); left -= take.length; return take.length ? g.label + ': ' + take.join('، ') : ''; }).filter(Boolean);
    reply = head + '، وعددهم ' + rows.length + '. ' + parts.join('. ') + (rows.length > 25 ? '. وآخرون، راجع صفحة الحضور للقائمة الكاملة.' : '.');
  }
  return { reply, data: { day, status: st, total: tot.c, groups } };
}

function cleanParams(intent, p) {
  p = p && typeof p === 'object' ? p : {};
  const stg = x => (x !== null && x !== undefined && x !== '' && Number.isInteger(+x) && +x >= 0 && +x <= 40) ? +x : null;
  const st = ['p', 'a', 'l', 'e'];
  if (intent === 'publish_announcement') {
    return { title: String(p.title || '').trim().slice(0, 100), body: String(p.body || '').trim().slice(0, 1500), stage: stg(p.stage) };
  }
  if (intent === 'attendance') {
    return {
      stage: stg(p.stage),
      status: st.includes(p.status) ? p.status : null,
      names: (Array.isArray(p.names) ? p.names : []).map(x => String(x).trim().slice(0, 60)).filter(Boolean).slice(0, 40),
      rest_status: st.includes(p.rest_status) ? p.rest_status : null,
      day: okDay(p.day) ? String(p.day) : null
    };
  }
  if (intent === 'attendance_query') {
    return { stage: stg(p.stage), day: okDay(p.day) ? String(p.day) : null, status: st.includes(p.status) ? p.status : 'a' };
  }
  if (intent === 'grade_entry') {
    const num = x => (x === null || x === undefined || x === '' || !isFinite(+x)) ? null : +x;
    const mx = num(p.max);
    return {
      name: String(p.student || p.name || '').trim().slice(0, 60),
      title: String(p.title || '').trim().slice(0, 60),
      score: num(p.score),
      max: mx !== null && mx > 0 && mx <= 1000 ? mx : null,
      stage: stg(p.stage)
    };
  }
  if (intent === 'exam_management') {
    const c = String(p.code || '').trim();
    return { op: 'close', code: /^\d{6}$/.test(c) ? c : null };
  }
  if (['student_lookup', 'student_progress', 'children_progress'].includes(intent)) {
    return { name: String(p.name || '').trim().slice(0, 60) };
  }
  return {};
}

/* ---------- تنفيذ الأوامر الصوتية فعليًا ---------- */

const STATUS_WORD = { p: 'حاضر', a: 'غائب', l: 'متأخر', e: 'غائب بعذر' };
const listNames = (arr, n = 8) => arr.slice(0, n).join('، ') + (arr.length > n ? ' وآخرون' : '');

/* مطابقة اسم منطوق مع قائمة طلاب: تطابق تام أولًا، ثم احتواء كل كلمات الاسم */
function matchStudents(rows, name) {
  const q = nrm(name);
  if (!q) return [];
  const exact = rows.filter(r => nrm(r.name) === q);
  if (exact.length) return exact;
  const parts = q.split(/\s+/).filter(Boolean);
  return rows.filter(r => { const n = nrm(r.name); return parts.every(w => n.includes(w)); });
}

async function studentRows(env, stage) {
  return stage === null || stage === undefined
    ? (await env.DB.prepare("SELECT id,name,stage FROM users WHERE role='student' AND active=1 ORDER BY name LIMIT 1000").all()).results
    : (await env.DB.prepare("SELECT id,name,stage FROM users WHERE role='student' AND active=1 AND stage=? ORDER BY name LIMIT 500").bind(stage).all()).results;
}

/* كل خطة ترجع { error } أو { preview, run }. المعاينة لا تكتب شيئًا، و run هو التنفيذ الفعلي */
async function planAttendance(env, p, me) {
  if (p.stage === null) return { error: 'لم أحدد الصف. قل مثلًا: سجّل غياب أحمد وعلي في الصف الثالث.' };
  if (!p.names.length && !p.rest_status) return { error: 'لم أفهم أسماء الطلاب أو الحالة المطلوبة.' };
  if (p.names.length && !p.status) return { error: 'لم أفهم الحالة: حاضر أم غائب أم متأخر أم بعذر؟' };

  const day = p.day || dayNow();
  const rows = await studentRows(env, p.stage);
  const stageName = STAGE_NAMES[p.stage] || 'الصف المحدد';
  if (!rows.length) return { error: 'لا يوجد طلاب مسجلون في ' + stageName + '.' };

  const marks = new Map(), named = {}, notFound = [], ambiguous = [];
  for (const nm of p.names) {
    const m = matchStudents(rows, nm);
    if (!m.length) notFound.push(nm);
    else if (m.length > 1) ambiguous.push('«' + nm + '» يطابق: ' + listNames(m.map(x => x.name), 4));
    else if (!marks.has(m[0].id)) {
      marks.set(m[0].id, p.status);
      (named[p.status] = named[p.status] || []).push(m[0].name);
    }
  }
  if (notFound.length) return { error: 'لم أجد في ' + stageName + ' الطالب: ' + listNames(notFound) + '. لم أسجّل شيئًا.' };
  if (ambiguous.length) return { error: 'يوجد تشابه في الأسماء. ' + ambiguous.join('. ') + '. اذكر الاسم كاملًا. لم أسجّل شيئًا.' };

  let rest = 0;
  if (p.rest_status) {
    for (const r of rows) if (!marks.has(r.id)) { marks.set(r.id, p.rest_status); rest++; }
  }

  const parts = ['a', 'l', 'e', 'p'].filter(s => named[s]).map(s => STATUS_WORD[s] + ': ' + listNames(named[s]));
  if (rest) parts.push('والباقون (' + rest + ') ' + STATUS_WORD[p.rest_status]);
  const dayLabel = day === dayNow() ? 'اليوم' : day;

  return {
    preview: 'سأسجّل في ' + stageName + ' ' + dayLabel + ' — ' + parts.join('، ') + '. هل تؤكد؟',
    run: async () => {
      const sql = 'INSERT INTO attendance (student_id,day,status,note,by_id,ts) VALUES (?,?,?,?,?,?) ON CONFLICT(student_id,day) DO UPDATE SET status=excluded.status,note=excluded.note,by_id=excluded.by_id,ts=excluded.ts';
      const now = Date.now();
      await env.DB.batch([...marks].map(([id, s]) => env.DB.prepare(sql).bind(id, day, s, '', me.id, now)));
      return { reply: 'تم تسجيل الحضور لـ ' + marks.size + ' طالبًا في ' + stageName + '.', data: { saved: marks.size, day, stage: p.stage } };
    }
  };
}

async function planGrade(env, p, me) {
  if (!p.name) return { error: 'من هو الطالب؟ اذكر اسمه.' };
  if (!p.title) return { error: 'ما عنوان التقييم؟ مثل اختبار الشهر.' };
  if (p.score === null || p.max === null) return { error: 'اذكر الدرجة والدرجة العظمى، مثل ثمانية عشر من عشرين.' };
  if (p.score < 0 || p.score > p.max) return { error: 'الدرجة يجب أن تكون بين صفر والدرجة العظمى.' };

  const rows = await studentRows(env, p.stage);
  const m = matchStudents(rows, p.name);
  if (!m.length) return { error: 'لم أجد طالبًا باسم «' + p.name + '».' };
  if (m.length > 1) return { error: 'الاسم «' + p.name + '» يطابق أكثر من طالب: ' + listNames(m.map(x => x.name + ' (' + (STAGE_NAMES[x.stage] || 'بدون صف') + ')'), 4) + '. اذكر الاسم كاملًا أو الصف.' };

  const st = m[0];
  return {
    preview: 'سأسجّل للطالب ' + st.name + ' درجة ' + p.score + ' من ' + p.max + ' في «' + p.title + '». هل تؤكد؟',
    run: async () => {
      const id = 'g' + rid(7);
      await env.DB.prepare('INSERT INTO grades (id,student_id,subject,title,score,max,day,src,by_id,ts) VALUES (?,?,?,?,?,?,?,NULL,?,?)')
        .bind(id, st.id, null, p.title, p.score, p.max, dayNow(), me.id, Date.now()).run();
      return { reply: 'تم تسجيل درجة ' + st.name + ': ' + p.score + ' من ' + p.max + '.', data: { id } };
    }
  };
}

async function planAnnouncement(env, p, me, ctx) {
  if (p.title.length < 2 || !p.body) return { error: 'لم أفهم عنوان الإعلان أو نصه. قل: انشر إعلانًا عنوانه كذا ونصه كذا.' };
  const where = p.stage === null ? 'لكل المدرسة' : 'لطلاب ' + (STAGE_NAMES[p.stage] || 'الصف المحدد');
  return {
    preview: 'سأنشر إعلانًا بعنوان «' + p.title + '» ' + where + ' وأرسل إشعارًا للأجهزة المسجلة. هل تؤكد؟',
    run: async () => {
      const id = 'a' + rid(7);
      await env.DB.prepare('INSERT INTO ann (id,author,stage,title,body,ts) VALUES (?,?,?,?,?,?)').bind(id, me.id, p.stage, p.title, p.body, Date.now()).run();
      const job = sendPushToAudience(env, p.stage, p.title, p.body.slice(0, 200), { type: 'announcement', id })
        .catch(e => console.error('announcement push failed [' + (e && e.code || 'ERR') + ']: ' + (e && e.message)));
      if (ctx && ctx.waitUntil) ctx.waitUntil(job); else await job;
      return { reply: 'تم نشر الإعلان ' + where + '.', data: { id } };
    }
  };
}

async function planExamClose(env, p, me) {
  if (!p.code) return { error: 'اذكر رمز الامتحان المكوّن من ستة أرقام.' };
  const raw = await env.LIMITS.get('exam:' + p.code);
  if (!raw) return { error: 'لا يوجد امتحان بالرمز ' + p.code + '.' };
  const ex = JSON.parse(raw);
  if (me.role !== 'admin' && ex.owner !== me.id) return { error: 'هذا الامتحان ليس لك.' };
  if (await env.LIMITS.get('closed:' + p.code)) return { error: 'هذا الامتحان مغلق مسبقًا.' };
  return {
    preview: 'سأغلق الامتحان «' + String(ex.pub && ex.pub.title || '').slice(0, 60) + '» (الرمز ' + p.code + ') فلا يدخله طالب جديد. هل تؤكد؟',
    run: async () => {
      await env.LIMITS.put('closed:' + p.code, '1', { expirationTtl: 60 * 86400 });
      return { reply: 'تم إغلاق الامتحان ' + p.code + '.', data: { closed: true } };
    }
  };
}

const PLANNERS = {
  attendance: planAttendance,
  grade_entry: planGrade,
  publish_announcement: planAnnouncement,
  exam_management: planExamClose
};

/* ملخص المدرسة للمدير */
async function reportSummary(env) {
  const q = async (sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results;
  const out = [];
  try {
    const u = await q('SELECT role, COUNT(*) AS c FROM users WHERE active=1 GROUP BY role');
    const n = r => (u.find(x => x.role === r) || { c: 0 }).c;
    out.push('في المدرسة ' + n('student') + ' طالبًا و' + n('teacher') + ' معلمًا و' + n('parent') + ' ولي أمر.');
  } catch (e) { console.error(e); }
  try {
    const a = await q('SELECT status, COUNT(*) AS c FROM attendance WHERE day=? GROUP BY status', dayNow());
    if (!a.length) out.push('لم يُسجَّل الحضور اليوم بعد.');
    else out.push('حضور اليوم: ' + ['p', 'a', 'l', 'e'].map(s => ((a.find(x => x.status === s) || { c: 0 }).c) + ' ' + STATUS_WORD[s]).join('، ') + '.');
  } catch (e) { console.error(e); }
  try { out.push('عدد الطلاب الذين يحتاجون متابعة: ' + (await alertList(env.DB)).length + '.'); } catch (e) { console.error(e); }
  try { out.push('عدد الدروس في المكتبة: ' + (await env.DB.prepare('SELECT COUNT(*) AS c FROM lib').first()).c + '.'); } catch (e) { console.error(e); }
  return out.join(' ') || 'تعذّر جلب الملخص الآن.';
}

/* آخر الإعلانات بنفس قواعد ظهورها في /ann */
async function announcementsSummary(env, me) {
  const base = 'SELECT a.title,a.body FROM ann a';
  let rows;
  if (me.role === 'student') {
    rows = (await env.DB.prepare(base + ' WHERE a.stage IS NULL OR a.stage=? ORDER BY a.ts DESC LIMIT 3').bind(me.stage === undefined ? null : me.stage).all()).results;
  } else if (me.role === 'parent') {
    const st = (await env.DB.prepare('SELECT DISTINCT u.stage AS stage FROM links l JOIN users u ON u.id=l.student_id WHERE l.parent_id=? AND u.stage IS NOT NULL').bind(me.id).all()).results.map(x => x.stage);
    rows = (await env.DB.prepare(base + ' WHERE a.stage IS NULL' + (st.length ? ' OR a.stage IN (' + st.map(() => '?').join(',') + ')' : '') + ' ORDER BY a.ts DESC LIMIT 3').bind(...st).all()).results;
  } else {
    rows = (await env.DB.prepare(base + ' ORDER BY a.ts DESC LIMIT 3').all()).results;
  }
  if (!rows.length) return 'لا توجد إعلانات حاليًا.';
  return 'آخر الإعلانات. ' + rows.map((r, i) => (i + 1) + ': ' + r.title + '. ' + String(r.body).slice(0, 120)).join(' ');
}

/* التنفيذ بعد تأكيد المستخدم: يعيد التحقق من الدور والمدخلات من الخادم ولا يثق بالواجهة */
async function assistantExecute(req, env, me) {
  const b = await body(req);
  const intent = String(b.intent || '');

  if (!SENSITIVE.includes(intent)) return J({ error: 'إجراء غير مدعوم' }, 400);
  if (!(PERMISSIONS[me.role] || []).includes(intent) || !staff(me)) return J({ error: 'ليس لديك صلاحية لهذا الإجراء' }, 403);
  if (b.confirm !== true) return J({ error: 'يلزم تأكيد الإجراء قبل تنفيذه', needsConfirmation: true }, 400);

  const planner = PLANNERS[intent];
  if (!planner) {
    return J({ ok: true, executed: false, intent, reply: 'هذا الأمر غير مدعوم صوتيًا بعد. استخدم الصفحة المخصصة له في التطبيق.' });
  }

  try {
    const plan = await planner(env, cleanParams(intent, b.params), me, CTXS.get(req));
    if (plan.error) return J({ ok: false, executed: false, intent, reply: plan.error });
    const r = await plan.run();
    return J({ ok: true, executed: true, intent, reply: r.reply, data: r.data || null });
  } catch (e) {
    console.error('assistant execute failed [' + intent + ']:', e && e.message);
    return J({ ok: false, executed: false, intent, reply: 'تعذّر تنفيذ الأمر الآن. لم يتم حفظ شيء.' }, 500);
  }
}

async function assistantCommand(req, env, me) {
  if (!env.GEMINI_API_KEY) return J({ error: 'مفتاح Gemini غير مضبوط على الخادم' }, 500);

  const b = await body(req);
  const command = String(b.command || b.q || '').trim().slice(0, 1000);
  if (command.length < 2) return J({ error: 'لم يصلني أمر واضح. حاول مرة أخرى.' }, 400);

  const vk = 'v:' + me.id + ':' + dayNow();
  const vUsed = parseInt((await env.LIMITS.get(vk)) || '0', 10);
  if (vUsed >= 80) return J({ error: 'استهلكت أوامرك الصوتية اليومية. جرّب غدًا.' }, 429);

  const allowed = PERMISSIONS[me.role] || [];

  const prompt = `
أنت مساعد صوتي ذكي داخل تطبيق ABC School.

معلومات المستخدم:
الاسم: ${String(me.name || '').slice(0, 60)}
الدور: ${me.role}

الأوامر المسموحة لهذا الدور:
${allowed.join(', ')}

الأمر الذي قاله المستخدم:
${command}

افهم العربية الفصحى واللهجات العربية المختلفة.

أعد JSON فقط دون Markdown:
{
  "reply": "رد عربي مختصر وواضح",
  "action": "اسم الإجراء",
  "target": "مفتاح الصفحة",
  "params": {}
}

عند طلب فتح صفحة، استخدم action = "navigation" واختر target من هذه المفاتيح فقط:
home, lib, games, exam, lessons, att, grd, track, alerts, ann, users, report, kids

دليل الصفحات:
home = الرئيسية
lib = المكتبة
games = الألعاب
exam = الامتحانات
lessons = الدروس
att = سجل الحضور والغياب
grd = الدرجات
track = متابعة الطلاب
alerts = التنبيهات
ann = الإعلانات
users = إدارة المستخدمين
report = التقارير
kids = الأبناء

القواعد:
1. اختر action واحدًا فقط من قائمة الأوامر المسموحة.
2. إذا كان المطلوب فتح صفحة، استخدم navigation ومفتاح الصفحة المناسب أعلاه.
3. إذا لم يكن الأمر واضحًا، استخدم action = none.
4. لا تخترع أسماء طلاب أو درجات أو بيانات.
5. لا تدّع أنك نفذت إجراءً.
6. لا تسمح للمستخدم بتجاوز صلاحيات دوره.
7. إذا طلب المستخدم حذفًا أو نشرًا أو تعديلًا، حدد الإجراء فقط ولا تنفذه.
8. اجعل الرد باللغة العربية.
9. عند الأوامر التنفيذية املأ params فقط بما قاله المستخدم صراحة، وبدون تخمين:
- publish_announcement: {"title":"عنوان قصير","body":"نص الإعلان","stage":رقم الصف أو null لكل الصفوف}
- attendance: {"stage":رقم الصف,"status":"p حاضر أو a غائب أو l متأخر أو e بعذر","names":["أسماء الطلاب"],"rest_status":"p أو a أو null","day":"YYYY-MM-DD أو null"}
- exam_management: {"op":"close","code":"رمز الامتحان من 6 أرقام"}
- attendance_query: {"stage":رقم الصف أو null لكل الصفوف,"day":"YYYY-MM-DD أو null لليوم","status":"a متغيب أو l متأخر أو e بعذر أو p حاضر"}
- grade_entry: {"student":"اسم الطالب","title":"عنوان التقييم مثل اختبار الشهر","score":الدرجة,"max":الدرجة العظمى,"stage":رقم الصف أو null}
- student_lookup: {"name":"اسم الطالب"} (للمعلم والمدير: السؤال عن درجات أو حضور طالب معين)
- student_progress: {} (الطالب يسأل عن درجاته أو حضوره هو)
- children_progress: {"name":"اسم الابن أو فارغ"} (ولي الأمر يسأل عن أبنائه)
- reports: {} (ملخص أحوال المدرسة، للمدير فقط)
- announcements: {} (قراءة آخر الإعلانات، لولي الأمر)
للسؤال عن المتغيبين أو المتأخرين (مثل: من المتغيب اليوم؟) استخدم attendance_query، وهو استعلام فقط ولا يسجّل شيئًا. أما تسجيل الغياب فيستخدم attendance.
أرقام الصفوف: الأول=0 والثاني=1 والثالث=2 والرابع=3 والخامس=4 والسادس=5 والسابع=6 والثامن=7 والتاسع=8 والأول الثانوي=9 والثاني الثانوي=10 والثالث الثانوي=11.
إذا نقصت معلومة أساسية فاستخدم action = none واطلب المعلومة الناقصة في reply.
`;

  const r = await gemini(env, {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 1024 }
  }, 25000);

  if (!r.text) return J({ error: 'تعذر فهم الأمر حاليًا', detail: String(r.err).slice(0, 200) }, 502);
  await env.LIMITS.put(vk, String(vUsed + 1), { expirationTtl: 172800 });

  let result;
  try {
    const clean = r.text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/i, '').trim();
    result = JSON.parse(clean);
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('bad');
  } catch (e) {
    return J({ error: 'وصل رد غير مفهوم من خدمة الذكاء الاصطناعي. حاول مرة أخرى.' }, 502);
  }

  let intent = String(result.action || 'none');
  if (!ALL_ACTIONS.includes(intent) || !allowed.includes(intent)) intent = 'none';

  const rawTarget = String(result.target || '').trim();
  const target = Object.hasOwn(TARGETS, rawTarget) ? TARGETS[rawTarget]
    : (Object.hasOwn(TARGETS, rawTarget.toLowerCase()) ? TARGETS[rawTarget.toLowerCase()] : '');

  if (intent === 'navigation' && target && !(PAGES[me.role] || []).includes(target)) {
    return J({ ok: true, reply: 'هذه الصفحة غير متاحة لحسابك.', action: 'answer', intent: 'none', target: '', requiresConfirmation: false, executed: false });
  }

  if (intent === 'attendance_query') {
    try {
      const q = await attendanceQuery(env, cleanParams(intent, result.params));
      return J({ ok: true, reply: q.reply, action: 'answer', intent, target: '', data: q.data, requiresConfirmation: false, executed: true });
    } catch (e) {
      console.error(e);
      return J({ ok: true, reply: 'تعذّر جلب بيانات الحضور الآن.', action: 'answer', intent: 'none', target: '', requiresConfirmation: false, executed: false });
    }
  }

  if (['student_lookup', 'student_progress', 'children_progress'].includes(intent)) {
    try {
      const pr = cleanParams(intent, result.params);
      const txt = await progressQuery(env, me, intent, pr.name);
      return J({ ok: true, reply: txt, action: 'answer', intent, target: '', requiresConfirmation: false, executed: true });
    } catch (e) {
      console.error(e);
      return J({ ok: true, reply: 'تعذّر جلب البيانات الآن.', action: 'answer', intent: 'none', target: '', requiresConfirmation: false, executed: false });
    }
  }

  if (intent === 'reports' || intent === 'announcements') {
    try {
      const txt = intent === 'reports' ? await reportSummary(env) : await announcementsSummary(env, me);
      return J({ ok: true, reply: txt, action: 'answer', intent, target: '', requiresConfirmation: false, executed: true });
    } catch (e) {
      console.error(e);
      return J({ ok: true, reply: 'تعذّر جلب البيانات الآن.', action: 'answer', intent: 'none', target: '', requiresConfirmation: false, executed: false });
    }
  }

  // أوامر التنفيذ: نجهّز معاينة دقيقة من قاعدة البيانات دون كتابة أي شيء، والتنفيذ يتم في /assistant/execute بعد التأكيد
  if (PLANNERS[intent]) {
    try {
      const params = cleanParams(intent, result.params);
      const plan = await PLANNERS[intent](env, params, me, null);
      if (plan.error) {
        return J({ ok: true, reply: plan.error, action: 'answer', intent: 'none', target: '', requiresConfirmation: false, executed: false });
      }
      return J({ ok: true, reply: plan.preview, action: 'answer', intent, target: '', params, requiresConfirmation: true, executed: false, execute: '/assistant/execute' });
    } catch (e) {
      console.error(e);
      return J({ ok: true, reply: 'تعذّر تجهيز الأمر الآن. لم يتم حفظ شيء.', action: 'answer', intent: 'none', target: '', requiresConfirmation: false, executed: false });
    }
  }

  const needsConfirmation = SENSITIVE.includes(intent);
  let reply = String(result.reply || 'كيف يمكنني مساعدتك؟').replace(/[*_#`<>]/g, '').slice(0, 500);

  if (intent === 'none') {
    if (!String(result.reply || '').trim()) reply = 'لم أفهم المطلوب بدقة. وضّح لي الأمر من فضلك.';
  } else if (intent === 'navigation' && !target) {
    intent = 'none';
    reply = 'عرفت أنك تريد فتح صفحة، لكن لم أحدد الصفحة المطلوبة. اذكر اسمها من فضلك.';
  } else if (needsConfirmation) {
    reply += ' لن أنفذ هذا الإجراء قبل عرض التفاصيل والحصول على تأكيدك.';
  }

  return J({
    ok: true,
    reply,
    action: intent === 'navigation' ? 'navigate' : 'answer',
    intent,
    target: intent === 'navigation' ? target : '',
    params: cleanParams(intent, result.params),
    requiresConfirmation: needsConfirmation,
    executed: false
  });
}
