// --- YENİ ÜRÜN DETAY SAYFASI (SEPHORA TARZI) ---
window.openUrunSayfasi = function(id) {
    const p = KareState.db.find(x => String(x.id) === String(id));
    if (!p) return;

    KareState.seciliPdpID = id;
    KareState.aktifYildiz = 5;
    showView('urunDetayView');

    if (document.getElementById('pdpGorsel')) document.getElementById('pdpGorsel').src = p.gorsel;
    if (document.getElementById('stickyImg')) document.getElementById('stickyImg').src = p.gorsel;

    if (document.getElementById('pdpMarka')) document.getElementById('pdpMarka').innerText = p.marka.toUpperCase();
    if (document.getElementById('stickyMarka')) document.getElementById('stickyMarka').innerText = p.marka.toUpperCase();

    if (document.getElementById('pdpAd')) document.getElementById('pdpAd').innerText = p.ad;
    if (document.getElementById('stickyAd')) document.getElementById('stickyAd').innerText = p.ad;

    if (document.getElementById('pdpNotalar')) document.getElementById('pdpNotalar').innerText = p.notalar;

    // JSON-LD Product Schema Enjeksiyonu
    const schemaEl = document.getElementById('product-schema');
    if (schemaEl) {
        const schema = {
            "@context": "https://schema.org/",
            "@type": "Product",
            "name": p.ad,
            "image": [p.gorsel],
            "description": p.notalar,
            "brand": {
                "@type": "Brand",
                "name": p.marka
            },
            "offers": {
                "@type": "Offer",
                "url": window.location.href,
                "priceCurrency": "TRY",
                "price": Object.values(p.v)[0],
                "availability": p.kalanStok > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock"
            }
        };
        schemaEl.textContent = JSON.stringify(schema, null, 2);
    }

    let options = '';
    for (let ml in p.v) options += `<option value="${ml}">${ml} ml - ${formatTL(p.v[ml])}</option>`;

    const volSelect = document.getElementById('pdpVolSelect');
    const mainBtn = document.getElementById('pdpMainBtn');
    const stickyBtn = document.getElementById('stickyMainBtn');

    if (p.kalanStok <= 0) {
        if (volSelect) volSelect.innerHTML = `<option value="">Tükendi</option>`;
        if (mainBtn) {
            mainBtn.innerText = "GELİNCE HABER VER";
            mainBtn.onclick = () => stokBildirimTalebi(p.id);
            mainBtn.style.background = "#000";
            mainBtn.style.color = "var(--active-theme)";
        }
        if (stickyBtn) {
            stickyBtn.innerText = "GELİNCE HABER VER";
            stickyBtn.onclick = () => stokBildirimTalebi(p.id);
            stickyBtn.style.background = "#000";
            stickyBtn.style.color = "var(--active-theme)";
        }
        if (document.getElementById('pdpFiyat')) document.getElementById('pdpFiyat').innerText = "Stokta Yok";
        if (document.getElementById('stickyFiyat')) document.getElementById('stickyFiyat').innerText = "Stokta Yok";
    } else {
        if (volSelect) {
            volSelect.innerHTML = options;
            volSelect.onchange = function() {
                let seciliFiyat = p.v[this.value];
                if (document.getElementById('pdpFiyat')) document.getElementById('pdpFiyat').innerText = formatTL(seciliFiyat);
                if (document.getElementById('stickyFiyat')) document.getElementById('stickyFiyat').innerText = formatTL(seciliFiyat);
            };
            volSelect.onchange();
        }
        if (mainBtn) {
            mainBtn.innerText = "SEPETE EKLE";
            mainBtn.onclick = pdpSepeteEkle;
            mainBtn.style.background = "";
            mainBtn.style.color = "";
        }
        if (stickyBtn) {
            stickyBtn.innerText = "SEPETE EKLE";
            stickyBtn.onclick = pdpSepeteEkle;
            stickyBtn.style.background = "";
            stickyBtn.style.color = "";
        }
    }

    const pdpOnerilenler = document.getElementById('pdpOnerilenler');
    if (pdpOnerilenler) {
        const onerilenler = KareState.db.filter(x => x.id !== id).sort(() => 0.5 - Math.random()).slice(0, 6);
        pdpOnerilenler.innerHTML = onerilenler.map(o => `
            <div style="min-width: 200px; max-width: 200px; border: 1px solid var(--border); border-radius: 8px; padding: 15px; background: var(--card); cursor:pointer; display: flex; flex-direction: column; transition: 0.3s;" onmouseover="this.style.borderColor='var(--active-theme)'" onmouseout="this.style.borderColor='var(--border)'" onclick="openUrunSayfasi('${o.id}')">
                <img src="${escapeHtml(o.gorsel)}" style="width: 100%; height: 180px; object-fit: contain; margin-bottom: 15px; border-radius: 4px;" onerror="this.src='${KareState.fallbackImg}'">
                <div style="font-size: 11px; font-weight: 800; color: var(--muted); letter-spacing: 1px; margin-bottom: 5px;">${escapeHtml(o.marka.toUpperCase())}</div>
                <div style="font-size: 14px; font-weight: 700; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 10px;">${escapeHtml(o.ad)}</div>
                <div style="margin-top: auto; font-weight: 900; font-size: 16px; color: var(--active-theme);">${formatTL(o.v[Object.keys(o.v)[0]])}</div>
            </div>
        `).join('');
    }

    const yorumForm = document.getElementById('pdpYorumFormu');
    if (yorumForm) {
        if (KareState.aktifKullanici) {
            yorumForm.innerHTML = `
                <div style="font-size: 26px; margin-bottom: 15px; display: flex; gap: 6px;" role="radiogroup" aria-label="Puan Seçimi">
                    <button type="button" id="formYildiz-1" onclick="yildizSec(1)" aria-label="1 yıldız" style="background:none; border:none; padding:2px; font-size:26px; cursor:pointer; color: var(--active-theme);">★</button>
                    <button type="button" id="formYildiz-2" onclick="yildizSec(2)" aria-label="2 yıldız" style="background:none; border:none; padding:2px; font-size:26px; cursor:pointer; color: var(--active-theme);">★</button>
                    <button type="button" id="formYildiz-3" onclick="yildizSec(3)" aria-label="3 yıldız" style="background:none; border:none; padding:2px; font-size:26px; cursor:pointer; color: var(--active-theme);">★</button>
                    <button type="button" id="formYildiz-4" onclick="yildizSec(4)" aria-label="4 yıldız" style="background:none; border:none; padding:2px; font-size:26px; cursor:pointer; color: var(--active-theme);">★</button>
                    <button type="button" id="formYildiz-5" onclick="yildizSec(5)" aria-label="5 yıldız" style="background:none; border:none; padding:2px; font-size:26px; cursor:pointer; color: var(--active-theme);">★</button>
                </div>
                <textarea id="yeniYorumMetniPdp" class="login-input" placeholder="Kokunun kalıcılığı, silajı ve notaları hakkında ne düşünüyorsunuz?" style="height: 80px; resize: none;"></textarea>
                <button type="button" class="login-submit" onclick="kaydetPdpYorum()">Yorumu Yayınla</button>
            `;
        } else {
            yorumForm.innerHTML = `
                <div style="text-align:center; padding: 20px; background: var(--bg); border-radius: 6px;">
                    <p style="color: var(--muted); font-size: 13px; margin-bottom: 15px;">Yorum yazabilmek için lütfen giriş yapın.</p>
                    <button class="filter-btn" onclick="toggleLogin()">GİRİŞ YAP</button>
                </div>`;
        }
    }

    yorumlarıPdpYukle(id);
};

window.addEventListener('scroll', () => {
    const sticky = document.getElementById('stickyFooter');
    const urunView = document.getElementById('urunDetayView');
    if (!sticky) return;
    if (!urunView || urunView.style.display === 'none') { sticky.classList.remove('visible'); return; }
    if (window.scrollY > 400) { sticky.classList.add('visible'); } else { sticky.classList.remove('visible'); }
});

window.pdpSepeteEkle = function() {
    const volSelect = document.getElementById('pdpVolSelect');
    if (!volSelect) return;
    const ml = parseInt(volSelect.value, 10);
    const p = KareState.db.find(x => String(x.id) === String(KareState.seciliPdpID));
    if (!p) return;

    const sepettekiToplamMl = KareState.sepet
        .filter(item => String(item.id) === String(KareState.seciliPdpID))
        .reduce((toplam, item) => toplam + (item.ml * item.adet), 0);

    if (sepettekiToplamMl + ml > p.kalanStok) {
        const kalanKullanilabilir = p.kalanStok - sepettekiToplamMl;
        if (kalanKullanilabilir <= 0) {
            showToast(`❌ Bu parfümün kalan tüm stoğu zaten sepetinizde!`, true);
        } else {
            showToast(`❌ Yetersiz Stok! Bu üründen sepetinize en fazla ${kalanKullanilabilir}ml daha ekleyebilirsiniz.`, true);
        }
        return;
    }

    const m = KareState.sepet.find(i => String(i.id) === String(KareState.seciliPdpID) && i.ml === ml);
    if (m) m.adet += 1;
    else KareState.sepet.push({ id: p.id, ad: p.ad, marka: p.marka, ml: ml, fiyat: p.v[ml], adet: 1, gorsel: p.gorsel });
    sessionStorage.setItem('kareSepet', JSON.stringify(KareState.sepet));
    renderCart(); showToast(`${p.ad} sepete eklendi!`); toggleDrawer('cartDrawer');
};

// 🌟 DİNAMİK YORUM YÜKLEME (Matematik, Gerçek Doğrulanmış Alıcı ve Sıralama) 🌟
window.yorumlariSiralaVeRenderEt = function() {
    const liste = document.getElementById('pdpYorumlarListesi');
    if (!liste) return;
    const kaynak = Array.isArray(KareState.aktifYorumlar) ? [...KareState.aktifYorumlar] : [];

    if (kaynak.length === 0) {
        liste.innerHTML = '<div class="review-card" style="text-align:center;"><p style="color: var(--muted);">Bu muhteşem esere ilk yorumu siz bırakın.</p></div>';
        return;
    }

    const siralamaEl = document.getElementById('yorumSiralamaSelect');
    const mod = siralamaEl ? siralamaEl.value : 'newest';

    kaynak.sort((a, b) => {
        const tA = new Date(a.Tarih).getTime() || 0;
        const tB = new Date(b.Tarih).getTime() || 0;
        const pA = Number(a.Puan) || 0;
        const pB = Number(b.Puan) || 0;
        if (mod === 'oldest') return tA - tB;
        if (mod === 'highest') return pB - pA || tB - tA;
        if (mod === 'lowest') return pA - pB || tB - tA;
        return tB - tA;
    });

    liste.innerHTML = kaynak.map(y => {
        const p = Number(y.Puan) || 5;
        const doluYildiz = '★'.repeat(p);
        const bosYildiz = '☆'.repeat(5 - p);
        const rozetHtml = y.DogrulanmisAlici
            ? ' <span style="color: var(--active-theme); font-size: 10px; background: rgba(204,167,106,0.1); padding: 2px 6px; border-radius: 4px;">✓ Doğrulanmış Alıcı</span>'
            : '';

        return `
        <div class="review-card">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 15px;">
                <div>
                    <strong style="color: var(--text); font-size: 14px; display:block; margin-bottom: 5px;">${escapeHtml(y.AdSoyad)}${rozetHtml}</strong>
                    <div style="color: var(--active-theme); font-size: 13px;">${doluYildiz}<span style="color:var(--border);">${bosYildiz}</span></div>
                </div>
                <span style="color: var(--muted); font-size: 12px;">${new Date(y.Tarih).toLocaleDateString('tr-TR')}</span>
            </div>
            <p style="color: var(--muted); font-size: 14px; line-height: 1.6; margin:0;">${escapeHtml(y.YorumMetni)}</p>

            <div style="margin-top: 15px; padding-top: 15px; border-top: 1px dashed var(--border); display: flex; gap: 16px; font-size: 12px; color: var(--muted);">
                <button type="button" onclick="yorumOyla(this, 'faydalı')" style="background:none; border:none; padding:0; color:inherit; font-family:var(--main-font); font-size:12px; cursor:pointer; transition:0.2s;">Faydalı (<span class="sayac">0</span>)</button>
                <button type="button" onclick="yorumOyla(this, 'degil')" style="background:none; border:none; padding:0; color:inherit; font-family:var(--main-font); font-size:12px; cursor:pointer; transition:0.2s;">Faydalı Değil (<span class="sayac">0</span>)</button>
            </div>
        </div>`;
    }).join('');
};

window.yorumlarıPdpYukle = async function(parfumID) {
    const liste = document.getElementById('pdpYorumlarListesi');
    const ozetPanel = document.getElementById('pdpYorumOzeti');
    if (!liste) return;

    liste.innerHTML = '<p style="color: var(--muted);">⏳ Yorumlar getiriliyor...</p>';

    try {
        const response = await apiFetch(`${KareState.API_URL}/api/yorumlar/${parfumID}`, { credentials: 'include' });
        if (!response.ok) throw new Error();
        const yorumlar = await response.json();
        KareState.aktifYorumlar = Array.isArray(yorumlar) ? yorumlar : [];

        if (KareState.aktifYorumlar.length === 0) {
            liste.innerHTML = '<div class="review-card" style="text-align:center;"><p style="color: var(--muted);">Bu muhteşem esere ilk yorumu siz bırakın.</p></div>';
            if (ozetPanel) ozetPanel.innerHTML = '<div style="text-align:center; color: var(--muted);">Henüz değerlendirme yok.</div>';
            if (document.getElementById('pdpPuan')) document.getElementById('pdpPuan').innerHTML = '<span style="color:var(--border);">★★★★★</span>';
        } else {
            let toplamPuan = 0;
            let dagilim = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };

            KareState.aktifYorumlar.forEach(y => {
                const p = Number(y.Puan) || 5;
                toplamPuan += p;
                if (dagilim[p] !== undefined) dagilim[p]++;
            });

            yorumlariSiralaVeRenderEt();

            let ortalama = (toplamPuan / KareState.aktifYorumlar.length).toFixed(1);
            let ortDolu = '★'.repeat(Math.round(ortalama));
            let ortBos = '☆'.repeat(5 - Math.round(ortalama));

            if (document.getElementById('pdpPuan')) document.getElementById('pdpPuan').innerHTML = ortDolu + `<span style="color:var(--border);">${ortBos}</span>`;

            let ozetHTML = `
                <div style="font-size: 40px; font-weight: 900; color: var(--text); text-align: center;">${ortalama}<span style="font-size: 20px; color: var(--muted);">/5</span></div>
                <div style="color: var(--active-theme); font-size: 24px; text-align: center; margin-bottom: 20px;">${ortDolu}<span style="color:var(--border);">${ortBos}</span></div>
            `;

            for (let i = 5; i >= 1; i--) {
                let yuzde = KareState.aktifYorumlar.length > 0 ? (dagilim[i] / KareState.aktifYorumlar.length) * 100 : 0;
                ozetHTML += `
                    <div class="rating-bar"><span class="star-label">${i} ★</span><div class="bar-bg"><div class="bar-fill" style="width: ${yuzde}%;"></div></div><span class="count-label">${dagilim[i]}</span></div>
                `;
            }
            if (ozetPanel) ozetPanel.innerHTML = ozetHTML;
        }
    } catch (e) {
        if (liste) liste.innerHTML = '<p style="color: #ef4444;">❌ Yorumlar yüklenirken sistemsel bir hata oluştu.</p>';
    }
};

window.kaydetPdpYorum = async function() {
    const textarea = document.getElementById('yeniYorumMetniPdp');
    if (!textarea) return;
    const metin = textarea.value.trim();

    if (!metin) { showToast("Lütfen boş yorum göndermeyin!", true); return; }

    try {
        const response = await apiFetch(`${KareState.API_URL}/api/yorum-ekle`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ parfumID: KareState.seciliPdpID, kullaniciID: KareState.aktifKullaniciID, yorumMetni: metin, puan: KareState.aktifYildiz })
        });

        if (response.ok) {
            showToast("✅ Yorumunuz başarıyla yayınlandı.");
            textarea.value = '';
            yildizSec(5);
            yorumlarıPdpYukle(KareState.seciliPdpID);
        } else {
            const data = await response.json();
            showToast("❌ " + data.hata, true);
        }
    } catch (e) {
        showToast("❌ Sunucu bağlantısı koptu!", true);
    }
};

// --- YORUM BEĞENİ SİSTEMİ ---
window.yorumOyla = function(element, tip) {
    if (element.classList.contains('oylandi')) {
        showToast("Bu yoruma zaten geri bildirim verdiniz!", true);
        return;
    }
    const sayacSpan = element.querySelector('.sayac');
    let mevcutSayi = parseInt(sayacSpan.innerText, 10);
    sayacSpan.innerText = mevcutSayi + 1;

    element.classList.add('oylandi');
    element.style.color = tip === 'faydalı' ? 'var(--active-theme)' : '#ef4444';
    showToast("Geri bildiriminiz için teşekkürler!");
};

window.hesabiSil = async function() {
    if (!KareState.aktifKullaniciID) return;

    const eminMisiniz = await showConfirmModal({
        title: 'Hesabı Kalıcı Olarak Sil',
        message: 'Hesabınızı KVKK kapsamında kalıcı olarak silmek veya anonimleştirmek istediğinize emin misiniz? Bu işlem geri alınamaz.',
        confirmText: 'Hesabı Sil',
        cancelText: 'Vazgeç',
        danger: true
    });
    if (!eminMisiniz) return;

    try {
        showToast("Hesabınız işleniyor...", false);
        const response = await apiFetch(`${KareState.API_URL}/api/hesap-sil`, {
            method: 'DELETE'
        });
        const data = await response.json();

        if (response.ok) {
            localStorage.removeItem('kareKartlar');
            sessionStorage.removeItem('kareSepet');
            localStorage.removeItem('kareSepet');
            KareState.sepet = [];
            renderCart();

            showToast(data.mesaj || "Hesabınız başarıyla silindi.");
            setTimeout(() => cikisYap(), 1500);
        } else {
            showToast(data.hata || "Hesap silinemedi.", true);
        }
    } catch (e) {
        showToast("Sunucuya ulaşılamadı.", true);
    }
};

window.toggleMobileSidebar = function() {
    const sidebar = document.querySelector('.shop-sidebar');
    const overlay = document.getElementById('sidebarOverlay');
    if (sidebar) sidebar.classList.toggle('open');
    if (overlay) overlay.classList.toggle('active');
};

window.stokBildirimTalebi = async function(parfumID) {
    let email = KareState.aktifKullaniciEmail;
    if (!email) {
        email = await showPromptModal({
            title: 'Stok Bildirimi',
            message: 'Bu parfüm yeniden stoğa girdiğinde haberdar olmak için e-posta adresinizi girin.',
            inputPlaceholder: 'ornek@eposta.com',
            inputType: 'email',
            confirmText: 'Bildirim Oluştur',
            cancelText: 'Vazgeç'
        });
        if (!email || !email.includes('@')) {
            if (email !== null) showToast("Geçerli bir e-posta adresi girmelisiniz.", true);
            return;
        }
    }

    try {
        const response = await apiFetch(`${KareState.API_URL}/api/stok-bildirim`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kullaniciID: KareState.aktifKullaniciID, email: email, parfumID: parseInt(parfumID, 10) })
        });
        const data = await response.json();

        if (response.ok) {
            showToast(data.mesaj || "Stok bildirim talebiniz alındı.");
        } else {
            showToast(data.hata || data.mesaj || "Talep oluşturulamadı.", true);
        }
    } catch (err) {
        showToast("Sunucuya ulaşılamadı.", true);
    }
};
