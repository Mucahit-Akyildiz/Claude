/* Ticari elektronik ileti (kampanya SMS / e-posta) onayı: müşteri, işletmenin gönderdiği ya da kasada
   okuttuğu bağlantıyla onayını kendisi verir veya geri alır. Tarih, saat ve cihaz bilgisi kayda geçer
   (set_consent → consent_log). Aydınlatma metni: /aydinlatma/?r=<işletme kodu> */
const SUPABASE_URL = 'https://chsdvwncmzosqyhwenga.supabase.co';
const SUPABASE_KEY = 'sb_publishable_gZnWeWHIyJ3OL3-XJ3oYfg_MTWWjNhM';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const TOKEN = new URLSearchParams(window.location.search).get('t');
let INFO = null;
function escapeHtml(s){ return String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]); }
function setApp(h){ document.getElementById('app').innerHTML = `<main>${h}</main>`; }
function stateHtml(ic, title, msg){ return `<div class="big">${ic}</div><h1>${escapeHtml(title)}</h1><p class="sub">${escapeHtml(msg)}</p>`; }
async function init(){
  if(!TOKEN || !/^[0-9a-f-]{36}$/i.test(TOKEN)){ setApp(stateHtml('⚠️', 'Geçersiz bağlantı', 'Bu sayfaya işletmenin gönderdiği bağlantıyla ulaşmalısınız.')); return; }
  const { data, error } = await sb.rpc('get_consent_info', { p_t: TOKEN });
  if(error){ setApp(stateHtml('⚠️', 'Sayfa yüklenemedi', 'Lütfen daha sonra tekrar deneyin.')); return; }
  if(!data){ setApp(stateHtml('⚠️', 'Geçersiz bağlantı', 'Bu bağlantı bulunamadı.')); return; }
  INFO = data; document.title = data.restaurant + ' · İleti onayı'; render();
}
function render(){
  const r = escapeHtml(INFO.restaurant), on = INFO.consent;
  const when = INFO.consent_at ? new Date(INFO.consent_at).toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  setApp(`<div class="logo">📩</div><h1>${r}</h1><p class="sub">${INFO.first_name ? 'Merhaba ' + escapeHtml(INFO.first_name) + ', ' : ''}kampanya ve indirimlerden haberdar olmak ister misiniz?</p>
    <div class="card">
      <p class="state ${on ? 'on' : ''}">${on ? '✅ Onayınız var' + (when ? ' (' + escapeHtml(when) + ')' : '') : 'Şu an kampanya mesajı almıyorsunuz.'}</p>
      <p><b>${r}</b>, ${INFO.phone_masked ? '<b>' + escapeHtml(INFO.phone_masked) + '</b> numaralı telefonunuza ' : ''}kampanya, indirim ve duyurularını <b>SMS ve e-posta</b> ile gönderebilmek için onayınızı istiyor.</p>
      <ul><li>Onay vermek zorunda değilsiniz; sipariş ve rezervasyon hizmetleri onaydan bağımsızdır.</li>
        <li>Onayınızı istediğiniz zaman bu sayfadan ya da her mesajdaki bağlantıdan geri alabilirsiniz.</li>
        <li>Bilgileriniz yalnızca ${r} tarafından, bu amaçla kullanılır; üçüncü kişilerle paylaşılmaz.</li></ul>
      <p class="small">Kişisel verilerinizin işlenmesine ilişkin <a href="/aydinlatma/?r=${encodeURIComponent(INFO.code || '')}" target="_blank" rel="noopener">aydınlatma metni</a>. Verdiğiniz yanıt, tarih ve saatiyle kayda geçer.</p>
      ${on ? `<button type="button" class="btn ghost" id="cBtn" ${act('setConsent', false)}>Onayımı geri alıyorum</button>`
           : `<button type="button" class="btn" id="cBtn" ${act('setConsent', true)}>✅ Onaylıyorum</button>`}
    </div>`);
}
async function setConsent(v){
  const b = document.getElementById('cBtn'); if(b){ b.disabled = true; b.textContent = 'Kaydediliyor…'; }
  const { error } = await sb.rpc('set_consent', { p_t: TOKEN, p_accept: !!v });
  if(error){ if(b){ b.disabled = false; } alert(error.message); return init(); }
  setApp(v ? stateHtml('💛', 'Teşekkürler!', INFO.restaurant + ' kampanya ve indirimlerini size iletebilecek. Onayınızı bu bağlantıdan istediğiniz zaman geri alabilirsiniz.')
           : stateHtml('👋', 'Onayınız geri alındı', 'Artık ' + INFO.restaurant + ' tarafından kampanya mesajı almayacaksınız. Sipariş ve rezervasyon bildirimleri etkilenmez.'));
}
init();
