// ipad_hazirla.py üretir; elle değiştirme.
const SURUM = "kemik-09b4f0368843";
const DOSYALAR = ["./", "gorseller/atlas_1.jpg", "gorseller/atlas_2.jpg", "gorseller/axis_1.jpg", "gorseller/axis_2.jpg", "gorseller/calcaneus_1.jpg", "gorseller/clavicula_1.jpg", "gorseller/clavicula_2.jpg", "gorseller/costae_1.jpg", "gorseller/costae_2.jpg", "gorseller/costae_3.jpg", "gorseller/costae_4.jpg", "gorseller/femur_1.jpg", "gorseller/femur_2.jpg", "gorseller/fibula_1.jpg", "gorseller/humerus_1.jpg", "gorseller/humerus_2.jpg", "gorseller/humerus_3.jpg", "gorseller/os_coccygis_1.jpg", "gorseller/os_coccygis_2.jpg", "gorseller/os_coxae_1.jpg", "gorseller/os_coxae_2.jpg", "gorseller/os_coxae_3.jpg", "gorseller/os_coxae_4.jpg", "gorseller/os_coxae_5.jpg", "gorseller/os_coxae_6.jpg", "gorseller/os_sacrum_1.jpg", "gorseller/os_sacrum_2.jpg", "gorseller/os_sacrum_3.jpg", "gorseller/os_sacrum_4.jpg", "gorseller/ossa_manus_1.jpg", "gorseller/ossa_manus_2.jpg", "gorseller/ossa_manus_3.jpg", "gorseller/ossa_pedis_1.jpg", "gorseller/ossa_pedis_2.jpg", "gorseller/ossa_pedis_3.jpg", "gorseller/ossa_pedis_4.jpg", "gorseller/patella_1.jpg", "gorseller/radius_ulna_1.jpg", "gorseller/radius_ulna_2.jpg", "gorseller/radius_ulna_3.jpg", "gorseller/scapula_1.jpg", "gorseller/scapula_2.jpg", "gorseller/scapula_3.jpg", "gorseller/scapula_4.jpg", "gorseller/sternum_1.jpg", "gorseller/sternum_2.jpg", "gorseller/talus_1.jpg", "gorseller/tibia_1.jpg", "gorseller/tibia_2.jpg", "gorseller/vertebra_tipik_1.jpg", "gorseller/vertebrae_cervicales_1.jpg", "gorseller/vertebrae_cervicales_2.jpg", "gorseller/vertebrae_cervicales_3.jpg", "gorseller/vertebrae_cervicales_4.jpg", "gorseller/vertebrae_lumbales_1.jpg", "gorseller/vertebrae_lumbales_2.jpg", "gorseller/vertebrae_lumbales_3.jpg", "gorseller/vertebrae_thoracicae_1.jpg", "gorseller/vertebrae_thoracicae_2.jpg", "gorseller/vertebrae_thoracicae_3.jpg", "gorseller/vertebrae_thoracicae_4.jpg", "index.html", "manifest.webmanifest", "simge-180.png", "simge-192.png", "simge-512.png", "stil.css", "uygulama.js", "veri/kemikler.js", "stil.css?v=13", "veri/kemikler.js?v=13", "uygulama.js?v=13"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SURUM).then(c => c.addAll(DOSYALAR)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(adlar => Promise.all(adlar.filter(a => a !== SURUM).map(a => caches.delete(a))))
    .then(() => self.clients.claim()));
});

// Önce önbellek: internet olmasa da açılır. Yeni sürüm yayınlanınca sw.js değişir,
// yeni dosyalar indirilir ve uygulama bir sonraki açılışta güncellenir.
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
