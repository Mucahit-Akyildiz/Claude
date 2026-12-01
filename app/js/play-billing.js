/* Uygulama mağazası aboneliği: Android'de Google Play, iPhone'da App Store (aynı eklenti, aynı ekran).
   Kart Google'da kayıtlı kalır, Google her ay otomatik çeker. Satın alımdan sonra ve her yenileme/iptalde
   sunucu Google'dan doğrulayıp işletmenin bitiş tarihini günceller (api/payment-callback?play=1, ?rtdn=1).
   Satın alıma işletme kimliği (Android: obfuscated account id, iOS: appAccountToken) eklenir; sunucu aboneliği buna göre işletmeye bağlar.
   App Store tarafı: api/payment-callback?apple=1 (satın alım sonrası) ve ?asn=1 (Apple sunucu bildirimleri). */
let PLAY = null, PLAY_CRED = null;
function storeKind(){ const C = window.Capacitor, pf = C && C.getPlatform && C.getPlatform(); return C && C.Plugins && C.Plugins.NativePurchases && (pf === 'android' ? 'google' : pf === 'ios' ? 'apple' : null); }
function playPlugin(){ return storeKind() ? window.Capacitor.Plugins.NativePurchases : null; }
function playAvailable(){ return !!playPlugin(); }
// iPhone uygulaması App Store'da yayına girince true yapılır (web metinleri iPhone'u da anar).
const APPLE_STORE_LIVE = false;
function storeWhereText(){ return APPLE_STORE_LIVE ? 'Android (Google Play) ya da iPhone (App Store)' : 'Android (Google Play)'; }
function storeName(k){ return (k || storeKind()) === 'apple' ? 'App Store' : 'Google Play'; }
// Bu cihazın mağazasında satılan paketler (sku = o mağazadaki ürün kimliği).
function storeProducts(){ const k = storeKind(); return ((PLAY && PLAY.products) || []).map(p => Object.assign({}, p, { sku: k === 'apple' ? p.apple_product_id : p.product_id })).filter(p => p.sku); }
function storeVerify(body){ return fetch('/api/payment-callback?' + (storeKind() === 'apple' ? 'apple=1' : 'play=1'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
function storeTokenBody(t){ return storeKind() === 'apple' ? { transactionId: t.transactionId } : { purchaseToken: t.purchaseToken || t.transactionId }; }
// Telefondaki mağaza aboneliklerini sunucuya yeniden bildirir (ilk doğrulama yarıda kaldıysa kurtarır).
let PLAY_SYNCED = false;
async function playSyncOwned(){
  const NP = playPlugin(), ses = getSession(); if(!NP || !ses || PLAY_SYNCED) return false; PLAY_SYNCED = true;
  let list = [];
  try{ const r = await NP.getPurchases({ productType: 'subs' }); list = (r && r.purchases) || []; }catch(e){ return false; }
  let ok = false;
  for(const t of list){ if(!(t.purchaseToken || t.transactionId)) continue;
    try{ const r = await storeVerify(Object.assign({ token: ses.session_token }, storeTokenBody(t))); if(r.ok) ok = true; }catch(e){} }
  return ok;
}
async function playLoad(){
  try{ const { data } = await sb.rpc('get_play_products', { p_token: getSession().session_token }); PLAY = data || {}; }catch(e){ PLAY = {}; }
  return PLAY;
}
// Abonelik kartındaki ödeme alanı (Android'de kart butonu yerine).
function playBillingHtml(lic){
  if(!PLAY){ playLoad().then(async () => { const live0 = PLAY.current && /ACTIVE|GRACE/.test(PLAY.current.state || '');
      if(!live0 && await playSyncOwned()){ await playLoad(); try{ await refreshConfigKeepDraft(getSession()); }catch(e){} if(typeof renderSettingsContent === 'function'){ renderSettingsContent(getSession()); return; } } const w = document.getElementById('playBillBox'); if(w) w.outerHTML = playBillingHtml(lic); }); return '<div id="playBillBox" class="play-bill"><span class="sub-soon">' + storeName() + ' yükleniyor…</span></div>'; }
  const SN = storeName(), cur = PLAY.current, prods = storeProducts(), mine = prods.find(p => p.package_id === (lic && lic.package_id)) || prods[0];
  const live = cur && /ACTIVE|GRACE/.test(cur.state || '') && cur.auto_renewing;
  if(live && (cur.store || 'google') !== storeKind()){
    const other = storeName(cur.store || 'google');
    return `<div id="playBillBox" class="play-bill"><span class="sub-soon">✅ ${other} ile otomatik yenileniyor</span><small class="muted">Paket değişikliği ve iptal: aboneliği başlattığınız ${cur.store === 'apple' ? 'iPhone' : 'Android'} cihazından (${other}).</small></div>`;
  }
  if(live){
    const others = prods.filter(p => p.sku !== cur.product_id);
    return `<div id="playBillBox" class="play-bill"><span class="sub-soon">✅ ${SN} ile otomatik yenileniyor</span>
      ${others.length ? `<button type="button" class="ghost-btn" ${act('playPickChange')}>📦 Paketi değiştir</button>` : ''}
      <button type="button" class="ghost-btn" ${act('playManage')}>Aboneliği yönet / iptal</button></div>`;
  }
  if(!mine) return '<div id="playBillBox" class="play-bill"><span class="sub-soon">🔜 ' + SN + ' ile ödeme yakında</span></div>';
  return `<div id="playBillBox" class="play-bill"><button type="button" id="playBuyBtn" ${act('playBuy', mine.package_id)}>▶ ${SN} ile abone ol</button><small class="muted">${escapeHtml(mine.name)} · her ay kartınızdan otomatik ödenir · istediğiniz zaman iptal</small>${prods.length > 1 ? `<button type="button" class="ghost-btn" ${act('playPickChange')}>📦 Başka paket seç</button>` : ''}</div>`;
}
// Paket yükseltme / düşürme: Google Play eski aboneliği yenisiyle değiştirir.
// Yükseltme hemen geçer (kalan günlerin farkı alınır); düşürme mevcut dönem bitince başlar.
function playPickChange(){
  const cur = PLAY && PLAY.current, prods = storeProducts(), SN = storeName();
  const live = cur && /ACTIVE|GRACE/.test(cur.state || '') && cur.auto_renewing;
  const lic = (APP.config && APP.config.license) || {};
  const curP = prods.find(p => live ? p.sku === cur.product_id : p.package_id === (PLAY.package_id || lic.package_id)) || {};
  const bg = document.createElement('div'); bg.className = 'dg-bg'; bg.style.zIndex = 3000;
  bg.innerHTML = `<div class="dg-card uc-card" style="max-width:520px;text-align:left;"><div class="uc-msg"><p><b>📦 ${live ? 'Paketi değiştir' : 'Paket seçin'}</b></p>
    <p class="muted u-fs12">${live ? 'Üst pakete geçiş hemen başlar; bu dönemin kalan günlerinin farkını ' + SN + ' hesaplayıp alır. Alt pakete geçiş, mevcut dönem bitince başlar.' : 'Seçtiğiniz paketle ' + SN + ' aboneliği başlar; ücret her ay kartınızdan otomatik ödenir.'}</p></div>
    ${prods.map(p => { const now = live && p.sku === curP.sku, sel = !live && p.sku === curP.sku, up = Number(p.price) > Number(curP.price || 0);
      return `<button type="button" class="${now || (!live && !sel) ? 'ghost-btn' : ''}" style="width:100%;margin-top:8px;" ${now ? 'disabled' : act(live ? 'playChange' : 'playBuy', p.package_id)}>${now ? '✓ ' : !live ? '▶ ' : (up ? '⬆️ ' : '⬇️ ')}${escapeHtml(p.name)} · ${money(Number(p.price) || 0)}/ay${now ? ' (mevcut)' : sel ? ' (şu anki paketiniz)' : ''}</button>`; }).join('')}
    <button type="button" class="ghost-btn" style="width:100%;margin-top:12px;" data-close="1">Vazgeç</button></div>`;
  bg.addEventListener('click', e => { if(e.target === bg || e.target.closest('[data-close]') || e.target.closest('button[data-click]')) bg.remove(); });
  document.body.appendChild(bg);
}
async function playChange(pkgId){
  const cur = PLAY && PLAY.current, prods = storeProducts();
  const p = prods.find(x => x.package_id === pkgId), curP = prods.find(x => x.sku === (cur && cur.product_id));
  // iPhone: aynı abonelik grubundaki diğer ürünü satın almak geçiştir (StoreKit yükseltme/düşürmeyi kendisi yönetir).
  if(storeKind() === 'apple') return playBuy(pkgId, { apple: true, up: Number((p || {}).price) > Number((curP || {}).price || 0) });
  if(!p || !cur || !cur.purchase_token) return playBuy(pkgId);
  const up = Number(p.price) > Number((curP || {}).price || 0);
  return playBuy(pkgId, { oldPurchaseToken: cur.purchase_token, oldProductIdentifier: cur.product_id, replacementMode: up ? 'CHARGE_PRORATED_PRICE' : 'DEFERRED' });
}
async function playBuy(pkgId, change){
  const NP = playPlugin(); if(!NP){ uiAlert('Abonelik yalnızca Peyktan Android (Google Play) ve iPhone (App Store) uygulamasından başlatılabilir.'); return; }
  const p = storeProducts().find(x => x.package_id === pkgId); if(!p) return;
  const SN = storeName(), apple = storeKind() === 'apple';
  const b = document.getElementById('playBuyBtn'); if(b){ b.disabled = true; b.textContent = SN + ' açılıyor…'; }
  try{
    const ses = getSession(), cred = PLAY_CRED;
    const acct = String(PLAY.restaurant_id || (ses && ses.restaurant_id) || '').toLowerCase();
    const opts = apple ? { productIdentifier: p.sku, productType: 'subs', appAccountToken: acct }
      : Object.assign({ productIdentifier: p.sku, planIdentifier: p.base_plan, productType: 'subs', appAccountToken: acct, autoAcknowledgePurchases: false }, (change && !change.apple) ? change : {});
    const tx = await NP.purchaseProduct(opts);
    if(!tx || !(apple ? tx.transactionId : tx.purchaseToken)) throw new Error('Satın alım tamamlanmadı');
    const auth = cred ? { code: cred.code, username: cred.username, password: cred.password } : { token: ses.session_token };
    const r = await withLoadingOverlay(storeVerify(Object.assign(storeTokenBody(tx), auth)));
    const j = await r.json().catch(() => ({}));
    if(!r.ok) throw new Error(j.error || 'Ödeme doğrulanamadı');
    PLAY = null;
    showToast(change ? ((change.replacementMode === 'DEFERRED' || (change.apple && !change.up)) ? '✅ Paket değişikliği alındı · mevcut dönem bitince geçerli olacak' : '✅ Paketiniz yükseltildi') : '✅ Abonelik başladı · her ay otomatik yenilenecek');
    if(cred){ PLAY_CRED = null; APP.authScreen = 'login'; render(); ['codeInput','userInput'].forEach((id, i) => { const el = document.getElementById(id); if(el) el.value = i ? cred.username : cred.code; }); return; }
    try{ if(ses && typeof refreshConfigKeepDraft === 'function') await refreshConfigKeepDraft(ses); }catch(e){}
    if(typeof renderSettingsContent === 'function') renderSettingsContent(getSession());
  }catch(e){
    const m = String(e && e.message || e);
    if(!/cancel|iptal|USER_CANCELED/i.test(m)) uiAlert('Abonelik tamamlanamadı: ' + m + '\n\nKartınızdan para çekildiyse birkaç dakika içinde kendiliğinden işlenir.', { title: SN, icon: '⚠️' });
    if(b){ b.disabled = false; b.textContent = '▶ ' + SN + ' ile abone ol'; }
  }
}
function playManage(){
  const p = PLAY && PLAY.current;
  const url = storeKind() === 'apple' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions?package=com.peyktan.app' + (p && p.product_id ? '&sku=' + encodeURIComponent(p.product_id) : '');
  try{ window.open(url, '_system'); }catch(e){ location.href = url; }
}

/* Süresi dolmuş işletme (oturum açılamaz): Android / iPhone'da yönetici bilgileriyle doğrulayıp mağazadan abone olur. */
async function playExpiredLoad(){
  const code = document.getElementById('exCode').value.trim(), username = document.getElementById('exUser').value.trim(), password = document.getElementById('exPass').value;
  const err = document.getElementById('exErr'), box = document.getElementById('exPlayBox'); err.textContent = '';
  if(!code || !username || !password){ err.textContent = 'Tüm alanları doldurun'; return; }
  try{
    const { data, error } = await sb.rpc('get_play_products_by_login', { p_code: code, p_username: username, p_password: password });
    if(error) throw error;
    PLAY = data || {}; PLAY_CRED = { code, username, password };
    const prods = storeProducts(), SN = storeName();
    if(!prods.length){ box.innerHTML = '<p class="muted">' + SN + ' ile ödeme henüz hazır değil. Lütfen bizimle iletişime geçin.</p>'; return; }
    box.innerHTML = '<p class="muted u-mbb10">Paketinizi seçin. Ücret her ay ' + SN + ' hesabınızdaki karttan otomatik çekilir, istediğiniz zaman iptal edebilirsiniz.</p>' +
      prods.map(p => `<button type="button" class="${p.package_id === PLAY.package_id ? '' : 'ghost-btn'}" style="width:100%;margin-top:8px;" ${act('playBuy', p.package_id)}>▶ ${escapeHtml(p.name)} · ${money(Number(p.price) || 0)}/ay</button>`).join('');
  }catch(e){ err.textContent = (e && e.message) || 'Doğrulanamadı'; }
}
