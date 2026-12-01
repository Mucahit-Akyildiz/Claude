// Google Play abonelikleri (Android uygulaması içinden aylık otomatik ödeme).
// Vercel ücretsiz planı 12 fonksiyonla sınırlı olduğu için ayrı fonksiyon değil:
// api/payment-callback.js ?play=1 ve ?rtdn=1 istekleri buraya yönlendirir.
//
//  POST ?play=1   { token, purchaseToken }  → uygulama satın alımdan hemen sonra çağırır.
//  POST ?rtdn=1&k=<PLAY_RTDN_SECRET>        → Google Cloud Pub/Sub push (yenileme, iptal, ödeme hatası).
//
// Her iki durumda da abonelik Google Play Developer API'den doğrulanır (istemciye güvenilmez),
// işletme = satın alırken verilen obfuscatedExternalAccountId (işletme kimliği).
// Ortam değişkenleri: GOOGLE_PLAY_SA (hizmet hesabı JSON'u), PLAY_PACKAGE_NAME (varsayılan com.peyktan.app),
// PLAY_RTDN_SECRET (Pub/Sub push adresindeki gizli parametre), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');

const PKG = process.env.PLAY_PACKAGE_NAME || 'com.peyktan.app';
let TOKEN_CACHE = null;

function b64url(buf) { return Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
async function googleAccessToken() {
  if (TOKEN_CACHE && TOKEN_CACHE.exp > Date.now() + 60000) return TOKEN_CACHE.token;
  const sa = JSON.parse(process.env.GOOGLE_PLAY_SA || '{}');
  if (!sa.client_email || !sa.private_key) throw new Error('GOOGLE_PLAY_SA tanımlı değil');
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = b64url(crypto.createSign('RSA-SHA256').update(head + '.' + claim).sign(sa.private_key));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + claim + '.' + sig });
  const j = await r.json();
  if (!r.ok || !j.access_token) throw new Error('Google yetkilendirme hatası: ' + (j.error_description || j.error || r.status));
  TOKEN_CACHE = { token: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  return TOKEN_CACHE.token;
}
async function gapi(path, method) {
  const at = await googleAccessToken();
  const r = await fetch('https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' + encodeURIComponent(PKG) + path, { method: method || 'GET', headers: { authorization: 'Bearer ' + at, 'content-type': 'application/json' }, body: method === 'POST' ? '{}' : undefined });
  const t = await r.text(); let j = {}; try { j = t ? JSON.parse(t) : {}; } catch (e) { j = {}; }
  if (!r.ok) throw new Error('Google Play API ' + r.status + ': ' + ((j.error && j.error.message) || t).slice(0, 200));
  return j;
}
// Aboneliği Google'dan okur, onaylanmamışsa onaylar (3 gün içinde onaylanmayan satın alım iade edilir), veritabanına işler.
const plog = (sb, kind, token, ok, detail) => sb.rpc('_play_log', { p_kind: kind, p_token: token || '', p_ok: ok, p_detail: String(detail || '') }).then(() => {}, () => {});
async function syncPurchase(sb, purchaseToken) {
  const sub = await gapi('/purchases/subscriptionsv2/tokens/' + encodeURIComponent(purchaseToken));
  const items = sub.lineItems || [];
  const productId = (items[0] || {}).productId || '';
  const exp = items.map((i) => Date.parse(i.expiryTime)).filter((x) => x > 0).sort((a, b) => b - a)[0];
  const rid = ((sub.externalAccountIdentifiers || {}).obfuscatedExternalAccountId) || '';
  if (!/^[0-9a-f-]{36}$/i.test(rid)) throw new Error('Satın alımda işletme kimliği yok');
  if (sub.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING' && productId) {
    try { await gapi('/purchases/subscriptions/' + encodeURIComponent(productId) + '/tokens/' + encodeURIComponent(purchaseToken) + ':acknowledge', 'POST'); await plog(sb, 'ack', purchaseToken, true, productId); } catch (e) { await plog(sb, 'ack', purchaseToken, false, e.message); }
  }
  const auto = !!(items[0] && items[0].autoRenewingPlan && items[0].autoRenewingPlan.autoRenewEnabled);
  const { data, error } = await sb.rpc('_play_apply', { p_restaurant: rid, p_token: purchaseToken, p_product: productId, p_state: sub.subscriptionState || '', p_expires: exp ? new Date(exp).toISOString() : null, p_auto: auto, p_raw: sub });
  if (error) throw new Error(error.message);
  return Object.assign({ restaurant_id: rid, state: sub.subscriptionState }, data || {});
}

module.exports = async function playHandler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST gerekli' }); return; }
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  try {
    if (req.query.rtdn) {
      // Google Pub/Sub push: gizli parametre doğrulanır; mesajdaki token Google'dan yeniden okunur.
      if (!process.env.PLAY_RTDN_SECRET || req.query.k !== process.env.PLAY_RTDN_SECRET) { await plog(sb, 'rtdn_auth', '', false, 'gizli kelime uyuşmadı: gelen ' + String(req.query.k || '').length + ' karakter, beklenen ' + String(process.env.PLAY_RTDN_SECRET || '').length + ' karakter'); res.status(403).json({ error: 'Yetkisiz' }); return; }
      let msg = {}; try { msg = JSON.parse(Buffer.from(((body.message || {}).data) || '', 'base64').toString('utf8') || '{}'); } catch (e) { msg = {}; }
      const n = msg.subscriptionNotification;
      await plog(sb, 'rtdn', n && n.purchaseToken, true, JSON.stringify(n || msg.testNotification || {}).slice(0, 300));
      if (n && n.purchaseToken && (!msg.packageName || msg.packageName === PKG)) await syncPurchase(sb, n.purchaseToken);
      res.status(200).json({ ok: true }); return;
    }
    // Uygulamadan: satın alım tamamlandı. Oturum ve işletme eşleşmesi kontrol edilir.
    // Oturum ya da (süresi dolmuş işletmede oturum açılamadığı için) yönetici giriş bilgileri.
    const { token, purchaseToken, code, username, password } = body;
    if (!purchaseToken || (!token && !(code && username && password))) { res.status(400).json({ error: 'Eksik bilgi' }); return; }
    let ses = null;
    if (token) { const r = await sb.rpc('_session_check', { p_token: String(token) }); if (!r.error) ses = r.data; }
    else { const r = await sb.rpc('verify_restaurant_credentials', { p_code: String(code), p_username: String(username), p_password: String(password) }); if (!r.error && r.data && r.data[0]) ses = r.data[0]; }
    if (!ses || !ses.restaurant_id) { res.status(403).json({ error: 'Oturum geçersiz, yeniden giriş yapın.' }); return; }
    const out = await syncPurchase(sb, String(purchaseToken));
    if (String(out.restaurant_id) !== String(ses.restaurant_id)) { res.status(403).json({ error: 'Bu satın alım başka bir işletmeye ait.' }); return; }
    res.status(200).json({ ok: true, active: !!out.active, expires_at: out.expires_at, package_id: out.package_id });
  } catch (e) {
    await plog(sb, req.query.rtdn ? 'rtdn_err' : 'play_err', '', false, e && e.message);
    // Pub/Sub 2xx dışındaki yanıtlarda tekrar dener; geçici Google hatalarında bu istenen davranış.
    res.status(req.query.rtdn ? 500 : 502).json({ error: String(e && e.message || e).slice(0, 300) });
  }
};
