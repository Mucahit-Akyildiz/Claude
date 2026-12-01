// App Store abonelikleri (iPhone uygulaması içinden aylık otomatik ödeme).
// Vercel ücretsiz planı 12 fonksiyonla sınırlı: api/payment-callback.js ?apple=1 ve ?asn=1 istekleri buraya gelir.
//
//  POST ?apple=1  { token | code+username+password, transactionId }  → uygulama satın alımdan hemen sonra çağırır.
//  POST ?asn=1&k=<APPLE_ASN_SECRET>  { signedPayload }               → App Store Server Notifications V2 (yenileme, iptal, iade).
//
// Abonelik her zaman App Store Server API'den okunur (istemciye ve bildirim içeriğine güvenilmez);
// işletme = satın alırken verilen appAccountToken (işletme kimliği, UUID).
// Ortam değişkenleri: APPLE_IAP_KEY_ID, APPLE_IAP_ISSUER_ID, APPLE_IAP_PRIVATE_KEY (.p8 dosyasının içeriği),
// APPLE_BUNDLE_ID (varsayılan com.peyktan.app), APPLE_ASN_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');

const BUNDLE = process.env.APPLE_BUNDLE_ID || 'com.peyktan.app';
const HOSTS = ['https://api.storekit.itunes.apple.com', 'https://api.storekit-sandbox.itunes.apple.com'];

function b64url(buf) { return Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
function jwsPayload(jws) { try { return JSON.parse(Buffer.from(String(jws).split('.')[1] || '', 'base64').toString('utf8')); } catch (e) { return {}; } }
function apiToken() {
  const kid = process.env.APPLE_IAP_KEY_ID, iss = process.env.APPLE_IAP_ISSUER_ID;
  const key = String(process.env.APPLE_IAP_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  if (!kid || !iss || !key) throw new Error('App Store anahtarları tanımlı değil');
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'ES256', kid, typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iss, iat: now, exp: now + 1200, aud: 'appstoreconnect-v1', bid: BUNDLE }));
  const sig = b64url(crypto.sign('sha256', Buffer.from(head + '.' + body), { key, dsaEncoding: 'ieee-p1363' }));
  return head + '.' + body + '.' + sig;
}
// Önce canlı, bulunamazsa test (sandbox / TestFlight) ortamı denenir.
async function api(path) {
  const t = apiToken(); let last = '';
  for (const h of HOSTS) {
    const r = await fetch(h + path, { headers: { authorization: 'Bearer ' + t } });
    if (r.ok) return r.json();
    last = 'App Store API ' + r.status + ': ' + (await r.text()).slice(0, 200);
    if (r.status !== 404) break;
  }
  throw new Error(last);
}
// Apple durum kodu → ortak durum adları (Google ile aynı, _play_apply bunları anlar).
const STATE = { 1: 'SUBSCRIPTION_STATE_ACTIVE', 2: 'SUBSCRIPTION_STATE_EXPIRED', 3: 'SUBSCRIPTION_STATE_ON_HOLD', 4: 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 5: 'SUBSCRIPTION_STATE_EXPIRED' };
const plog = (sb, kind, token, ok, detail) => sb.rpc('_play_log', { p_kind: kind, p_token: token || '', p_ok: ok, p_detail: String(detail || '') }).then(() => {}, () => {});

async function syncTransaction(sb, transactionId) {
  const j = await api('/inApps/v1/subscriptions/' + encodeURIComponent(transactionId));
  const all = [];
  (j.data || []).forEach((g) => (g.lastTransactions || []).forEach((t) => all.push({ status: t.status, tx: jwsPayload(t.signedTransactionInfo), rn: jwsPayload(t.signedRenewalInfo) })));
  if (!all.length) throw new Error('Abonelik bulunamadı');
  let out = null;
  for (const a of all) {
    const rid = String(a.tx.appAccountToken || '').toLowerCase();
    if (!/^[0-9a-f-]{36}$/.test(rid)) continue;
    const exp = Number(a.tx.expiresDate) || 0;
    const { data, error } = await sb.rpc('_play_apply', { p_restaurant: rid, p_token: 'apple:' + a.tx.originalTransactionId, p_product: a.tx.productId || '', p_state: STATE[a.status] || 'SUBSCRIPTION_STATE_EXPIRED', p_expires: exp ? new Date(exp).toISOString() : null, p_auto: Number(a.rn.autoRenewStatus) === 1, p_raw: { status: a.status, transaction: a.tx, renewal: a.rn } });
    if (error) throw new Error(error.message);
    out = Object.assign({ restaurant_id: rid, state: STATE[a.status] }, data || {});
  }
  if (!out) throw new Error('Satın alımda işletme kimliği yok');
  return out;
}

module.exports = async function appleHandler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST gerekli' }); return; }
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  try {
    if (req.query.asn) {
      if (!process.env.APPLE_ASN_SECRET || req.query.k !== process.env.APPLE_ASN_SECRET) { await plog(sb, 'asn_auth', '', false, 'gizli kelime uyuşmadı: gelen ' + String(req.query.k || '').length + ' karakter, beklenen ' + String(process.env.APPLE_ASN_SECRET || '').length + ' karakter'); res.status(403).json({ error: 'Yetkisiz' }); return; }
      const p = jwsPayload(body.signedPayload), d = p.data || {};
      const tx = jwsPayload(d.signedTransactionInfo);
      await plog(sb, 'asn', tx.originalTransactionId, true, (p.notificationType || '') + ' ' + (p.subtype || ''));
      if (tx.transactionId && (!d.bundleId || d.bundleId === BUNDLE)) await syncTransaction(sb, tx.transactionId);
      res.status(200).json({ ok: true }); return;
    }
    const { token, transactionId, code, username, password } = body;
    if (!transactionId || (!token && !(code && username && password))) { res.status(400).json({ error: 'Eksik bilgi' }); return; }
    let ses = null;
    if (token) { const r = await sb.rpc('_session_check', { p_token: String(token) }); if (!r.error) ses = r.data; }
    else { const r = await sb.rpc('verify_restaurant_credentials', { p_code: String(code), p_username: String(username), p_password: String(password) }); if (!r.error && r.data && r.data[0]) ses = r.data[0]; }
    if (!ses || !ses.restaurant_id) { res.status(403).json({ error: 'Oturum geçersiz, yeniden giriş yapın.' }); return; }
    const out = await syncTransaction(sb, String(transactionId));
    await plog(sb, 'apple', String(transactionId), true, out.state);
    if (String(out.restaurant_id) !== String(ses.restaurant_id)) { res.status(403).json({ error: 'Bu satın alım başka bir işletmeye ait.' }); return; }
    res.status(200).json({ ok: true, active: !!out.active, expires_at: out.expires_at, package_id: out.package_id });
  } catch (e) {
    await plog(sb, req.query.asn ? 'asn_err' : 'apple_err', '', false, e && e.message);
    // App Store bildirimleri 2xx dışında yeniden denenir; geçici hatalarda istenen davranış.
    res.status(req.query.asn ? 500 : 502).json({ error: String(e && e.message || e).slice(0, 300) });
  }
};
