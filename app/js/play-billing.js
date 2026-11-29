/* Google Play aboneliği (yalnızca Android uygulamasında).
   Kart Google'da kayıtlı kalır, Google her ay otomatik çeker. Satın alımdan sonra ve her yenileme/iptalde
   sunucu Google'dan doğrulayıp işletmenin bitiş tarihini günceller (api/payment-callback?play=1, ?rtdn=1).
   Satın alıma işletme kimliği (obfuscated account id) eklenir; sunucu aboneliği buna göre işletmeye bağlar. */
let PLAY = null;
function playPlugin(){ const C = window.Capacitor; return C && C.getPlatform && C.getPlatform() === 'android' && C.Plugins && C.Plugins.NativePurchases; }
function playAvailable(){ return !!playPlugin(); }
async function playLoad(){
  try{ const { data } = await sb.rpc('get_play_products', { p_token: getSession().session_token }); PLAY = data || {}; }catch(e){ PLAY = {}; }
  return PLAY;
}
// Abonelik kartındaki ödeme alanı (Android'de kart butonu yerine).
function playBillingHtml(lic){
  if(!PLAY){ playLoad().then(() => { const w = document.getElementById('playBillBox'); if(w) w.outerHTML = playBillingHtml(lic); }); return '<div id="playBillBox" class="play-bill"><span class="sub-soon">Google Play yükleniyor…</span></div>'; }
  const cur = PLAY.current, prods = PLAY.products || [], mine = prods.find(p => p.package_id === (lic && lic.package_id)) || prods[0];
  const live = cur && /ACTIVE|GRACE/.test(cur.state || '') && cur.auto_renewing;
  if(live) return `<div id="playBillBox" class="play-bill"><span class="sub-soon">✅ Google Play ile otomatik yenileniyor</span><button type="button" class="ghost-btn" ${act('playManage')}>Aboneliği yönet</button></div>`;
  if(!mine) return '<div id="playBillBox" class="play-bill"><span class="sub-soon">🔜 Google Play ile ödeme yakında</span></div>';
  return `<div id="playBillBox" class="play-bill"><button type="button" id="playBuyBtn" ${act('playBuy', mine.package_id)}>▶ Google Play ile abone ol</button><small class="muted">${escapeHtml(mine.name)} · her ay kartınızdan otomatik ödenir · istediğiniz zaman iptal</small></div>`;
}
async function playBuy(pkgId){
  const NP = playPlugin(); if(!NP){ uiAlert('Google Play ödemesi yalnızca Android uygulamasında kullanılabilir.'); return; }
  const p = ((PLAY && PLAY.products) || []).find(x => x.package_id === pkgId); if(!p) return;
  const b = document.getElementById('playBuyBtn'); if(b){ b.disabled = true; b.textContent = 'Google Play açılıyor…'; }
  try{
    const tx = await NP.purchaseProduct({ productIdentifier: p.product_id, planIdentifier: p.base_plan, productType: 'subs', appAccountToken: PLAY.restaurant_id || getSession().restaurant_id, autoAcknowledgePurchases: false });
    if(!tx || !tx.purchaseToken) throw new Error('Satın alım tamamlanmadı');
    const r = await withLoadingOverlay(fetch('/api/payment-callback?play=1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: getSession().session_token, purchaseToken: tx.purchaseToken }) }));
    const j = await r.json().catch(() => ({}));
    if(!r.ok) throw new Error(j.error || 'Ödeme doğrulanamadı');
    PLAY = null;
    showToast('✅ Abonelik başladı · her ay otomatik yenilenecek');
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
