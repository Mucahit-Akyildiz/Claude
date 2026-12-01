/* Google Play aboneliği (yalnızca Android uygulamasında).
   Kart Google'da kayıtlı kalır, Google her ay otomatik çeker. Satın alımdan sonra ve her yenileme/iptalde
   sunucu Google'dan doğrulayıp işletmenin bitiş tarihini günceller (api/payment-callback?play=1, ?rtdn=1).
   Satın alıma işletme kimliği (obfuscated account id) eklenir; sunucu aboneliği buna göre işletmeye bağlar. */
let PLAY = null, PLAY_CRED = null;
function playPlugin(){ const C = window.Capacitor; return C && C.getPlatform && C.getPlatform() === 'android' && C.Plugins && C.Plugins.NativePurchases; }
function playAvailable(){ return !!playPlugin(); }
// Telefondaki Google Play aboneliklerini sunucuya yeniden bildirir (ilk doğrulama yarıda kaldıysa kurtarır).
let PLAY_SYNCED = false;
async function playSyncOwned(){
  const NP = playPlugin(), ses = getSession(); if(!NP || !ses || PLAY_SYNCED) return false; PLAY_SYNCED = true;
  let list = [];
  try{ const r = await NP.getPurchases({ productType: 'subs' }); list = (r && r.purchases) || []; }catch(e){ return false; }
  let ok = false;
  for(const t of list){ const tok = t.purchaseToken || t.transactionId; if(!tok) continue;
    try{ const r = await fetch('/api/payment-callback?play=1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: ses.session_token, purchaseToken: tok }) }); if(r.ok) ok = true; }catch(e){} }
  return ok;
}
async function playLoad(){
  try{ const { data } = await sb.rpc('get_play_products', { p_token: getSession().session_token }); PLAY = data || {}; }catch(e){ PLAY = {}; }
  return PLAY;
}
// Abonelik kartındaki ödeme alanı (Android'de kart butonu yerine).
function playBillingHtml(lic){
  if(!PLAY){ playLoad().then(async () => { const live0 = PLAY.current && /ACTIVE|GRACE/.test(PLAY.current.state || '');
      if(!live0 && await playSyncOwned()){ await playLoad(); try{ await refreshConfigKeepDraft(getSession()); }catch(e){} if(typeof renderSettingsContent === 'function'){ renderSettingsContent(getSession()); return; } } const w = document.getElementById('playBillBox'); if(w) w.outerHTML = playBillingHtml(lic); }); return '<div id="playBillBox" class="play-bill"><span class="sub-soon">Google Play yükleniyor…</span></div>'; }
  const cur = PLAY.current, prods = PLAY.products || [], mine = prods.find(p => p.package_id === (lic && lic.package_id)) || prods[0];
  const live = cur && /ACTIVE|GRACE/.test(cur.state || '') && cur.auto_renewing;
  if(live){
    const others = prods.filter(p => p.product_id !== cur.product_id);
    return `<div id="playBillBox" class="play-bill"><span class="sub-soon">✅ Google Play ile otomatik yenileniyor</span>
      ${others.length ? `<button type="button" class="ghost-btn" ${act('playPickChange')}>📦 Paketi değiştir</button>` : ''}
      <button type="button" class="ghost-btn" ${act('playManage')}>Aboneliği yönet / iptal</button></div>`;
  }
  if(!mine) return '<div id="playBillBox" class="play-bill"><span class="sub-soon">🔜 Google Play ile ödeme yakında</span></div>';
  return `<div id="playBillBox" class="play-bill"><button type="button" id="playBuyBtn" ${act('playBuy', mine.package_id)}>▶ Google Play ile abone ol</button><small class="muted">${escapeHtml(mine.name)} · her ay kartınızdan otomatik ödenir · istediğiniz zaman iptal</small>${prods.length > 1 ? `<button type="button" class="ghost-btn" ${act('playPickChange')}>📦 Başka paket seç</button>` : ''}</div>`;
}
// Paket yükseltme / düşürme: Google Play eski aboneliği yenisiyle değiştirir.
// Yükseltme hemen geçer (kalan günlerin farkı alınır); düşürme mevcut dönem bitince başlar.
function playPickChange(){
  const cur = PLAY && PLAY.current, prods = (PLAY && PLAY.products) || [];
  const live = cur && /ACTIVE|GRACE/.test(cur.state || '') && cur.auto_renewing;
  const lic = (APP.config && APP.config.license) || {};
  const curP = prods.find(p => live ? p.product_id === cur.product_id : p.package_id === (PLAY.package_id || lic.package_id)) || {};
  const bg = document.createElement('div'); bg.className = 'dg-bg'; bg.style.zIndex = 3000;
  bg.innerHTML = `<div class="dg-card uc-card" style="max-width:520px;text-align:left;"><div class="uc-msg"><p><b>📦 ${live ? 'Paketi değiştir' : 'Paket seçin'}</b></p>
    <p class="muted u-fs12">${live ? 'Üst pakete geçiş hemen başlar; bu dönemin kalan günlerinin farkını Google Play hesaplayıp alır. Alt pakete geçiş, mevcut dönem bitince başlar.' : 'Seçtiğiniz paketle Google Play aboneliği başlar; ücret her ay kartınızdan otomatik ödenir.'}</p></div>
    ${prods.map(p => { const now = live && p.product_id === curP.product_id, sel = !live && p.product_id === curP.product_id, up = Number(p.price) > Number(curP.price || 0);
      return `<button type="button" class="${now || (!live && !sel) ? 'ghost-btn' : ''}" style="width:100%;margin-top:8px;" ${now ? 'disabled' : act(live ? 'playChange' : 'playBuy', p.package_id)}>${now ? '✓ ' : !live ? '▶ ' : (up ? '⬆️ ' : '⬇️ ')}${escapeHtml(p.name)} · ${money(Number(p.price) || 0)}/ay${now ? ' (mevcut)' : sel ? ' (şu anki paketiniz)' : ''}</button>`; }).join('')}
    <button type="button" class="ghost-btn" style="width:100%;margin-top:12px;" data-close="1">Vazgeç</button></div>`;
  bg.addEventListener('click', e => { if(e.target === bg || e.target.closest('[data-close]') || e.target.closest('button[data-click]')) bg.remove(); });
  document.body.appendChild(bg);
}
async function playChange(pkgId){
  const cur = PLAY && PLAY.current, prods = (PLAY && PLAY.products) || [];
  const p = prods.find(x => x.package_id === pkgId), curP = prods.find(x => x.product_id === (cur && cur.product_id));
  if(!p || !cur || !cur.purchase_token) return playBuy(pkgId);
  const up = Number(p.price) > Number((curP || {}).price || 0);
  return playBuy(pkgId, { oldPurchaseToken: cur.purchase_token, oldProductIdentifier: cur.product_id, replacementMode: up ? 'CHARGE_PRORATED_PRICE' : 'DEFERRED' });
}
async function playBuy(pkgId, change){
  const NP = playPlugin(); if(!NP){ uiAlert('Google Play ödemesi yalnızca Android uygulamasında kullanılabilir.'); return; }
  const p = ((PLAY && PLAY.products) || []).find(x => x.package_id === pkgId); if(!p) return;
  const b = document.getElementById('playBuyBtn'); if(b){ b.disabled = true; b.textContent = 'Google Play açılıyor…'; }
  try{
    const ses = getSession(), cred = PLAY_CRED;
    const tx = await NP.purchaseProduct(Object.assign({ productIdentifier: p.product_id, planIdentifier: p.base_plan, productType: 'subs', appAccountToken: PLAY.restaurant_id || (ses && ses.restaurant_id), autoAcknowledgePurchases: false }, change || {}));
    if(!tx || !tx.purchaseToken) throw new Error('Satın alım tamamlanmadı');
    const auth = cred ? { code: cred.code, username: cred.username, password: cred.password } : { token: ses.session_token };
    const r = await withLoadingOverlay(fetch('/api/payment-callback?play=1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ purchaseToken: tx.purchaseToken }, auth)) }));
    const j = await r.json().catch(() => ({}));
    if(!r.ok) throw new Error(j.error || 'Ödeme doğrulanamadı');
    PLAY = null;
    showToast(change ? (change.replacementMode === 'DEFERRED' ? '✅ Paket değişikliği alındı · mevcut dönem bitince geçerli olacak' : '✅ Paketiniz yükseltildi') : '✅ Abonelik başladı · her ay otomatik yenilenecek');
    if(cred){ PLAY_CRED = null; APP.authScreen = 'login'; render(); ['codeInput','userInput'].forEach((id, i) => { const el = document.getElementById(id); if(el) el.value = i ? cred.username : cred.code; }); return; }
    try{ if(ses && typeof refreshConfigKeepDraft === 'function') await refreshConfigKeepDraft(ses); }catch(e){}
    if(typeof renderSettingsContent === 'function') renderSettingsContent(getSession());
  }catch(e){
    const m = String(e && e.message || e);
    if(!/cancel|iptal|USER_CANCELED/i.test(m)) uiAlert('Abonelik tamamlanamadı: ' + m + '\n\nKartınızdan para çekildiyse birkaç dakika içinde kendiliğinden işlenir.', { title: 'Google Play', icon: '⚠️' });
    if(b){ b.disabled = false; b.textContent = '▶ Google Play ile abone ol'; }
  }
}
function playManage(){
  const p = PLAY && PLAY.current;
  const url = 'https://play.google.com/store/account/subscriptions?package=com.peyktan.app' + (p && p.product_id ? '&sku=' + encodeURIComponent(p.product_id) : '');
  try{ window.open(url, '_system'); }catch(e){ location.href = url; }
}

/* Süresi dolmuş işletme (oturum açılamaz): Android'de yönetici bilgileriyle doğrulayıp Play'den abone olur. */
async function playExpiredLoad(){
  const code = document.getElementById('exCode').value.trim(), username = document.getElementById('exUser').value.trim(), password = document.getElementById('exPass').value;
  const err = document.getElementById('exErr'), box = document.getElementById('exPlayBox'); err.textContent = '';
  if(!code || !username || !password){ err.textContent = 'Tüm alanları doldurun'; return; }
  try{
    const { data, error } = await sb.rpc('get_play_products_by_login', { p_code: code, p_username: username, p_password: password });
    if(error) throw error;
    PLAY = data || {}; PLAY_CRED = { code, username, password };
    const prods = PLAY.products || [];
    if(!prods.length){ box.innerHTML = '<p class="muted">Google Play ile ödeme henüz hazır değil. Lütfen bizimle iletişime geçin.</p>'; return; }
    box.innerHTML = '<p class="muted u-mbb10">Paketinizi seçin. Ücret her ay Google Play hesabınızdaki karttan otomatik çekilir, istediğiniz zaman iptal edebilirsiniz.</p>' +
      prods.map(p => `<button type="button" class="${p.package_id === PLAY.package_id ? '' : 'ghost-btn'}" style="width:100%;margin-top:8px;" ${act('playBuy', p.package_id)}>▶ ${escapeHtml(p.name)} · ${money(Number(p.price) || 0)}/ay</button>`).join('');
  }catch(e){ err.textContent = (e && e.message) || 'Doğrulanamadı'; }
}
