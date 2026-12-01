/* Yazıcı ayarlarının sunucu yedeği.
   Yazıcılar, istasyon eşleşmeleri ve paylaşım ayarları cihazın hafızasında (localStorage) tutulur.
   Tarayıcı kapanırken veriyi siliyorsa, gizli sekmede çalışılıyorsa ya da telefon/tablet hafızayı
   boşaltırsa ayarlar kaybolur. Bu yüzden her değişiklik kullanıcı + cihaz adına göre sunucuya
   yedeklenir; cihazda yazıcı ayarı yoksa girişte yedek kendiliğinden geri yüklenir. */
const PB_KEY_RE = /^(rys_printers|rys_station_printers|rys_active_printer_id|rys_print_on_order|rys_print_each_item|rys_print_copies|rys_ticket_copies|peyk_shared_printer_ids|peyk_device_id|peyk_device_name)$/;
let PB_LAST = null, PB_CHECKED_FOR = null;

function pbSnapshot(){
  const o = {};
  try{ for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(PB_KEY_RE.test(k)) o[k] = localStorage.getItem(k); } }catch(e){}
  return o;
}
function pbHasPrinters(o){ try{ return (JSON.parse(o.rys_printers || '[]') || []).length > 0 || Object.keys(JSON.parse(o.rys_station_printers || '{}') || {}).length > 0; }catch(e){ return false; } }
function pbDeviceName(){ return (typeof rpDeviceName === 'function' && rpDeviceName()) || 'Cihaz'; }

// Değişiklik varsa yedekle (20 sn'de bir kontrol; yalnızca bir şey değiştiyse sunucuya gider).
async function pbSaveTick(){
  const s = getSession(); if(!s || PB_CHECKED_FOR !== s.session_token) return;
  const snap = pbSnapshot(); if(!pbHasPrinters(snap)) return;
  const json = JSON.stringify(snap); if(json === PB_LAST) return;
  try{ const { error } = await sb.rpc('save_printer_backup', { p_token: s.session_token, p_device_name: pbDeviceName(), p_config: snap }); if(!error) PB_LAST = json; }catch(e){}
}
function pbApply(cfg){
  Object.keys(cfg || {}).forEach(k => { if(PB_KEY_RE.test(k) && cfg[k] != null){ try{ localStorage.setItem(k, cfg[k]); }catch(e){} } });
  PB_LAST = JSON.stringify(pbSnapshot());
}
// Girişten sonra bir kez: bu cihazda yazıcı ayarı yoksa yedekten geri yükle.
async function pbRestoreCheck(){
  const s = getSession(); if(!s || PB_CHECKED_FOR === s.session_token) return;
  PB_CHECKED_FOR = s.session_token;
  const snap = pbSnapshot();
  if(pbHasPrinters(snap)){ PB_LAST = null; return pbSaveTick(); }
  let list = [];
  try{ const { data } = await sb.rpc('list_printer_backups', { p_token: s.session_token }); list = (data || []).filter(b => pbHasPrinters(b.config || {})); }catch(e){ return; }
  if(!list.length) return;
  const name = pbDeviceName(), same = list.find(b => b.device_name === name);
  let pick = same || (list.length === 1 ? list[0] : null);
  if(!pick){
    const opts = list.map((b, i) => (i + 1) + ') ' + b.device_name + ' · ' + new Date(b.updated_at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })).join('\n');
    const v = await uiPrompt('Bu cihazda yazıcı ayarı yok. Daha önce kaydedilmiş ayarlardan hangisi geri yüklensin? (numarasını yazın, boş bırakırsanız yüklenmez)\n\n' + opts, '1');
    const n = parseInt(v, 10); if(!(n >= 1 && n <= list.length)) return;
    pick = list[n - 1];
  }
  pbApply(pick.config);
  showToast('🖨️ Yazıcı ayarlarınız geri yüklendi (' + pick.device_name + ')');
  if(typeof rpResyncShares === 'function') rpResyncShares();
  if(['settings', 'devicePrinters'].includes(APP.view) && typeof render === 'function') render();
}
// Tarayıcıdan bu sitenin verisini kalıcı tutmasını iste (hafıza dolunca silinmesin).
// Firefox bunu açılır izin sorusu olarak gösteriyor; orada sorulmaz (yedek zaten sunucuda).
try{ if(navigator.storage && navigator.storage.persist && !/Firefox\//.test(navigator.userAgent)) navigator.storage.persisted().then(p => { if(!p) navigator.storage.persist(); }); }catch(e){}
setInterval(() => { pbRestoreCheck(); }, 5000);
setInterval(pbSaveTick, 20000);
window.addEventListener('pagehide', () => { pbSaveTick(); });
