/* Kişisel verilerin işlenmesine ilişkin aydınlatma metni (KVKK md. 10): her işletme için
   işletmenin kendi bilgileriyle otomatik oluşturulur. Adres: /aydinlatma/?r=<işletme kodu>
   Veri sorumlusu işletmedir; Peyktan yazılım hizmeti sağlayan veri işleyendir. */
const SUPABASE_URL = 'https://chsdvwncmzosqyhwenga.supabase.co';
const SUPABASE_KEY = 'sb_publishable_gZnWeWHIyJ3OL3-XJ3oYfg_MTWWjNhM';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const CODE = new URLSearchParams(window.location.search).get('r');
function escapeHtml(s){ return String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]); }
function setApp(h){ document.getElementById('app').innerHTML = `<main>${h}</main>`; }
async function init(){
  let d = null;
  if(CODE){ try{ const r = await sb.rpc('get_privacy_notice', { p_code: CODE }); d = r.data; }catch(e){} }
  const n = escapeHtml((d && d.restaurant) || 'İşletme');
  const contact = d ? [d.address, d.email, d.phone].filter(Boolean).map(escapeHtml).join(' · ') : '';
  document.title = (d ? d.restaurant + ' · ' : '') + 'Aydınlatma metni';
  setApp(`<div class="logo">🔒</div><h1>Kişisel Verilerin İşlenmesine İlişkin Aydınlatma Metni</h1><p class="sub">${n}</p>
  <div class="card">
    <h2>1. Veri sorumlusu</h2>
    <p>6698 sayılı Kişisel Verilerin Korunması Kanunu ("KVKK") kapsamında veri sorumlusu <b>${n}</b>'dir${contact ? ' (' + contact + ')' : ''}. İşletme, sipariş, rezervasyon ve müşteri işlemleri için Peyktan restoran yazılımını kullanır; Peyktan bu verileri yalnızca işletme adına ve talimatıyla işleyen <b>veri işleyen</b> konumundadır.</p>
    <h2>2. İşlenen kişisel veriler</h2>
    <p>Ad soyad, telefon numarası, e-posta adresi, teslimat adresi, sipariş ve rezervasyon bilgileri (tarih, saat, kişi sayısı, notlar), ödeme tutarı ve yöntemi (kart bilgileri işletme ya da Peyktan tarafından saklanmaz), değerlendirme ve yorumlarınız, sadakat puanınız.</p>
    <h2>3. İşleme amaçları ve hukuki sebepler</h2>
    <ul>
      <li>Siparişinizin hazırlanması ve teslimi, rezervasyonunuzun alınması, bu işlemlerle ilgili SMS / e-posta bilgilendirmesi: <i>sözleşmenin kurulması ve ifası</i> (KVKK md. 5/2-c).</li>
      <li>Fatura, muhasebe ve yasal kayıtların tutulması: <i>hukuki yükümlülük</i> (md. 5/2-ç).</li>
      <li>Hizmet kalitesinin ölçülmesi, şikâyetlerin yanıtlanması, sadakat programı: <i>meşru menfaat</i> (md. 5/2-f).</li>
      <li>Kampanya, indirim ve duyuruların SMS / e-posta ile gönderilmesi: <b>yalnızca açık rızanızla</b> (md. 5/1) ve 6563 sayılı Kanun kapsamındaki onayınızla. Onay vermek zorunlu değildir, istediğiniz zaman geri alabilirsiniz.</li>
    </ul>
    <h2>4. Aktarım</h2>
    <p>Verileriniz; yazılım hizmeti sağlayıcısı Peyktan'a (veri işleyen), SMS ve e-posta gönderimi yapan hizmet sağlayıcılara, kurye ile teslimatta teslimatı yapan kişiye ve yasal zorunluluk halinde yetkili kamu kurumlarına, yalnızca yukarıdaki amaçlarla sınırlı olarak aktarılabilir. Verileriniz pazarlama amacıyla üçüncü kişilere satılmaz veya paylaşılmaz.</p>
    <h2>5. Toplama yöntemi</h2>
    <p>Online sipariş, rezervasyon ve değerlendirme sayfaları, telefonla verilen siparişler ve işletmede yapılan işlemler sırasında elektronik ortamda toplanır.</p>
    <h2>6. Saklama süresi</h2>
    <p>Veriler, işleme amacının gerektirdiği süre ve yasal saklama süreleri boyunca saklanır; süre sonunda silinir, yok edilir veya anonim hale getirilir.</p>
    <h2>7. Haklarınız</h2>
    <p>KVKK md. 11 uyarınca; verilerinizin işlenip işlenmediğini öğrenme, bilgi talep etme, amacına uygun kullanılıp kullanılmadığını öğrenme, aktarıldığı kişileri bilme, eksik / yanlış işlenmişse düzeltilmesini, silinmesini veya yok edilmesini isteme, itiraz etme ve zarara uğramanız halinde tazminat talep etme haklarına sahipsiniz. Taleplerinizi ${contact ? 'yukarıdaki iletişim bilgileri üzerinden ' : ''}işletmeye iletebilirsiniz.</p>
  </div>`);
}
init();
