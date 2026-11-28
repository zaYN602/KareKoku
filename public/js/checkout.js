// --- ÖDEME EKRANI (CHECKOUT + SANDBOX PAYMENT GATEWAY) ---
window.openCheckout = function() {
    if (!KareState.sepet || KareState.sepet.length === 0) { showToast("Sepetiniz boş, lütfen önce ürün ekleyin!", true); return; }
    if (!KareState.aktifKullanici) { showToast("Sipariş verebilmek için lütfen önce giriş yapın!", true); closeAllDrawers(); toggleLogin(); return; }

    // E-Posta Doğrulama Kontrolü (SOFT LOCK)
    if (KareState.aktifKullaniciMailOnayliMi === false || KareState.aktifKullaniciMailOnayliMi === "false") {
        closeAllDrawers();
        document.getElementById('emailVerifyOverlay').style.display = 'flex';
        if (document.getElementById('verifyCodeInput')) document.getElementById('verifyCodeInput').value = '';
        return;
    }

    // Ön yüz canlı stok kontrolü
    for (let item of KareState.sepet) {
        const p = KareState.db.find(x => String(x.id) === String(item.id));
        if (p) {
            const toplamIstenenMl = KareState.sepet
                .filter(x => String(x.id) === String(item.id))
                .reduce((toplam, x) => toplam + (x.ml * x.adet), 0);

            if (toplamIstenenMl > p.kalanStok) {
                showToast(`❌ Yetersiz Stok! Sepetinizdeki ${item.ad} miktarı (${toplamIstenenMl}ml), güncel stok miktarını (${p.kalanStok}ml) aşıyor! Lütfen sepetinizi güncelleyin.`, true);
                toggleDrawer('cartDrawer');
                return;
            }
        }
    }

    document.getElementById('adresAd').value = KareState.aktifKullanici;
    closeAllDrawers();
    document.getElementById('checkoutOverlay').style.display = 'flex';
    document.getElementById('step1-address').style.display = 'block';
    document.getElementById('step2-payment').style.display = 'none';
    if (document.getElementById('step2b-gateway')) document.getElementById('step2b-gateway').style.display = 'none';
    document.getElementById('step3-success').style.display = 'none';
};

window.closeCheckout = function() {
    document.getElementById('checkoutOverlay').style.display = 'none';
    if (document.getElementById('step2b-gateway')) document.getElementById('step2b-gateway').style.display = 'none';
    KareState.aktifOdemeOturumu = null;
    const onayBtn = document.getElementById('odemeOnayBtn');
    if (onayBtn) { onayBtn.disabled = false; onayBtn.innerText = 'GÜVENLİ ÖDEME GEÇİDİNE GİT'; }
};

window.kuponUygula = async function() {
    const kod = document.getElementById('kuponKoduInput').value.trim().toUpperCase();
    if (!kod) { showToast("Lütfen bir kupon kodu giriniz!", true); return; }

    let genelToplam = KareState.sepet.reduce((t, item) => t + (item.fiyat * item.adet), 0);
    showToast("Kupon kontrol ediliyor...", false);

    try {
        const response = await apiFetch(`${KareState.API_URL}/api/kupon`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kod: kod })
        });
        const data = await response.json();
        if (response.ok) {
            if (data.tip === 'Tutar' && genelToplam < data.deger * 2) {
                showToast(`❌ Bu kuponu kullanabilmek için sepet tutarınız en az ${data.deger * 2} TL olmalıdır!`, true);
                return;
            }

            KareState.uygulananKupon = { kod: kod, tip: data.tip, deger: data.deger };
            let mesaj = data.tip === 'Yuzde' ? `%${data.deger} İndirim` : `${data.deger} TL Nakit İndirim`;
            showToast(`✅ ${data.mesaj} (${mesaj})`);
            goToPayment();
        } else {
            KareState.uygulananKupon = null;
            showToast("❌ " + data.hata, true);
        }
    } catch (e) {
        showToast("❌ Sunucuya bağlanılamadı!", true);
    }
};

window.kuponIptal = function() {
    KareState.uygulananKupon = null;
    if (document.getElementById('kuponKoduInput')) document.getElementById('kuponKoduInput').value = '';
    showToast("Kupon iptal edildi.");
    goToPayment();
};

window.goToPayment = function() {
    const ad = document.getElementById('adresAd').value;
    const tel = document.getElementById('adresTel').value;
    const il = document.getElementById('adresIl').value;
    const ilce = document.getElementById('adresIlce').value;
    const detay = document.getElementById('adresDetay').value;

    if (!ad || !tel || tel.length < 10 || !il || !ilce || !detay) {
        showToast("Lütfen teslimat adresini eksiksiz doldurun! (Telefon en az 10 hane olmalı)", true);
        return;
    }

    let genelToplam = 0;
    let ozetHTML = `<div style="border-bottom:1px solid var(--border); padding-bottom:10px; margin-bottom:10px;">`;

    KareState.sepet.forEach(item => {
        genelToplam += item.fiyat * item.adet;
        ozetHTML += `
            <div style="display:flex; justify-content:space-between; margin-bottom:8px; color:var(--muted);">
                <span>${item.adet}x ${escapeHtml(item.ad)} (${item.ml}ml)</span>
                <span style="color:var(--text);">${formatTL(item.fiyat * item.adet)}</span>
            </div>`;
    });
    ozetHTML += `</div>`;

    let indirimMiktari = 0;
    if (KareState.uygulananKupon) {
        if (KareState.uygulananKupon.tip === 'Yuzde') {
            indirimMiktari = (genelToplam * KareState.uygulananKupon.deger) / 100;
            ozetHTML += `
            <div style="display:flex; justify-content:space-between; margin-bottom:8px; color:var(--active-theme); font-weight: 600;">
                <span>Kupon (${escapeHtml(KareState.uygulananKupon.kod)} - %${KareState.uygulananKupon.deger}): <button onclick="kuponIptal()" style="background:none; border:none; color:#ef4444; font-size:11px; cursor:pointer; text-decoration:underline; font-weight:bold;">İptal Et</button></span>
                <span>-${formatTL(indirimMiktari)}</span>
            </div>`;
        } else if (KareState.uygulananKupon.tip === 'Tutar') {
            indirimMiktari = KareState.uygulananKupon.deger;
            if (indirimMiktari > genelToplam) indirimMiktari = genelToplam;
            ozetHTML += `
            <div style="display:flex; justify-content:space-between; margin-bottom:8px; color:var(--active-theme); font-weight: 600;">
                <span>Kupon (${escapeHtml(KareState.uygulananKupon.kod)} - ${KareState.uygulananKupon.deger} TL): <button onclick="kuponIptal()" style="background:none; border:none; color:#ef4444; font-size:11px; cursor:pointer; text-decoration:underline; font-weight:bold;">İptal Et</button></span>
                <span>-${formatTL(indirimMiktari)}</span>
            </div>`;
        }
    }

    let indirimliToplam = genelToplam - indirimMiktari;
    let kargoUcreti = (indirimliToplam >= 2000) ? 0 : 95;
    let kargoYazisi = `<span style="color:var(--text);">${formatTL(95)}</span>`;

    if (kargoUcreti === 0) {
        kargoYazisi = `<span style="text-decoration:line-through; color:var(--muted); margin-right:8px;">${formatTL(95)}</span><span style="color:var(--active-theme); font-weight:bold;">0,00 ₺</span>`;
    }

    const odenecekTutar = indirimliToplam + kargoUcreti;

    ozetHTML += `
        <div style="display:flex; justify-content:space-between; margin-bottom:8px; color:var(--muted);">
            <span>Ara Toplam:</span>
            <span style="color:var(--text);">${formatTL(indirimliToplam)}</span>
        </div>
        <div style="display:flex; justify-content:space-between; margin-bottom:15px; color:var(--muted);">
            <span>Kargo Ücreti:</span>
            <div>${kargoYazisi}</div>
        </div>
        <div style="display:flex; justify-content:space-between; padding-top:10px; border-top:1px dashed var(--border); font-size:18px; font-weight:900; color:var(--active-theme);">
            <span>GENEL TOPLAM:</span>
            <span>${formatTL(odenecekTutar)}</span>
        </div>
    `;

    document.getElementById('orderSummaryBox').innerHTML = ozetHTML;
    document.getElementById('step1-address').style.display = 'none';
    document.getElementById('step2-payment').style.display = 'block';
    if (document.getElementById('step2b-gateway')) document.getElementById('step2b-gateway').style.display = 'none';
};

window.backToAddress = function() {
    document.getElementById('step2-payment').style.display = 'none';
    if (document.getElementById('step2b-gateway')) document.getElementById('step2b-gateway').style.display = 'none';
    document.getElementById('step1-address').style.display = 'block';
};

// ADIM 1: Sunucuda "Ödeme Bekliyor" siparişi ve imzalı Sandbox oturumu başlat
window.odemeYap = async function() {
    const onayOBF = document.getElementById('onayOBF');
    const onayMSS = document.getElementById('onayMSS');
    if (!onayOBF || !onayOBF.checked || !onayMSS || !onayMSS.checked) {
        showToast("Lütfen Ön Bilgilendirme Formu ve Mesafeli Satış Sözleşmesi'ni onaylayın!", true);
        return;
    }

    const onayBtn = document.getElementById('odemeOnayBtn');
    onayBtn.disabled = true;
    onayBtn.innerText = "ÖDEME OTURUMU BAŞLATILIYOR...";

    const tel = document.getElementById('adresTel').value;
    const il = document.getElementById('adresIl').value;
    const ilce = document.getElementById('adresIlce').value;
    const detay = document.getElementById('adresDetay').value;

    try {
        const response = await apiFetch(`${KareState.API_URL}/api/payment/initiate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                telefon: tel,
                sehir: il,
                ilce: ilce,
                mahalle: "Belirtilmedi",
                acikAdres: detay,
                sepet: KareState.sepet,
                kuponKodu: KareState.uygulananKupon ? KareState.uygulananKupon.kod : null
            })
        });

        const data = await response.json();
        if (!response.ok) {
            showToast("❌ " + (data.hata || "Ödeme oturumu başlatılamadı!"), true);
            return;
        }

        KareState.aktifOdemeOturumu = data;
        document.getElementById('gwSiparisId').textContent = `#${data.siparisID}`;
        document.getElementById('gwMerchantOid').textContent = data.merchantOid;
        document.getElementById('gwTotal').textContent = formatTL(data.toplamTutar);

        let breakdownHtml = `
            <div style="display:flex; justify-content:space-between; margin-bottom:4px; color:var(--muted);">
                <span>Ürünler Ara Toplam:</span><span style="color:var(--text);">${formatTL(data.araToplam)}</span>
            </div>`;
        if (Number(data.indirimMiktari) > 0) {
            breakdownHtml += `
            <div style="display:flex; justify-content:space-between; margin-bottom:4px; color:var(--active-theme);">
                <span>Kupon İndirimi:</span><span>-${formatTL(data.indirimMiktari)}</span>
            </div>`;
        }
        breakdownHtml += `
            <div style="display:flex; justify-content:space-between; color:var(--muted);">
                <span>Kargo Ücreti:</span><span style="color:var(--text);">${Number(data.kargoUcreti) === 0 ? 'Ücretsiz' : formatTL(data.kargoUcreti)}</span>
            </div>`;
        document.getElementById('gwBreakdown').innerHTML = breakdownHtml;

        document.getElementById('step2-payment').style.display = 'none';
        document.getElementById('step2b-gateway').style.display = 'block';
        showToast("🛡️ Güvenli ödeme geçidi oturumu hazır.", false);
    } catch (e) {
        showToast("❌ Sunucuya ulaşılamadı!", true);
    } finally {
        onayBtn.disabled = false;
        onayBtn.innerText = "GÜVENLİ ÖDEME GEÇİDİNE GİT";
    }
};

// ADIM 2: Sandbox Gateway Onay / Başarısız Simülasyonu (HMAC-SHA256 Callback Boru Hattı)
window.sandboxOdemeTamamla = async function(decision) {
    const oturum = KareState.aktifOdemeOturumu;
    if (!oturum || !oturum.merchantOid) {
        showToast("❌ Aktif ödeme oturumu bulunamadı!", true);
        return;
    }

    const approveBtn = document.getElementById('gwApproveBtn');
    const failBtn = document.getElementById('gwFailBtn');
    if (approveBtn) approveBtn.disabled = true;
    if (failBtn) failBtn.disabled = true;

    try {
        const response = await apiFetch(`${KareState.API_URL}/api/payment/sandbox-complete`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                merchantOid: oturum.merchantOid,
                status: decision
            })
        });
        const data = await response.json();

        if (!response.ok) {
            showToast("❌ " + (data.hata || "Ödeme işlenemedi!"), true);
            document.getElementById('step2b-gateway').style.display = 'none';
            document.getElementById('step2-payment').style.display = 'block';
            return;
        }

        if (decision === 'failed') {
            showToast("❌ Ödeme başarısız olarak simüle edildi. Sipariş iptal edildi, stok etkilenmedi.", true);
            KareState.aktifOdemeOturumu = null;
            document.getElementById('step2b-gateway').style.display = 'none';
            document.getElementById('step2-payment').style.display = 'block';
            return;
        }

        // Ödeme başarılı: QR linklerini göster, sepeti temizle, canlı stoğu güncelle
        document.getElementById('siparisNoText').textContent = `#${data.siparisID} (${data.merchantOid})`;
        const qrKutusu = document.getElementById('siparisQrKutusu');
        if (qrKutusu) {
            if (Array.isArray(data.qrKodlari) && data.qrKodlari.length > 0) {
                qrKutusu.innerHTML = `
                    <div style="background: rgba(16, 185, 129, 0.08); border: 1px solid #10b981; border-radius: 8px; padding: 12px;">
                        <div style="color: #10b981; font-size: 12px; font-weight: 800; margin-bottom: 8px;">🔳 Orijinallik Karekodlarınız Hazır (${data.qrKodlari.length} Adet)</div>
                        <div style="display: flex; flex-direction: column; gap: 6px;">
                            ${data.qrKodlari.map((tk, i) => `
                                <a href="verify.html?token=${encodeURIComponent(tk)}" target="_blank" rel="noopener noreferrer"
                                   style="color: var(--active-theme); font-size: 12px; font-family: monospace; text-decoration: underline;">
                                   #${i + 1} Doğrula: ${escapeHtml(tk.slice(0, 14).toUpperCase())}… &rarr;
                                </a>
                            `).join('')}
                        </div>
                    </div>`;
            } else {
                qrKutusu.innerHTML = '';
            }
        }

        document.getElementById('step2b-gateway').style.display = 'none';
        document.getElementById('step3-success').style.display = 'block';

        KareState.sepet = [];
        KareState.uygulananKupon = null;
        KareState.aktifOdemeOturumu = null;
        sessionStorage.setItem('kareSepet', JSON.stringify(KareState.sepet));
        if (document.getElementById('sepetSayaci')) document.getElementById('sepetSayaci').innerText = "0";
        renderCart();
        siparisleriGetir();
        if (typeof window.vitriniDoldur === 'function') vitriniDoldur();
        showToast("✅ Ödeme doğrulandı! Siparişiniz oluşturuldu.", false);
    } catch (err) {
        showToast("❌ Sunucu bağlantı hatası!", true);
    } finally {
        if (approveBtn) approveBtn.disabled = false;
        if (failBtn) failBtn.disabled = false;
    }
};

window.finishOrder = function() {
    closeCheckout();
    document.getElementById('step3-success').style.display = 'none';
    document.getElementById('step1-address').style.display = 'block';
    ['adresTel', 'adresIl', 'adresIlce', 'adresDetay', 'kuponKoduInput'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    if (document.getElementById('onayOBF')) document.getElementById('onayOBF').checked = false;
    if (document.getElementById('onayMSS')) document.getElementById('onayMSS').checked = false;
    KareState.uygulananKupon = null;
};

// --- HESABIM SEKMELERİ VE SQL BAĞLANTILARI ---
window.hesapTabGoster = function(tabAdi, event) {
    document.getElementById('tab-siparisler').style.display = 'none';
    if (document.getElementById('tab-favorilerim')) document.getElementById('tab-favorilerim').style.display = 'none';
    document.getElementById('tab-adreslerim').style.display = 'none';
    document.getElementById('tab-kartlarim').style.display = 'none';
    document.getElementById('tab-guvenlik').style.display = 'none';

    document.getElementById('tab-' + tabAdi).style.display = 'block';
    document.querySelectorAll('.account-menu-item').forEach(el => el.classList.remove('active'));
    if (event) event.currentTarget.classList.add('active');

    if (tabAdi === 'favorilerim' && typeof window.renderFavoriler === 'function') {
        window.renderFavoriler();
    }
};

window.renderFavoriler = function() {
    const grid = document.getElementById('favorilerGrid');
    if (!grid) return;

    if (!KareState.favoriler || KareState.favoriler.length === 0) {
        grid.innerHTML = '<p style="color: var(--muted); grid-column: 1/-1;">Favori listeniz henüz boş.</p>';
        return;
    }

    const favoriUrunler = KareState.db.filter(p => KareState.favoriler.includes(parseInt(p.id, 10)));
    if (favoriUrunler.length === 0) {
        grid.innerHTML = '<p style="color: var(--muted); grid-column: 1/-1;">Favori listeniz henüz boş.</p>';
        return;
    }

    grid.innerHTML = '';
    favoriUrunler.forEach((p, index) => {
        let options = ''; for (let ml in p.v) options += `<option value="${ml}">${ml} ml</option>`;
        let ilkFiyat = p.v[Object.keys(p.v)[0]];
        let themeClass = p.kategori === 'designer' ? 'designer' : 'nis';

        grid.insertAdjacentHTML('beforeend', `
            <div class="card ${themeClass}" style="animation-delay: ${index * 0.05}s; position: relative;">
                <button type="button" class="fav-icon-btn is-fav" onclick="toggleFavori('${p.id}')" id="fav-acc-${p.id}" aria-label="Favorilerden çıkar">♥</button>
                <img src="${escapeHtml(p.gorsel)}" loading="lazy" onclick="openUrunSayfasi('${p.id}')" onerror="this.src='${KareState.fallbackImg}'" style="cursor: pointer;" alt="${escapeHtml(p.marka)} ${escapeHtml(p.ad)}">
                <div class="brand">${escapeHtml(p.marka)}</div>
                <div class="title">${escapeHtml(p.ad)}</div>
                <select class="vol-select" id="vol-acc-${p.id}" onchange="favoriFiyatGuncelle('${p.id}')">${options}</select>
                <div class="card-bottom">
                    <div class="price" id="price-acc-${p.id}">${formatTL(ilkFiyat || 0)}</div>
                    <button type="button" class="add-btn" onclick="sepeteEkle('${p.id}', 'vol-acc-${p.id}')">Sepete Ekle</button>
                </div>
            </div>`);
    });
};

window.favoriFiyatGuncelle = function(id) {
    const p = KareState.db.find(x => String(x.id) === String(id));
    const sel = document.getElementById(`vol-acc-${id}`);
    const priceEl = document.getElementById(`price-acc-${id}`);
    if (p && sel && priceEl) priceEl.textContent = formatTL(p.v[sel.value] || 0);
};

window.siparisleriGetir = async function() {
    const container = document.getElementById('siparisListesiTab');
    if (!container) return;
    container.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 30px; color: var(--muted);">⏳ Siparişleriniz SQL Veritabanından Çekiliyor...</td></tr>';

    try {
        const response = await apiFetch(`${KareState.API_URL}/api/siparislerim/${KareState.aktifKullaniciID}`, { credentials: 'include' });

        if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.hata || "API Hatası");
        }

        const siparisler = await response.json();

        if (!Array.isArray(siparisler) || siparisler.length === 0) {
            container.innerHTML = `
            <tr><td colspan="5" style="text-align: center; padding: 50px 20px;">
                <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 15px;">
                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                    <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                    <line x1="12" y1="22.08" x2="12" y2="12"></line>
                </svg>
                <p style="color:var(--text); font-weight:600; font-size:16px; margin-bottom:5px;">Henüz Siparişiniz Yok</p>
                <p style="color:var(--muted); font-size:13px;">Lüks kokularımızla tanışmak için mağazayı ziyaret edin.</p>
            </td></tr>`;
        } else {
            container.innerHTML = siparisler.map(s => {
                let durumRenk = "var(--muted)";
                let durumMetin = "var(--text)";

                if (s.SiparisDurumu === "Yeni" || s.SiparisDurumu === "Hazırlanıyor" || s.SiparisDurumu === "Ödeme Bekliyor") {
                    durumRenk = "rgba(255, 107, 53, 0.1)";
                    durumMetin = "var(--orange)";
                } else if (s.SiparisDurumu === "Kargolandı" || s.SiparisDurumu === "Teslim Edildi") {
                    durumRenk = "rgba(204, 167, 106, 0.1)";
                    durumMetin = "var(--active-theme)";
                } else if (s.SiparisDurumu === "İptal") {
                    durumRenk = "rgba(239, 68, 68, 0.1)";
                    durumMetin = "#ef4444";
                }

                const urunIsimleri = s.Urunler ? s.Urunler : "Ürün detayı alınamadı";
                const tarih = s.SiparisTarihi ? new Date(s.SiparisTarihi).toLocaleDateString('tr-TR') : "Tarih Yok";
                const kargoHtml = s.TakipKodu
                    ? `<div style="margin-top:6px; font-size:11px; color:var(--muted);">🚚 ${escapeHtml(s.KargoFirmasi || '')}: <strong style="color:var(--text); font-family:monospace;">${escapeHtml(s.TakipKodu)}</strong></div>`
                    : '';
                const qrHtml = s.QRToken
                    ? `<div style="margin-top:6px;"><a href="verify.html?token=${encodeURIComponent(s.QRToken)}" target="_blank" rel="noopener noreferrer" style="color:var(--active-theme); font-size:11px; font-weight:700; text-decoration:underline;">🔳 QR Orijinallik Doğrula</a></div>`
                    : '';

                return `
                <tr style="border-bottom: 1px solid var(--border); transition: 0.3s;" onmouseover="this.style.backgroundColor='rgba(204, 167, 106, 0.05)'" onmouseout="this.style.backgroundColor='transparent'">
                    <td style="padding: 15px 10px; font-weight: bold; color: var(--text);">#${s.SiparisID}</td>
                    <td style="padding: 15px 10px; color: var(--muted);">${tarih}</td>
                    <td style="padding: 15px 10px; color: var(--text); max-width: 260px;">
                        <div style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(urunIsimleri)}">${escapeHtml(urunIsimleri)}</div>
                        ${qrHtml}
                    </td>
                    <td style="padding: 15px 10px; font-weight: 800; color: var(--text);">${formatTL(s.ToplamTutar)}</td>
                    <td style="padding: 15px 10px;">
                        <span style="background: ${durumRenk}; color: ${durumMetin}; padding: 4px 10px; border-radius: 15px; font-size: 11px; font-weight: bold; border: 1px solid ${durumMetin};">${escapeHtml(s.SiparisDurumu)}</span>
                        ${kargoHtml}
                    </td>
                </tr>`;
            }).join('');
        }
    } catch (e) {
        container.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 30px; color: #ef4444;">Siparişler yüklenemedi: ${escapeHtml(e.message)}</td></tr>`;
    }
};

window.adresleriGetir = async function() {
    const container = document.getElementById('adresListesiContainer');
    if (!container) return;
    container.innerHTML = '<p style="color:var(--muted); text-align:center;">Adresleriniz SQL Veritabanından çekiliyor...</p>';

    try {
        const response = await apiFetch(`${KareState.API_URL}/api/adreslerim/${KareState.aktifKullaniciID}`, { credentials: 'include' });
        if (!response.ok) throw new Error("API Hatası");

        const adresler = await response.json();

        if (adresler.length === 0) {
            container.innerHTML = '<p style="color:var(--muted); text-align:center;">Kayıtlı adresiniz bulunmuyor.</p>';
        } else {
            container.innerHTML = adresler.map(a => `
                <div style="border: 1px solid var(--border); border-radius: 8px; padding: 20px; background: var(--bg);">
                    <div style="display: flex; justify-content: space-between;">
                        <strong style="color: var(--active-theme);">${escapeHtml(a.AdresBasligi || 'Kayıtlı Adres')}</strong>
                        <span onclick="adresSil(${a.AdresID})" style="font-size: 12px; color: #ef4444; cursor: pointer; font-weight: bold;">[ Sil ]</span>
                    </div>
                    <p style="color: var(--text); font-size: 13px; line-height: 1.5;">
                        ${escapeHtml(KareState.aktifKullanici)}<br>
                        ${escapeHtml(a.Telefon || '')}<br>
                        ${escapeHtml(a.AcikAdres)} ${escapeHtml(a.Mahalle || '')}, ${escapeHtml(a.Ilce)} / ${escapeHtml(a.Sehir)}
                    </p>
                </div>
            `).join('');
        }
    } catch (e) {
        container.innerHTML = '<p style="color:var(--muted); text-align:center;">Adresler getirilemedi. Node.js sunucusunu kontrol edin.</p>';
    }
};

window.adresSil = async function(adresID) {
    const onay = await showConfirmModal({
        title: 'Adresi Sil',
        message: 'Bu teslimat adresini silmek istediğinize emin misiniz?',
        confirmText: 'Adresi Sil',
        cancelText: 'Vazgeç',
        danger: true
    });
    if (!onay) return;

    showToast("Adres siliniyor...", false);
    try {
        const response = await apiFetch(`${KareState.API_URL}/api/adres-sil/${adresID}`, {
            method: 'DELETE'
        });

        const data = await response.json();
        if (response.ok) {
            showToast("Adres başarıyla silindi.");
            adresleriGetir();
        } else {
            showToast(data.hata || "Adres silinemedi.", true);
        }
    } catch (err) {
        showToast("Sunucuya bağlanılamadı.", true);
    }
};

window.openAdresModal = function() { document.getElementById('adresModalOverlay').style.display = 'flex'; };
window.closeAdresModal = function() { document.getElementById('adresModalOverlay').style.display = 'none'; };

window.kaydetAdres = async function() {
    const kaydetBtn = document.querySelector('#adresModalOverlay .login-submit');
    if (kaydetBtn) kaydetBtn.disabled = true;

    const baslik = document.getElementById('yeniAdresBaslik') ? document.getElementById('yeniAdresBaslik').value.trim() : "";
    const telefon = document.getElementById('yeniAdresTel') ? document.getElementById('yeniAdresTel').value.trim() : "";
    const il = document.getElementById('yeniAdresIl') ? document.getElementById('yeniAdresIl').value.trim() : "";
    const ilce = document.getElementById('yeniAdresIlce') ? document.getElementById('yeniAdresIlce').value.trim() : "";
    const acikAdres = document.getElementById('yeniAdresDetay') ? document.getElementById('yeniAdresDetay').value.trim() : "";

    if (!il || !ilce || !acikAdres) {
        showToast("Lütfen İl, İlçe ve Açık Adres kısımlarını doldurun!", true);
        if (kaydetBtn) kaydetBtn.disabled = false;
        return;
    }

    showToast("Adres kaydediliyor...", false);

    try {
        const response = await apiFetch(`${KareState.API_URL}/api/adres-ekle`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                kullaniciID: KareState.aktifKullaniciID,
                baslik: baslik,
                telefon: telefon,
                il: il,
                ilce: ilce,
                acikAdres: acikAdres
            })
        });

        const data = await response.json();

        if (response.ok) {
            showToast("✅ " + data.mesaj);
            closeAdresModal();

            if (document.getElementById('yeniAdresBaslik')) document.getElementById('yeniAdresBaslik').value = '';
            if (document.getElementById('yeniAdresTel')) document.getElementById('yeniAdresTel').value = '';
            document.getElementById('yeniAdresIl').value = '';
            document.getElementById('yeniAdresIlce').value = '';
            document.getElementById('yeniAdresDetay').value = '';

            adresleriGetir();
        } else {
            showToast("❌ " + data.hata, true);
        }
    } catch (e) {
        showToast("❌ Sunucuya ulaşılamadı!", true);
    } finally {
        if (kaydetBtn) kaydetBtn.disabled = false;
    }
};
