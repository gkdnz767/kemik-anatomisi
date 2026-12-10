"use strict";
const NS = "http://www.w3.org/2000/svg";
const $ = (id) => document.getElementById(id);
// Masaüstünde veri veri/kemikler.js ile gelir; web sayfasında veri/kemikler.json'dan okunur (baslat()).
let kemikler = window.KEMIKLER || [];

// Tarayıcı depolaması kapalıysa da program çalışsın
function ayarOku(k) { try { return localStorage.getItem(k); } catch { return null; } }
function ayarYaz(k, v) { try { localStorage.setItem(k, v); } catch { /* yok say */ } }

let kemik = kemikler[0];
let mod = "incele";
let figurNo = 0;
let seciliYapi = null;
let acilanlar = new Set(); // İncele modunda gizliyken tıklanıp açılan etiketler

// ---------- cevap kontrolü ----------
// Kurallar (2026-12-07): büyük/küçük harf, noktalama ve kelime sırası serbest; "proc." = "processus";
// 1 harflik yazım hatası (eksik, fazla, yanlış ya da yer değiştirmiş harf) doğru sayılır.
// Sayı ve Romen rakamı içeren kelimeler (C1, costa II) birebir tutmalı: tek harf farkı başka yapıdır.
function normalize(s) {
  return s.replace(/[İı]/g, "i").toLowerCase()  // Türkçe klavyedeki noktasız ı da i sayılır
    .replace(/\bproc\.\s*/g, "processus ")
    .replace(/[.,;:()]/g, " ")
    .replace(/\s+/g, " ").trim();
}
function harfFarki(a, b) {  // Damerau–Levenshtein (yan yana yer değiştirme 1 sayılır)
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const m = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + m);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
function siralamalar(a) {
  if (a.length <= 1) return [a];
  return a.flatMap((x, i) => siralamalar([...a.slice(0, i), ...a.slice(i + 1)]).map((r) => [x, ...r]));
}
const sayiliKelime = (w) => /\d/.test(w) || /^[ivxl]+$/.test(w);
// 0: birebir aynı, 1: küçük fark (sıra ya da 1 harf) ile doğru, null: yanlış
function karsilastir(cevap, dogru) {
  const c = normalize(cevap), d = normalize(dogru);
  if (!c) return null;
  if (c === d) return 0;
  const ck = c.split(" "), dk = d.split(" ");
  const sayili = (k) => k.filter(sayiliKelime).sort().join(" ");
  if (sayili(ck) !== sayili(dk)) return null;
  let en = harfFarki(c, d);
  if (en > 1 && ck.length === dk.length && ck.length <= 6) {
    for (const s of siralamalar(ck)) {
      en = Math.min(en, harfFarki(s.join(" "), d));
      if (en <= 1) break;
    }
  }
  return en <= 1 ? 1 : null;
}
// { ok, tam } — tam: yazılan, doğru adlardan biriyle birebir aynı mı
function dogruMu(cevap, y, ek = []) {
  const sonuclar = [y.latin, ...y.alt, ...ek].map((a) => karsilastir(cevap, a));
  return { ok: sonuclar.some((r) => r !== null), tam: sonuclar.includes(0) };
}
const yapi = (id, k = kemik) => k.yapilar.find((s) => s.id === id);

// ---------- çizim ----------
function el(ad, attrs = {}, ebeveyn) {
  const e = document.createElementNS(NS, ad);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (ebeveyn) ebeveyn.appendChild(e);
  return e;
}

// Sorulan etiketin çevresine hafif yakınlaşma (~1,5 kat). Odak, etiketten görselin ortasına
// doğru biraz kaydırılır ki etiket çizgisinin gösterdiği kemik bölümü de görünsün.
const YAKINLIK = 1.5;
function yakinlastir(svg, f, [x, y, w, h], animasyon) {
  const vw = f.en / YAKINLIK, vh = f.boy / YAKINLIK;
  const ex = x + w / 2, ey = y + h / 2;
  const fx = ex + 0.35 * (f.en / 2 - ex), fy = ey + 0.35 * (f.boy / 2 - ey);
  const hedef = [
    Math.min(Math.max(fx - vw / 2, 0), f.en - vw),
    Math.min(Math.max(fy - vh / 2, 0), f.boy - vh), vw, vh,
  ];
  if (!animasyon) return vbAyarla(svg, f, hedef);
  const bas = [0, 0, f.en, f.boy], sure = 350, t0 = performance.now();
  const adim = (t) => {
    if (svg._kullaniciOynatti) return;  // kullanıcı sürüklemeye/yakınlaştırmaya başladıysa dur
    const k = Math.min((t - t0) / sure, 1), e = 1 - Math.pow(1 - k, 3);
    vbAyarla(svg, f, bas.map((b, i) => b + (hedef[i] - b) * Math.max(e, 0)));
    if (k < 1) requestAnimationFrame(adim);
  };
  requestAnimationFrame(adim);
  // ekran kare çizmeyi yavaşlatırsa bile yakınlaşma mutlaka tamamlansın
  setTimeout(() => { if (!svg._kullaniciOynatti) vbAyarla(svg, f, hedef); }, sure + 80);
}

// ---------- görseli kaydırma / yakınlaştırma ----------
// Fare tekerleği: yakınlaştır/uzaklaştır · Sürükle: kaydır · Çift tıkla: tüm görsel
function vbAl(svg) { return svg.getAttribute("viewBox").split(" ").map(Number); }
function vbAyarla(svg, f, [x, y, w, h]) {
  w = Math.min(w, f.en); h = Math.min(h, f.boy);
  x = Math.min(Math.max(x, 0), f.en - w);
  y = Math.min(Math.max(y, 0), f.boy - h);
  svg.setAttribute("viewBox", [x, y, w, h].join(" "));
  svg.classList.toggle("buyuk", w < f.en - 1);
}
// Bir ekran noktasını sabit tutarak görünümü k oranında büyüt/küçült (k<1 yakınlaştırır)
function noktadanOlcekle(svg, f, vb, cx, cy, k) {
  const [x, y, w, h] = vb;
  const yeniW = Math.min(Math.max(w * k, f.en / 5), f.en);
  k = yeniW / w;
  const p = new DOMPoint(cx, cy).matrixTransform(svg.getScreenCTM().inverse());
  return [p.x - (p.x - x) * k, p.y - (p.y - y) * k, w * k, h * k];
}
function birimOlcek(svg, w, h) {  // ekran pikseli başına görsel birimi
  const r = svg.getBoundingClientRect();
  return Math.min(r.width / w, r.height / h);
}
// Fare: tekerlek yakınlaştırır, sürükleme kaydırır. Dokunmatik (iPad): tek parmak kaydırır,
// iki parmak sıkıştırarak yakınlaştırır. Çift tık / çift dokunuş tüm görsele döner.
function kaydirmaEkle(svg, f) {
  const parmaklar = new Map();
  let surukle = null, sikistir = null, sonDokunus = 0;
  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    svg._kullaniciOynatti = true;
    vbAyarla(svg, f, noktadanOlcekle(svg, f, vbAl(svg), e.clientX, e.clientY, e.deltaY < 0 ? 1 / 1.15 : 1.15));
  }, { passive: false });
  svg.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    parmaklar.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (parmaklar.size === 2) {
      const [a, b] = [...parmaklar.values()];
      sikistir = { mesafe: Math.hypot(a.x - b.x, a.y - b.y), ox: (a.x + b.x) / 2, oy: (a.y + b.y) / 2, vb: vbAl(svg) };
      surukle = null;
      svg._kullaniciOynatti = true;
    } else if (parmaklar.size === 1) {
      surukle = { cx: e.clientX, cy: e.clientY, vb: vbAl(svg), oynadi: false };
    }
  });
  svg.addEventListener("pointermove", (e) => {
    if (!parmaklar.has(e.pointerId)) return;
    parmaklar.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (sikistir && parmaklar.size >= 2) {
      const [a, b] = [...parmaklar.values()];
      const mesafe = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const ox = (a.x + b.x) / 2, oy = (a.y + b.y) / 2;
      let [x, y, w, h] = noktadanOlcekle(svg, f, sikistir.vb, sikistir.ox, sikistir.oy, sikistir.mesafe / mesafe);
      const s = birimOlcek(svg, w, h);
      vbAyarla(svg, f, [x - (ox - sikistir.ox) / s, y - (oy - sikistir.oy) / s, w, h]);
      if (svg._suruklendi !== true) { svg._suruklendi = true; }
      return;
    }
    if (!surukle) return;
    const dx = e.clientX - surukle.cx, dy = e.clientY - surukle.cy;
    if (!surukle.oynadi && Math.hypot(dx, dy) < 4) return;
    if (!surukle.oynadi) { surukle.oynadi = true; svg.setPointerCapture?.(e.pointerId); svg.classList.add("tutuldu"); }
    svg._kullaniciOynatti = true;
    const [x, y, w, h] = surukle.vb;
    const s = birimOlcek(svg, w, h);
    vbAyarla(svg, f, [x - dx / s, y - dy / s, w, h]);
  });
  const birak = (e) => {
    parmaklar.delete(e.pointerId);
    if (surukle && surukle.oynadi) { svg._suruklendi = true; }
    if (svg._suruklendi) setTimeout(() => (svg._suruklendi = false), 0);
    if (parmaklar.size < 2) sikistir = null;
    if (parmaklar.size === 1) {  // sıkıştırmadan tek parmağa geçince kaydırmaya devam
      const [p] = [...parmaklar.values()];
      surukle = { cx: p.x, cy: p.y, vb: vbAl(svg), oynadi: true };
    } else if (!parmaklar.size) {
      surukle = null;
      svg.classList.remove("tutuldu");
    }
    // dokunmatikte çift dokunuş: tüm görsel
    if (e.pointerType === "touch" && e.type === "pointerup" && !svg._suruklendi) {
      const simdi = Date.now();
      if (simdi - sonDokunus < 300) { svg._kullaniciOynatti = true; vbAyarla(svg, f, [0, 0, f.en, f.boy]); }
      sonDokunus = simdi;
    }
  };
  svg.addEventListener("pointerup", birak);
  svg.addEventListener("pointercancel", birak);
  svg.addEventListener("dblclick", () => { svg._kullaniciOynatti = true; vbAyarla(svg, f, [0, 0, f.en, f.boy]); });
}

// Etiket kutuları, yazının dışında az boşluk kalacak şekilde biraz içeri alınır
const KUCULT = 4;

// Gizli etiket varsa yazıları silinmiş görsel kullanılır (kaynak/yazisiz_hazirla.py üretir);
// açık olması gereken etiketler asıl görselden kesilip üstüne konur. Beyaz örtü kutusu yok.
const yazisizGorsel = (f) => f.gorsel.replace(/\.jpg$/i, "_yazisiz.jpg");
let klipSayac = 0;
function yaziyiGoster(svg, f, [x, y, w, h], ebeveyn = svg) {
  const id = "klip" + (++klipSayac);
  const defs = svg.querySelector("defs") || el("defs", {}, svg);
  el("rect", { x: x - 4, y: y - 4, width: w + 8, height: h + 8 }, el("clipPath", { id }, defs));
  el("image", { href: f.gorsel, x: 0, y: 0, width: f.en, height: f.boy, "clip-path": `url(#${id})` }, ebeveyn);
}
function figuruCiz(f, ayar) {
  const sahne = $("sahne");
  sahne.innerHTML = "";
  const kutu = document.createElement("div");
  kutu.className = "figur";
  kutu.innerHTML = `<h2>${f.baslik} <span>· ${f.kaynak}</span>
    <small class="ipucu-gorsel">tekerlek: yakınlaştır · sürükle: kaydır · çift tık: tüm görsel</small></h2>`;
  const svg = el("svg", { viewBox: `0 0 ${f.en} ${f.boy}`, preserveAspectRatio: "xMidYMid meet" });
  const gizliVar = f.etiketler.some((e, i) => ayar.gizle(e, i));
  el("image", { href: gizliVar ? yazisizGorsel(f) : f.gorsel, x: 0, y: 0, width: f.en, height: f.boy }, svg);
  kaydirmaEkle(svg, f);
  if (ayar.soru !== undefined && $("yakinlastir").checked) {
    yakinlastir(svg, f, f.etiketler[ayar.soru].kutu, !ayar.acik);
  }
  f.etiketler.forEach((e, i) => {
    let [x, y, w, h] = e.kutu;
    const k = Math.min(KUCULT, w / 4, h / 4);
    x += k; y += k; w -= 2 * k; h -= 2 * k;
    const soru = ayar.soru === i;
    const gizli = ayar.gizle(e, i);
    if (soru) {
      if (ayar.acik) yaziyiGoster(svg, f, e.kutu);
      el("rect", { x, y, width: w, height: h, rx: 5, class: ayar.acik ? "soru-kutu acik" : "soru-kutu" }, svg);
      if (!ayar.acik) {
        const t = el("text", { x: x + w / 2, y: y + h / 2, class: "soru-isareti",
                               "font-size": Math.max(Math.min(h * 0.8, 34), 14) }, svg);
        t.textContent = "?";
      }
    } else if (gizli) {
      if (ayar.tikla) {  // görünmez tıklama alanı; üstüne gelince ince çerçeve belirir
        const r = el("rect", { x, y, width: w, height: h, rx: 4, class: "ortu" }, svg);
        r.onclick = () => { if (!svg._suruklendi) ayar.tikla(e, i); };
      }
    } else {
      if (gizliVar) yaziyiGoster(svg, f, e.kutu);
      if (e.s === seciliYapi) el("rect", { x, y, width: w, height: h, rx: 6, class: "vurgu" }, svg);
    }
  });
  kutu.appendChild(svg);
  sahne.appendChild(kutu);
}

// ---------- inceleme ----------
function figurDugmeleri() {
  const d = $("figurler");
  d.innerHTML = "";
  kemik.figurler.forEach((f, i) => {
    const b = document.createElement("button");
    b.textContent = f.baslik;
    b.className = i === figurNo ? "aktif" : "";
    b.onclick = () => { figurNo = i; acilanlar.clear(); figurDugmeleri(); inceleCiz(); };
    d.appendChild(b);
  });
}
function inceleCiz() {
  const f = kemik.figurler[figurNo];
  const gizle = $("etiketGizle").checked;
  figuruCiz(f, {
    gizle: (e, i) => gizle && !acilanlar.has(i),
    tikla: (e, i) => { acilanlar.add(i); seciliYapi = e.s; listeyiDoldur(); inceleCiz(); },
  });
}
function listeyiDoldur() {
  const ul = $("yapiListe");
  ul.innerHTML = "";
  const f = kemik.figurler[figurNo];
  for (const s of kemik.yapilar) {
    const li = document.createElement("li");
    const buradaVar = f.etiketler.some((e) => e.s === s.id);
    li.innerHTML = `<i>${s.latin}</i><small>${s.tr}${buradaVar ? "" : " · bu görselde yok"}</small>`;
    if (!buradaVar) li.classList.add("yok");
    if (s.id === seciliYapi) li.classList.add("secili");
    li.onclick = () => {
      seciliYapi = seciliYapi === s.id ? null : s.id;
      if (seciliYapi && !buradaVar) {
        const j = kemik.figurler.findIndex((f) => f.etiketler.some((e) => e.s === s.id));
        if (j >= 0) { figurNo = j; acilanlar.clear(); figurDugmeleri(); }
      }
      listeyiDoldur(); inceleCiz();
    };
    ul.appendChild(li);
  }
}

// ---------- test ----------
// yanlış cevaplanan sorular "tekrarlar"a alınır; ana sorular bitince karıştırılıp yeniden sorulur.
// Her kapsam (seçili kemik / bölge / tüm kemikler) için test durumu ayrı saklanır (testKayit): mod, kemik
// ya da kapsam değişip geri dönülünce test kaldığı yerden sürer. Yalnız "Testi baştan başlat" sıfırlar.
let t = null;  // etkin test: { kuyruk, tekrarlar, tur, dogru, yanlis, simdiki, cevaplandi }
const testKayit = new Map();

function karistir(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function kapsamKemikleri(kapsam) {
  return kemikler.filter((k) =>
    kapsam === "hepsi" || (kapsam === "bolge" ? k.bolge === kemik.bolge : k === kemik));
}
function kapsamAnahtari(kapsam) {
  return kapsam === "hepsi" ? "hepsi" : kapsam === "bolge" ? "bolge:" + kemik.bolge : "kemik:" + kemik.id;
}
// Testi baştan başlatır (bu kapsamın kayıtlı durumu silinir)
function testiBaslat() {
  const kapsam = $("kapsam").value;
  t = { kuyruk: karistir(kapsamKemikleri(kapsam).flatMap((k) =>
          k.figurler.flatMap((f, fi) => f.etiketler.map((e, ei) => ({ k, fi, ei, s: e.s }))))),
        tekrarlar: [], tur: 1, dogru: 0, yanlis: 0, simdiki: null, cevaplandi: false };
  testKayit.set(kapsamAnahtari(kapsam), t);
  soruSor();
}
// Bu kapsamda yarım kalmış test varsa kaldığı sorudan sürdürür, yoksa yenisini başlatır
function testeDevam() {
  t = testKayit.get(kapsamAnahtari($("kapsam").value));
  if (!t) return testiBaslat();
  if (t.simdiki && !t.cevaplandi) soruyuGoster(); else soruSor();
}
// Skor kartı: doğru / yanlış / kalan çipleri ve ilerleme çubuğu
function skorKartiYaz(el, tur, d, y, kalan, tekrar) {
  const cevaplanan = d + y, toplam = cevaplanan + kalan + tekrar;
  const yuzde = toplam ? Math.round((100 * cevaplanan) / toplam) : 0;
  el.innerHTML =
    (tur > 1 ? `<div class="tekrar-not">Yanlışları tekrar · ${tur - 1}. tekrar</div>` : "") +
    `<div class="cipler"><span class="cip c-dogru" title="Doğru">✓ ${d}</span>` +
    `<span class="cip c-yanlis" title="Yanlış">✗ ${y}</span>` +
    `<span class="cip" title="Bu turda kalan soru">Kalan ${kalan}</span>` +
    (tekrar ? `<span class="cip" title="Sona kalan yanlış">↻ ${tekrar}</span>` : "") + `</div>` +
    `<div class="ilerleme" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${yuzde}"><span style="width:${yuzde}%"></span></div>`;
}
function skoruYaz() {
  skorKartiYaz($("skor"), t.tur, t.dogru, t.yanlis, t.kuyruk.length, t.tekrarlar.length);
}
function testCiz(acik) {
  figuruCiz(t.simdiki.k.figurler[t.simdiki.fi], { soru: t.simdiki.ei, acik, gizle: () => true });
}
function soruSor() {
  if (!t.kuyruk.length && t.tekrarlar.length) {  // ana sorular bitti: yanlışlar sırayla tekrar
    t.kuyruk = karistir(t.tekrarlar);
    t.tekrarlar = [];
    t.tur++;
  }
  t.simdiki = t.kuyruk.length ? t.kuyruk.shift() : null;
  t.cevaplandi = false;
  soruyuGoster();
}
function soruyuGoster() {
  $("sonuc").hidden = true;
  $("sonraki").hidden = true;
  $("cevap").value = "";
  $("cevap").disabled = false;
  if (!t.simdiki) {
    $("soruMetni").textContent = "Test bitti! Bütün soruları doğru cevapladın.";
    $("cevapForm").hidden = true;
    skoruYaz();
    $("sahne").innerHTML = "";
    return;
  }
  $("cevapForm").hidden = false;
  const s = t.simdiki;
  $("soruMetni").innerHTML = `<span class="soru-kemik">${s.k.latin} (${s.k.tr})</span><br>Turuncu kutudaki etiketin Latince adı nedir?`;
  skoruYaz();
  testCiz(false);
  $("cevap").focus();
}
function kontrolEt(e) {
  e.preventDefault();
  if (!t || t.cevaplandi || !t.simdiki) return;
  const simdiki = t.simdiki;
  const y = yapi(simdiki.s, simdiki.k);
  const ek = simdiki.k.figurler[simdiki.fi].etiketler[simdiki.ei].ek || [];
  const yazilan = $("cevap").value;
  const { ok, tam } = dogruMu(yazilan, y, ek);
  t.cevaplandi = true;
  if (ok) t.dogru++;
  else { t.yanlis++; t.tekrarlar.push(simdiki); }
  istatistikEkle(simdiki.k, "yaz", ok);
  const r = $("sonuc");
  r.className = ok ? "dogru" : "yanlis";
  r.innerHTML = `<b class="baslik">${ok ? "✓ Doğru" : "✗ Yanlış – diğer sorular bitince tekrar sorulacak"}</b>
    ${ok && tam ? "" : `${ok ? "Küçük bir farkla doğru sayıldı. Senin yazdığın" : "Senin cevabın"}: <i></i><br>`}
    <span class="latin">${y.latin}</span> <span class="tr">– ${y.tr}</span>
    ${ek.length ? `<br><small>Bu etikette ayrıca doğru sayılan: <i>${ek.join("; ")}</i></small>` : ""}
    <p>${y.info}</p>`;
  if (!(ok && tam)) r.querySelector("i").textContent = yazilan || "(boş)";
  r.hidden = false;
  $("cevap").disabled = true;
  $("sonraki").hidden = false;
  $("sonraki").focus();
  skoruYaz();
  testCiz(true);
}

// ---------- bağlantılar ----------
function modDegistir(yeni) {
  mod = yeni;
  $("modIncele").classList.toggle("aktif", mod === "incele");
  $("modTest").classList.toggle("aktif", mod === "test");
  $("modBul").classList.toggle("aktif", mod === "bul");
  $("incelePanel").hidden = mod !== "incele";
  $("testPanel").hidden = mod !== "test";
  $("bulPanel").hidden = mod !== "bul";
  $("figurler").hidden = mod !== "incele";
  clearTimeout(bulBekleyen); bulBekleyen = null;
  if (mod === "test") testeDevam();
  else if (mod === "bul") bulaDevam();
  else { figurDugmeleri(); listeyiDoldur(); inceleCiz(); }
}

// ---------- "Yerini bul": Latince ad verilir, kemik üzerinde yerine dokunulur ----------
// Hazırlanmış figürlerde her yapının görsel üzerinde kapladığı alan veride "bolgeler" olarak durur
// (kaynak/bolge_bul.py). Dokunuş sorulan yapının bölgesindeyse doğrudur; sınırın hemen dışı
// (BUL_SINIR_PAYI) da kabul edilir. İç içe yapılarda (ör. caput içindeki fovea) içteki yapıya
// dokunmak yanlıştır; yalnız "kapsar" ile parçalarından oluştuğu belirtilen yapılarda
// (ör. linea aspera = iki labium) parçaya dokunmak da doğrudur.
// Bölgesi henüz hazırlanmamış figürlerde eski yöntem kullanılır: etiketin gösterdiği noktaya uzaklık.
// İki deneme hakkı var; ikincisi de yanlışsa doğru yer gösterilir, soru sona bırakılır.
// Test durumu her kapsam için ayrı saklanır (bulKayit); mod ya da kemik değişip dönülünce kaldığı yerden sürer.
let bul = null;
const bulKayit = new Map();
// Tek tık, çift tık olmadığı anlaşılınca (CIFT_TIK_MS sonra) değerlendirilir: çift tık / çift dokunuş
// görünümü sıfırlar ve deneme sayılmaz.
const CIFT_TIK_MS = 300;
let bulBekleyen = null;
// Bölge sınırının dışında doğru sayılan pay (görselin uzun kenarına oranla; parmak ucu kadar)
const BUL_SINIR_PAYI = 0.01;
// Eski yöntem (bölgesi olmayan figürler): sorulan yapının noktasına BUL_TOLERANS kadar yakın her
// dokunuş doğru sayılır; tek koşul, başka bir yapının noktasına belirgin şekilde (BUL_PAY'dan fazla)
// daha yakın olmaması.
const BUL_TOLERANS = 0.08;
const BUL_PAY = 0.03;

// ---- çokgen yardımcıları (görsel koordinatı) ----
function cokgenIcinde(c, x, y) {
  let ic = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const [xi, yi] = c[i], [xj, yj] = c[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ic = !ic;
  }
  return ic;
}
function cokgenUzaklik(c, x, y) {  // içindeyse 0
  if (cokgenIcinde(c, x, y)) return 0;
  let en = Infinity;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const [ax, ay] = c[j], [bx, by] = c[i], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    en = Math.min(en, Math.hypot(ax + t * dx - x, ay + t * dy - y));
  }
  return en;
}
function cokgenAlan(c) {
  let a = 0;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) a += c[j][0] * c[i][1] - c[i][0] * c[j][1];
  return Math.abs(a / 2);
}
// Dokunuşu bölgelere göre değerlendirir: { dogru, neresi (dokunulan yapının id'si ya da null) }
function bolgeyleDegerlendir(f, sid, x, y) {
  const L = Math.max(f.en, f.boy), pay = BUL_SINIR_PAYI * L;
  const parcalar = (f.kapsar && f.kapsar[sid]) || [];
  // sorulan yapının (ve "kapsar" ile parçalarının) dokunuşa en yakın çokgeni
  let sor = null;
  for (const c of [sid, ...parcalar].flatMap(s => f.bolgeler[s] || [])) {
    const d = cokgenUzaklik(c, x, y);
    if (!sor || d < sor.d) sor = { d, c };
  }
  // dokunuş sorulan yapının içindeyse, dokunuşu içeren çokgeninin alanı (iç içe yapıları ayırmak için)
  let sorAlan = 0;
  if (sor && sor.d === 0)
    for (const c of f.bolgeler[sid] || []) if (cokgenIcinde(c, x, y)) sorAlan = Math.max(sorAlan, cokgenAlan(c));
  // dokunulan yer: dokunuşu içeren en küçük bölge; yoksa paya kadar yakın olan en yakın bölge
  let ic = null, yakin = null, engel = false;
  for (const [s, cs] of Object.entries(f.bolgeler))
    for (const c of cs) {
      const d = cokgenUzaklik(c, x, y);
      if (d === 0) {
        const alan = cokgenAlan(c);
        if (!ic || alan < ic.alan) ic = { s, alan };
        // başka bir yapının içine dokunulduysa yanlıştır (ör. caput sorulup içindeki fovea'ya dokunmak).
        // Engel olmayanlar: sorulan yapının kendi parçaları, sorulan yapıyı içine alan büyük yapı
        // (ör. fovea sorulduğunda caput; çokgenlerde iç yapının yeri dış yapıda da dolu durur).
        if (s !== sid && !parcalar.includes(s) && !((f.icerir && f.icerir[s]) || []).includes(sid) &&
            !(sorAlan && alan > sorAlan)) engel = true;
      } else if (d <= pay && (!yakin || d < yakin.d)) yakin = { s, d };
    }
  const dogru = !!sor && sor.d <= pay && !engel;
  return { dogru, neresi: ic ? ic.s : yakin ? yakin.s : null };
}

function bulSorulari(k) {
  // her figürde her yapı bir kez sorulur (aynı yapının birden çok etiketi varsa hepsi doğru sayılır)
  const sorular = [];
  k.figurler.forEach((f, fi) => {
    const gorulen = new Set();
    for (const e of f.etiketler) {
      const yeri = (f.bolgeler && f.bolgeler[e.s]) || e.hedef;
      if (!yeri || !yeri.length || gorulen.has(e.s)) continue;
      gorulen.add(e.s);
      sorular.push({ k, fi, s: e.s });
    }
  });
  return sorular;
}
function bulNotYaz(kapsam) {
  const secilen = kapsamKemikleri(kapsam);
  const hazir = secilen.filter((k) => bulSorulari(k).length).map((k) => k.latin);
  const eksik = secilen.filter((k) => !bulSorulari(k).length).map((k) => k.latin);
  $("bulNot").textContent = eksik.length
    ? `Şimdilik yalnız şu kemiklerin noktaları hazır: ${hazir.join(", ") || "yok"}.` : "";
}
// Testi baştan başlatır (bu kapsamın kayıtlı durumu silinir)
function bulBaslat() {
  const kapsam = $("bulKapsam").value;
  bul = { kuyruk: karistir(kapsamKemikleri(kapsam).flatMap(bulSorulari)), tekrarlar: [], tur: 1,
          dogru: 0, yanlis: 0, simdiki: null, hak: 2, bitti: false, svg: null, isaretler: null };
  bulKayit.set(kapsamAnahtari(kapsam), bul);
  bulNotYaz(kapsam);
  bulSor();
}
// Bu kapsamda yarım kalmış test varsa kaldığı sorudan sürdürür, yoksa yenisini başlatır
function bulaDevam() {
  const kapsam = $("bulKapsam").value;
  bul = bulKayit.get(kapsamAnahtari(kapsam));
  if (!bul) return bulBaslat();
  bulNotYaz(kapsam);
  if (bul.simdiki && !bul.bitti) bulSoruyuGoster(); else bulSor();
}
function bulSkorYaz() {
  skorKartiYaz($("bulSkor"), bul.tur, bul.dogru, bul.yanlis, bul.kuyruk.length, bul.tekrarlar.length);
}
function bulSor() {
  if (!bul.kuyruk.length && bul.tekrarlar.length) {
    bul.kuyruk = karistir(bul.tekrarlar); bul.tekrarlar = []; bul.tur++;
  }
  bul.simdiki = bul.kuyruk.length ? bul.kuyruk.shift() : null;
  bul.hak = 2; bul.bitti = false;
  bulSoruyuGoster();
}
function bulSoruyuGoster() {
  clearTimeout(bulBekleyen); bulBekleyen = null;
  $("bulSonuc").hidden = true;
  $("bulSonraki").hidden = true;
  if (!bul.simdiki) {
    $("bulSoru").innerHTML = "<b>Test bitti!</b> Bütün yapıları buldun.";
    $("bulHak").textContent = "";
    $("sahne").innerHTML = "";
    bulSkorYaz();
    return;
  }
  const y = yapi(bul.simdiki.s, bul.simdiki.k);
  $("bulSoru").innerHTML = `<span class="soru-kemik">${bul.simdiki.k.latin} (${bul.simdiki.k.tr})</span>
    <p class="bul-ad">Bul: <i>${y.latin}</i></p>`;
  $("bulHak").textContent = bul.hak === 2
    ? "Kemik üzerinde bu yapının yerine dokun. 2 deneme hakkın var."
    : "Kemik üzerinde bu yapının yerine dokun. 1 hakkın kaldı.";
  bulSkorYaz();
  const f = bul.simdiki.k.figurler[bul.simdiki.fi];
  figuruCiz(f, { gizle: () => true });
  bul.svg = document.querySelector("#sahne svg");
  bul.isaretler = el("g", { class: "bul-isaretler" }, bul.svg);
  bul.svg.addEventListener("click", bulTik);
}
function bulTik(ev) {
  if (!bul.simdiki || bul.bitti || bul.svg._suruklendi) return;
  // çift tıkın ikinci tıkı: bekleyen dokunuş iptal edilir, görünüm sıfırlanır (dblclick / çift dokunuş)
  if (bulBekleyen || ev.detail > 1) { clearTimeout(bulBekleyen); bulBekleyen = null; return; }
  const svg = bul.svg, durum = bul, soru = bul.simdiki;
  const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(svg.getScreenCTM().inverse());
  bulBekleyen = setTimeout(() => {
    bulBekleyen = null;
    if (bul === durum && bul.simdiki === soru && !bul.bitti && mod === "bul") bulDokun(p);
  }, CIFT_TIK_MS);
}
function bulDokun(p) {
  const f = bul.simdiki.k.figurler[bul.simdiki.fi];
  const { dogru, neresi: nid } = f.bolgeler
    ? bolgeyleDegerlendir(f, bul.simdiki.s, p.x, p.y)
    : noktayaGoreDegerlendir(f, bul.simdiki.s, p.x, p.y);
  const isaretR = Math.max(f.en, f.boy) * 0.012;
  el("circle", { cx: p.x, cy: p.y, r: isaretR, class: dogru ? "dokunus dogru" : "dokunus yanlis" }, bul.isaretler);
  const neresi = nid ? yapi(nid, bul.simdiki.k).latin : null;
  if (dogru) return bulBitir(true);
  bul.hak--;
  if (bul.hak > 0) {
    $("bulHak").innerHTML = `✗ Yanlış${neresi ? ` – dokunduğun yer: <i>${neresi}</i>` : ""}. 1 hakkın kaldı.`;
    return;
  }
  bulBitir(false, neresi);
}
// Eski yöntem: dokunulan yere en yakın etiket noktası sorulan yapınınsa ve yeterince yakınsa doğru
function noktayaGoreDegerlendir(f, sid, x, y) {
  const L = Math.max(f.en, f.boy), r = BUL_TOLERANS * L;
  let enYakin = null, soruya = Infinity, digerine = Infinity;
  for (const e of f.etiketler)
    for (const [hx, hy] of e.hedef || []) {
      const d = Math.hypot(hx - x, hy - y);
      if (!enYakin || d < enYakin.d) enYakin = { d, s: e.s };
      if (e.s === sid) soruya = Math.min(soruya, d);
      else digerine = Math.min(digerine, d);
    }
  return {
    dogru: soruya <= r && soruya <= digerine + BUL_PAY * L,
    neresi: enYakin && enYakin.d <= r ? enYakin.s : null,
  };
}
function bulBitir(dogru, neresi) {
  bul.bitti = true;
  const s = bul.simdiki, f = s.k.figurler[s.fi], y = yapi(s.s, s.k);
  if (dogru) bul.dogru++; else { bul.yanlis++; bul.tekrarlar.push(s); }
  // analiz için yalnız ilk dokunuşta bulunan yapı doğru sayılır
  istatistikEkle(s.k, "bul", dogru && bul.hak === 2);
  // doğru yer(ler)i ve etiket kutusunu göster
  const L = Math.max(f.en, f.boy), isaretR = L * 0.016;
  const bolgeli = !!f.bolgeler;
  for (const c of (bolgeli && f.bolgeler[s.s]) || [])
    el("polygon", { points: c.map((q) => q.join(",")).join(" "), class: "bolge-goster" }, bul.isaretler);
  f.etiketler.forEach((e) => {
    if (e.s !== s.s) return;
    if (!bolgeli) for (const [hx, hy] of e.hedef || []) {
      el("circle", { cx: hx, cy: hy, r: BUL_TOLERANS * L, class: "kabul-alani" }, bul.isaretler);
      el("circle", { cx: hx, cy: hy, r: isaretR, class: "hedef-goster" }, bul.isaretler);
    }
    yaziyiGoster(bul.svg, f, e.kutu, bul.isaretler);
    let [x, yy, w, h] = e.kutu;
    const k = Math.min(KUCULT, w / 4, h / 4);
    el("rect", { x: x + k, y: yy + k, width: w - 2 * k, height: h - 2 * k, rx: 4, class: "acilan-kutu" }, bul.isaretler);
  });
  $("bulHak").textContent = "";
  const r = $("bulSonuc");
  r.className = dogru ? "dogru" : "yanlis";
  r.innerHTML = `<b class="baslik">${dogru ? "✓ Doğru" : "✗ İki deneme de yanlış – diğer sorular bitince tekrar sorulacak"}</b>
    ${!dogru && neresi ? `Son dokunduğun yer: <i>${neresi}</i><br>` : ""}
    <span class="latin">${y.latin}</span> <span class="tr">– ${y.tr}</span><p>${y.info}</p>
    <small>${bolgeli ? "Yapının kapladığı alan yeşille gösterildi" : "Doğru yer yeşil halkayla, doğru sayılan alan kesik çizgili daireyle gösterildi"}; etiketi görselde açıldı.</small>`;
  r.hidden = false;
  $("bulSonraki").hidden = false;
  $("bulSonraki").focus();
  bulSkorYaz();
}
$("modBul").onclick = () => modDegistir("bul");
$("bulKapsam").onchange = bulaDevam;
$("bulSonraki").onclick = bulSor;
$("bulYeni").onclick = bulBaslat;

// ---------- kemik analizi: her kemik için son 30 cevabın doğru oranı ----------
// Kayıt: { kemikId: { yaz: "1011…", bul: "0110…" } } — en eski solda, en yeni sağda, en çok 30 cevap.
// Masaüstünde tarayıcı depolamasında, iPad sayfasında ayrıca kullanıcının kendi (özel) db kaydında durur.
const IST_ANAHTAR = "istatistik";
const IST_UZUNLUK = 30;
let istatistik = {};
try { istatistik = JSON.parse(ayarOku(IST_ANAHTAR) || "{}") || {}; } catch { istatistik = {}; }
const istDb = { ref: null, yaziliyor: false, bekliyor: false };

async function istatistikYukle() {
  // Yalnız claude.ai sayfasında: kullanıcıya özel kayıt (cihazlar arası, sayfa yenilense de kalır)
  if (!window.claude || typeof window.claude.use !== "function") return;
  try {
    const [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]);
    const id = db && user ? await user.id() : null;
    if (!id) return;
    istDb.ref = db.collection("data/users/" + id).doc("istatistik");
    const snap = await istDb.ref.get();
    const veri = snap.exists ? snap.data() : null;
    if (veri && veri.kemikler && typeof veri.kemikler === "object") {
      istatistik = JSON.parse(JSON.stringify(veri.kemikler));
      ayarYaz(IST_ANAHTAR, JSON.stringify(istatistik));
      kemikDugmesiniYaz();
      if (!$("kemikPencere").hidden) analizTablosunuCiz();
    } else if (Object.keys(istatistik).length) istatistikDbYaz();
  } catch { istDb.ref = null; }
}
async function istatistikDbYaz() {
  if (!istDb.ref) return;
  if (istDb.yaziliyor) { istDb.bekliyor = true; return; }  // aynı belgeye tek seferde bir yazma
  istDb.yaziliyor = true;
  try { await istDb.ref.set({ kemikler: istatistik }); } catch { /* yerel kayıt yeterli */ }
  istDb.yaziliyor = false;
  if (istDb.bekliyor) { istDb.bekliyor = false; istatistikDbYaz(); }
}
function istatistikKaydet() {
  ayarYaz(IST_ANAHTAR, JSON.stringify(istatistik));
  istatistikDbYaz();
}
function istatistikEkle(k, tur, dogru) {
  const kayit = istatistik[k.id] || (istatistik[k.id] = { yaz: "", bul: "" });
  kayit[tur] = ((kayit[tur] || "") + (dogru ? "1" : "0")).slice(-IST_UZUNLUK);
  istatistikKaydet();
  kemikDugmesiniYaz();
}
function oran(k, tur) {  // { yuzde, sayi } ya da cevap yoksa null
  const d = ((istatistik[k.id] || {})[tur]) || "";
  if (!d.length) return null;
  const bir = d.split("").filter((c) => c === "1").length;
  return { yuzde: Math.round((100 * bir) / d.length), sayi: d.length };
}
// kırmızı → turuncu → sarı → yeşil → mor (20'şer puanlık eşit adımlar)
function renkSinifi(yuzde) {
  return yuzde < 20 ? "r-kirmizi" : yuzde < 40 ? "r-turuncu" : yuzde < 60 ? "r-sari" : yuzde < 80 ? "r-yesil" : "r-mor";
}
function oranKutusu(k, tur, kucuk) {
  const o = oran(k, tur);
  const s = document.createElement("span");
  s.className = "oran " + (o ? renkSinifi(o.yuzde) : "r-yok") + (kucuk ? " kucuk" : "");
  s.textContent = o ? `%${o.yuzde}` : "—";
  s.title = o ? `Son ${o.sayi} cevapta doğru oranı: %${o.yuzde}` : "Henüz cevap yok";
  return s;
}
function kemikDugmesiniYaz() {
  const b = $("kemikDugme");
  b.textContent = "";
  const ad = document.createElement("span");
  ad.className = "kd-ad";
  ad.textContent = `${kemik.latin} (${kemik.tr})`;
  b.append(ad, oranKutusu(kemik, "yaz", true), oranKutusu(kemik, "bul", true));
  const ok = document.createElement("span");
  ok.className = "kd-ok"; ok.textContent = "▾";
  b.appendChild(ok);
  b.title = "Kemik seç · renkli kutular: Adını yaz ve Yerini bul doğru oranı (son 30 cevap)";
}
function analizTablosunuCiz() {
  const govde = $("analizGovde");
  govde.textContent = "";
  let bolge = null;
  for (const k of kemikler) {
    if (k.bolge !== bolge) {
      bolge = k.bolge;
      const tr = document.createElement("tr");
      tr.className = "bolge-satir";
      const th = document.createElement("th");
      th.colSpan = 3; th.textContent = bolge;
      tr.appendChild(th);
      govde.appendChild(tr);
    }
    const tr = document.createElement("tr");
    tr.className = "kemik-satir" + (k === kemik ? " secili" : "");
    tr.tabIndex = 0;
    const ad = document.createElement("td");
    const lt = document.createElement("span");
    lt.className = "latin"; lt.textContent = k.latin;
    const tc = document.createElement("small");
    tc.textContent = k.tr;
    ad.append(lt, tc);
    const yaz = document.createElement("td"), bul = document.createElement("td");
    for (const [td, tur] of [[yaz, "yaz"], [bul, "bul"]]) {
      td.className = "oran-hucre";
      td.appendChild(oranKutusu(k, tur));
      const o = oran(k, tur);
      if (o) { const n = document.createElement("small"); n.textContent = `${o.sayi} cevap`; td.appendChild(n); }
    }
    tr.append(ad, yaz, bul);
    tr.onclick = () => kemikSec(k);
    tr.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); kemikSec(k); } };
    govde.appendChild(tr);
  }
}
function kemikPenceresiAc() {
  analizTablosunuCiz();
  sifirlaHazir(false);
  $("kemikPencere").hidden = false;
  const secili = document.querySelector("#analizGovde tr.secili");
  if (secili) { secili.scrollIntoView({ block: "center" }); secili.focus(); }
}
function kemikPenceresiKapat() {
  $("kemikPencere").hidden = true;
  $("kemikDugme").focus();
}
function kemikSec(k) {
  kemikPenceresiKapat();
  if (k === kemik) return;
  kemik = k;
  figurNo = 0; seciliYapi = null; acilanlar.clear();
  kemikDugmesiniYaz();
  modDegistir(mod);
}
// Sıfırlama iki basışla: ilk basış onay ister
let sifirlaZaman = null;
function sifirlaHazir(hazir) {
  clearTimeout(sifirlaZaman);
  $("istSifirla").textContent = hazir ? "Emin misin? Silmek için tekrar bas" : "İstatistikleri sıfırla";
  $("istSifirla").classList.toggle("uyari", hazir);
  if (hazir) sifirlaZaman = setTimeout(() => sifirlaHazir(false), 4000);
}
$("istSifirla").onclick = () => {
  if (!$("istSifirla").classList.contains("uyari")) return sifirlaHazir(true);
  istatistik = {};
  istatistikKaydet();
  sifirlaHazir(false);
  kemikDugmesiniYaz();
  analizTablosunuCiz();
};
$("kemikDugme").onclick = kemikPenceresiAc;
$("pencereKapat").onclick = kemikPenceresiKapat;
$("kemikPencere").onclick = (e) => { if (e.target === $("kemikPencere")) kemikPenceresiKapat(); };
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("kemikPencere").hidden) kemikPenceresiKapat();
});
$("kapsam").onchange = testeDevam;
// Tema: seçim yapılmadıysa cihazın açık/koyu ayarı izlenir; düğme açık seçim yapar ve hatırlanır.
const sistemKoyu = window.matchMedia("(prefers-color-scheme: dark)");
function koyuMu() {
  const t = document.documentElement.getAttribute("data-theme");
  return t ? t === "dark" : sistemKoyu.matches;
}
function temaDugmesiniYaz() {
  const koyu = koyuMu();
  $("temaDugme").textContent = koyu ? "☀" : "☾";
  $("temaDugme").title = koyu ? "Açık temaya geç" : "Koyu temaya geç";
  $("temaDugme").setAttribute("aria-label", $("temaDugme").title);
}
const kayitliTema = ayarOku("tema");
if (kayitliTema === "koyu") document.documentElement.setAttribute("data-theme", "dark");
if (kayitliTema === "acik") document.documentElement.setAttribute("data-theme", "light");
temaDugmesiniYaz();
sistemKoyu.addEventListener?.("change", temaDugmesiniYaz);
$("temaDugme").onclick = () => {
  const koyu = !koyuMu();
  document.documentElement.setAttribute("data-theme", koyu ? "dark" : "light");
  ayarYaz("tema", koyu ? "koyu" : "acik");
  temaDugmesiniYaz();
};
$("yakinlastir").checked = ayarOku("yakinlastir") !== "hayir";
$("yakinlastir").onchange = () => {
  ayarYaz("yakinlastir", $("yakinlastir").checked ? "evet" : "hayir");
  if (mod === "test" && t && t.simdiki) testCiz(t.cevaplandi);
};

$("modIncele").onclick = () => modDegistir("incele");
$("modTest").onclick = () => modDegistir("test");
$("etiketGizle").onchange = () => { acilanlar.clear(); inceleCiz(); };
$("cevapForm").onsubmit = kontrolEt;
$("sonraki").onclick = soruSor;
$("yeniTest").onclick = testiBaslat;

async function baslat() {
  if (!kemikler.length) {
    try {
      kemikler = await (await fetch("veri/kemikler.json")).json();
    } catch {
      $("sahne").textContent = "Kemik verisi yüklenemedi. Sayfayı yenilemeyi dene.";
      return;
    }
  }
  kemik = kemikler[0];
  kemikDugmesiniYaz();
  istatistikYukle();
  modDegistir("incele");
}
baslat();
