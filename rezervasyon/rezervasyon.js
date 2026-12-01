const SUPABASE_URL = 'https://chsdvwncmzosqyhwenga.supabase.co';
const SUPABASE_KEY = 'sb_publishable_gZnWeWHIyJ3OL3-XJ3oYfg_MTWWjNhM';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const RESTAURANT_CODE = new URLSearchParams(window.location.search).get('r');
const STATE = { info: null, day: null, time: '', party: 2 };

/* Online rezervasyon sayfası: müşteri gün, saat ve kişi sayısını seçip isteğini gönderir;
   istek işletmenin Rezervasyonlar ekranına "onay bekliyor" olarak düşer. */
const LANGS = [{ code:'tr', label:'TR' }, { code:'en', label:'EN' }];
const I18N = {
  tr: { mktConsent:'Kampanya ve indirimlerden SMS ile haberdar olmak istiyorum (onay bağlantısı telefonunuza gelir).', kvkkNote:'Bilgileriniz siparişiniz/rezervasyonunuz için kullanılır. ', kvkkLink:'Aydınlatma metni', title:'Online Rezervasyon', invalidTitle:'Geçersiz Bağlantı', invalidMsg:'Bu sayfaya işletmenin paylaştığı rezervasyon linkiyle ulaşmalısınız.', closedTitle:'Online rezervasyon kapalı', closedMsg:'Bu işletme şu anda online rezervasyon almıyor. Lütfen telefonla iletişime geçin.', errorTitle:'Sayfa yüklenemedi', errorMsg:'Bir hata oluştu, lütfen daha sonra tekrar deneyin.',
    day:'📅 Gün', otherDate:'Takvimden tarih seç', time:'🕐 Saat', hours:'Rezervasyon saatleri', party:'👥 Kişi sayısı', you:'👤 Bilgileriniz', name:'Adınız Soyadınız', phone:'Telefon Numaranız', email:'E-posta (opsiyonel)', notes:'Not (opsiyonel) — örn. doğum günü, bebek sandalyesi', today:'Bugün', tomorrow:'Yarın', send:'📅 Rezervasyon İsteği Gönder', sending:'Gönderiliyor...',
    pick:'Gün ve saat seçin', people:'kişi', successTitle:'İsteğiniz alındı', successMsg:'Rezervasyon isteğiniz işletmeye iletildi. Onaylandığında sizinle iletişime geçilecek.', errName:'Adınızı girin', errPhone:'Telefon numaranızı girin', errTime:'Gün ve saat seçin', noTimes:'Bu gün için uygun saat kalmadı', other:'Diğer saat' },
  en: { mktConsent:'I want to hear about offers and discounts by SMS (a confirmation link will be sent to your phone).', kvkkNote:'Your details are used for your order/reservation. ', kvkkLink:'Privacy notice', title:'Online Reservation', invalidTitle:'Invalid Link', invalidMsg:'Please use the reservation link shared by the business.', closedTitle:'Online reservations closed', closedMsg:'This business is not accepting online reservations right now. Please call them.', errorTitle:'Page could not load', errorMsg:'Something went wrong, please try again later.',
    day:'📅 Day', otherDate:'Pick a date', time:'🕐 Time', hours:'Reservation hours', party:'👥 Party size', you:'👤 Your details', name:'Full name', phone:'Phone number', email:'Email (optional)', notes:'Note (optional) — e.g. birthday, high chair', today:'Today', tomorrow:'Tomorrow', send:'📅 Send Reservation Request', sending:'Sending...',
    pick:'Choose a day and time', people:'people', successTitle:'Request received', successMsg:'Your reservation request was sent to the business. They will contact you once it is confirmed.', errName:'Please enter your name', errPhone:'Please enter your phone number', errTime:'Choose a day and time', noTimes:'No times left for this day', other:'Other time' },
};
function getLang(){ try{ const s = localStorage.getItem('rys_rez_lang'); if(s && I18N[s]) return s; }catch(e){} return (navigator.language||'tr').startsWith('tr') ? 'tr' : 'en'; }
STATE.lang = getLang();
function t(k){ return (I18N[STATE.lang] && I18N[STATE.lang][k]) || I18N.tr[k] || k; }
function setLang(code){ if(!I18N[code]) return; try{ localStorage.setItem('rys_rez_lang', code); }catch(e){} STATE.lang = code; document.documentElement.lang = code; render(); }
function escapeHtml(s){ return String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]); }
function iso(d){ return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); }
const TIMES_DEFAULT = []; for(let h = 11; h <= 23; h++){ TIMES_DEFAULT.push(String(h).padStart(2,'0') + ':00'); if(h < 23) TIMES_DEFAULT.push(String(h).padStart(2,'0') + ':30'); }
function toMin(hm){ const [h, m] = String(hm).split(':').map(Number); return (h || 0) * 60 + (m || 0); }

function shell(inner){
  return `<header><span class="ic">📅</span><div class="titles"><h1>${escapeHtml(STATE.info ? STATE.info.name : t('title'))}</h1><p>${t('title')}</p></div>
    <div class="lang-picker">${LANGS.map(l => `<button type="button" class="lang-btn ${STATE.lang===l.code?'active':''}" ${act('setLang', l.code)}>${l.label}</button>`).join('')}</div></header>${inner}`;
}
function stateHtml(ic, title, msg){ return shell(`<div class="state"><div class="big">${ic}</div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(msg)}</p></div>`); }
function setApp(html){ document.getElementById('app').innerHTML = html; }

async function init(){
  if(!RESTAURANT_CODE){ setApp(stateHtml('⚠️', t('invalidTitle'), t('invalidMsg'))); return; }
  const { data, error } = await sb.rpc('get_public_reservation_info', { p_restaurant_code: RESTAURANT_CODE });
  if(error){ setApp(stateHtml('⚠️', t('errorTitle'), t('errorMsg'))); return; }
  if(!data){ setApp(stateHtml('⚠️', t('invalidTitle'), t('invalidMsg'))); return; }
  STATE.info = data;
  document.title = data.name + ' · ' + t('title');
  STATE.day = iso(new Date());
  render();
}
function timesFor(day){
  // Yalnız işletmenin online rezervasyon saatleri (ör. 15:00–17:00); bugün için en az 30 dakika sonrası (sunucu da kontrol eder).
  const fr = (STATE.info && STATE.info.from) || '00:00', to = (STATE.info && STATE.info.to) || '23:59';
  const all = []; for(let m = toMin(fr); m <= toMin(to); m += 30) all.push(String(Math.floor(m / 60)).padStart(2,'0') + ':' + String(m % 60).padStart(2,'0'));
  const TIMES = (STATE.info && STATE.info.from) ? all : TIMES_DEFAULT;
  if(day !== iso(new Date())) return TIMES;
  const lim = new Date(Date.now() + 30*60000);
  return TIMES.filter(tm => { const [h, m] = tm.split(':').map(Number); const d = new Date(); d.setHours(h, m, 0, 0); return d >= lim; });
}
function render(){
  if(!STATE.info) return init();
  if(!STATE.info.enabled){ setApp(stateHtml('🔒', t('closedTitle'), t('closedMsg'))); return; }
  const d0 = new Date(); d0.setHours(0,0,0,0);
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(d0); d.setDate(d.getDate() + i); return d; });
  // 14 günden ileri bir tarih takvimden seçildiyse düğmelerin sonunda seçili olarak gösterilir (sunucu sınırı: 90 gün).
  const maxD = new Date(d0); maxD.setDate(maxD.getDate() + 89);
  const extraDay = STATE.day && !days.some(d => iso(d) === STATE.day) ? new Date(STATE.day + 'T12:00:00') : null;
  const loc = STATE.lang === 'tr' ? 'tr-TR' : 'en-GB';
  const times = timesFor(STATE.day);
  if(STATE.time && !times.includes(STATE.time)) STATE.time = '';
  const keep = (id) => { const el = document.getElementById(id); return el ? escapeHtml(el.value) : ''; };
  const vals = { name: keep('rzName'), phone: keep('rzPhone'), email: keep('rzEmail'), notes: document.getElementById('rzNotes') ? escapeHtml(document.getElementById('rzNotes').value) : '' };
  setApp(shell(`<main>
    <div class="card"><h2>${t('day')}</h2><div class="chips scroll">${days.map((d, i) => `<button type="button" class="chip ${STATE.day===iso(d)?'on':''} ${rzFull(iso(d)) ? 'full' : ''} ${rzSpecials(iso(d)).length ? 'spec' : ''}" ${rzFull(iso(d)) ? 'disabled' : act('pickDay', iso(d))}>${i===0 ? t('today') : i===1 ? t('tomorrow') : d.toLocaleDateString(loc, { weekday:'short' })}<small>${rzFull(iso(d)) ? rzTxt('full') : d.toLocaleDateString(loc, { day:'numeric', month:'short' })}</small></button>`).join('')}${extraDay ? `<button type="button" class="chip on">${extraDay.toLocaleDateString(loc, { weekday:'short' })}<small>${extraDay.toLocaleDateString(loc, { day:'numeric', month:'short' })}</small></button>` : ''}</div>
      <label class="dpick">📆 ${t('otherDate')} <input type="date" id="rzDate" min="${iso(d0)}" max="${iso(maxD)}" value="${STATE.day || ''}" ${actOn('change','pickDay',['$value'])}></label></div>
    ${rzSpecials(STATE.day).map(x => `<div class="spec-card" style="--sc:${escapeHtml(x.color || '#a855f7')}"><b>🎉 ${escapeHtml(x.name)}</b>${[x.time_from || x.time_to ? (x.time_from || '') + '–' + (x.time_to || '') : '', x.min_party ? x.min_party + '+ ' + t('people') : '', Number(x.discount_pct) > 0 ? '%' + Number(x.discount_pct) + ' ' + rzTxt('disc') : ''].filter(Boolean).map(z => `<span>${escapeHtml(z)}</span>`).join('')}${x.note ? `<small>${escapeHtml(x.note)}</small>` : ''}</div>`).join('')}
    <div class="card"><h2>${t('time')}${STATE.info.from ? ` <small class="hrs">${t('hours')}: ${escapeHtml(STATE.info.from)}–${escapeHtml(STATE.info.to)}</small>` : ''}</h2>${times.length ? `<div class="chips">${times.map(tm => `<button type="button" class="chip ${STATE.time===tm?'on':''}" ${act('pickTime', tm)}>${tm}</button>`).join('')}</div>` : `<p class="hint">${t('noTimes')}</p>`}</div>
    <div class="card"><h2>${t('party')}</h2><div class="chips">${[1,2,3,4,5,6,8,10].map(n => `<button type="button" class="chip ${STATE.party===n?'on':''}" ${act('pickParty', n)}>${n}</button>`).join('')}<input id="rzParty" class="party-in" type="number" min="1" max="30" value="${STATE.party}" ${actOn('input','typeParty',['$value'])}></div></div>
    <div class="card"><h2>🧒 ${rzTxt('kidsQ')}</h2><div class="kidrow"><button type="button" class="chip" ${act('pickKids', -1)}>−</button><b>${STATE.kids || 0}</b><button type="button" class="chip" ${act('pickKids', 1)}>+</button><small>${rzTxt('kidsHint')}</small></div>
      ${STATE.kids ? `<label class="hc"><input type="checkbox" id="rzHigh" ${STATE.high ? 'checked' : ''} ${actOn('change','pickHigh',['$checked'])}> 🪑 ${rzTxt('high')}</label>` : ''}</div>
    <div class="card"><h2>${t('you')}</h2>
      <input id="rzName" placeholder="${t('name')}" autocomplete="name" value="${vals.name}">
      <div class="two"><input id="rzPhone" placeholder="${t('phone')}" inputmode="tel" autocomplete="tel" value="${vals.phone}"><input id="rzEmail" type="email" placeholder="${t('email')}" autocomplete="email" autocapitalize="none" value="${vals.email}"></div>
      <textarea id="rzNotes" placeholder="${t('notes')}">${vals.notes}</textarea>
      <label class="mkt-opt"><input type="checkbox" id="rzMkt"> <span>${t('mktConsent')}</span></label>
      <small class="kvkk-note">${t('kvkkNote')}<a href="/aydinlatma/?r=${encodeURIComponent(RESTAURANT_CODE || '')}" target="_blank" rel="noopener">${t('kvkkLink')}</a></small>
    </div>
    <div class="summary" id="rzSummary"></div>
    <p class="err" id="rzErr"></p>
    <button type="button" class="btn" id="rzSend" ${act('sendReservation')}>${t('send')}</button>
  </main>`));
  updateSummary();
  // Giriş animasyonu yalnızca ilk açılışta; seçim yaptıkça kartlar yeniden soluklaşmasın.
  setTimeout(() => document.body.classList.add('ready'), 400);
}
// Özel günler (işletmenin "online sayfada göster" dediği) ve kontenjanı dolan günler.
const RZ_I18N = { full: { tr:'Dolu', en:'Full' }, disc: { tr:'indirim', en:'off' }, kidsQ: { tr:'Çocuk var mı?', en:'Any children?' },
  kidsHint: { tr:'kişi sayısına dahil', en:'included in party size' }, high: { tr:'Mama sandalyesi istiyorum', en:'I need a high chair' }, kids: { tr:'çocuk', en:'children' } };
function pickKids(d){ STATE.kids = Math.max(0, Math.min((STATE.kids || 0) + d, Math.max(0, (STATE.party || 1) - 1))); if(!STATE.kids) STATE.high = false; render(); }
function pickHigh(on){ STATE.high = !!on; }
function rzTxt(k){ return (RZ_I18N[k] || {})[STATE.lang] || (RZ_I18N[k] || {}).tr || ''; }
function rzFull(dk){ return ((STATE.info && STATE.info.full_days) || []).includes(dk); }
function rzSpecials(dk){
  if(!dk) return [];
  const wd = ((new Date(dk + 'T12:00').getDay() + 6) % 7) + 1;
  return ((STATE.info && STATE.info.special_days) || []).filter(x => x.on_date ? x.on_date === dk : (x.weekday === wd && (!x.date_from || dk >= x.date_from) && (!x.date_to || dk <= x.date_to)));
}
function updateSummary(){
  const el = document.getElementById('rzSummary'); if(!el) return;
  if(!STATE.day || !STATE.time){ el.innerHTML = `<span>🗓️</span>${t('pick')}`; return; }
  const d = new Date(STATE.day + 'T' + STATE.time);
  el.innerHTML = `<span>✨</span>${d.toLocaleDateString(STATE.lang==='tr'?'tr-TR':'en-GB', { weekday:'long', day:'numeric', month:'long' })} · ${STATE.time} · ${STATE.party} ${t('people')}${STATE.kids ? ' (🧒 ' + STATE.kids + ' ' + rzTxt('kids') + ')' : ''}`;
}
function pickDay(d){
  if(!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
  const d0 = new Date(); d0.setHours(0,0,0,0); const mx = new Date(d0); mx.setDate(mx.getDate() + 89);
  if(d < iso(d0) || d > iso(mx)) return;
  if(rzFull(d)){ const e = document.getElementById('rzErr'); if(e) e.textContent = rzTxt('full'); return; }
  STATE.day = d; render();
}
function pickTime(tm){ STATE.time = tm; document.querySelectorAll('.chip').forEach(c => { if(/^\d\d:\d\d$/.test(c.textContent)) c.classList.toggle('on', c.textContent === tm); }); updateSummary(); }
function pickParty(n){ STATE.party = n; if((STATE.kids || 0) > n - 1) STATE.kids = Math.max(0, n - 1); const i = document.getElementById('rzParty'); if(i) i.value = n; render(); }
function typeParty(v){ const n = parseInt(v); if(n >= 1 && n <= 30){ STATE.party = n; updateSummary(); } }
async function sendReservation(){
  const err = document.getElementById('rzErr'), btn = document.getElementById('rzSend');
  const name = document.getElementById('rzName').value.trim(), phone = document.getElementById('rzPhone').value.trim();
  const email = document.getElementById('rzEmail').value.trim(), notes = document.getElementById('rzNotes').value.trim();
  err.textContent = '';
  if(!STATE.time){ err.textContent = t('errTime'); return; }
  if(!name){ err.textContent = t('errName'); return; }
  if(!phone){ err.textContent = t('errPhone'); return; }
  btn.disabled = true; btn.textContent = t('sending');
  const { error } = await sb.rpc('submit_public_reservation', { p_restaurant_code: RESTAURANT_CODE, p_name: name, p_phone: phone, p_email: email || null,
    p_party: STATE.party, p_time: new Date(STATE.day + 'T' + STATE.time).toISOString(), p_notes: notes || null, p_children: STATE.kids || 0, p_needs: STATE.high ? ['high_chair'] : [] });
  btn.disabled = false; btn.textContent = t('send');
  if(error){ err.textContent = error.message; return; }
  if((document.getElementById('rzMkt') || {}).checked) sb.rpc('request_marketing_optin', { p_restaurant_code: RESTAURANT_CODE, p_name: name, p_phone: phone, p_source: 'reservation' }).then(() => {}, () => {});
  setApp(stateHtml('✅', t('successTitle'), t('successMsg')));
}
document.documentElement.lang = STATE.lang;
init();
