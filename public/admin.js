// --- ADMIN SİSTEM AYARLARI ---
const API_URL = "";
let adminQrCache = [];
let adminToastTimer = null;

function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getAuthHeaders(extra = {}) {
    const token = localStorage.getItem('kareToken');
    return {
        ...extra,
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };
}

function showAdminToast(message, isError = false) {
    const el = document.getElementById('adminToast');
    if (!el) return;
    el.textContent = message;
    el.className = 'admin-toast show' + (isError ? ' error' : '');
    clearTimeout(adminToastTimer);
    adminToastTimer = setTimeout(() => {
        el.classList.remove('show');
    }, 3200);
}

function showAdminConfirm(title, message) {
    return new Promise((resolve) => {
        const overlay = document.getElementById('adminConfirmOverlay');
        const titleEl = document.getElementById('adminConfirmTitle');
        const msgEl = document.getElementById('adminConfirmMsg');
        const okBtn = document.getElementById('adminConfirmOk');
        const cancelBtn = document.getElementById('adminConfirmCancel');

        if (!overlay) {
            resolve(false);
            return;
        }

        titleEl.textContent = title;
        msgEl.textContent = message;

        const close = (result) => {
            overlay.style.display = 'none';
            okBtn.onclick = null;
            cancelBtn.onclick = null;
            overlay.onclick = null;
            resolve(result);
        };

        okBtn.onclick = () => close(true);
        cancelBtn.onclick = () => close(false);
        overlay.onclick = (e) => {
            if (e.target === overlay) close(false);
        };

        overlay.style.display = 'flex';
        okBtn.focus();
    });
}

document.addEventListener('DOMContentLoaded', () => {
    adminOzetGetir();
    adminSiparisleriGetir();
    adminStokGetir();
    adminQrKayitlariGetir();
});

// 1. FİNANS VE ÖZET VERİLERİNİ ÇEK
async function adminOzetGetir() {
    try {
        const response = await fetch(`${API_URL}/api/admin/ozet`, {
            headers: getAuthHeaders(),
            credentials: 'include'
        });
        if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.hata || "API hatası");
        }
        const data = await response.json();

        const gelirEl = document.getElementById('ozetGelir');
        const bekleyenEl = document.getElementById('ozetBekleyen');
        const kritikEl = document.getElementById('ozetKritik');

        if (gelirEl) gelirEl.textContent = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(data.ToplamGelir || 0);
        if (bekleyenEl) bekleyenEl.textContent = `${data.BekleyenSiparis ?? 0} Adet`;
        if (kritikEl) kritikEl.textContent = `${data.KritikStok ?? 0} Ürün`;
    } catch (err) {
        console.error("Özet çekilemedi:", err);
        showAdminToast("Yetkisiz erişim: " + err.message, true);
        setTimeout(() => { window.location.href = "index.html"; }, 1200);
    }
}

// 2. TÜM MÜŞTERİ SİPARİŞLERİNİ ÇEK (STANDART DURUM + KARGO)
async function adminSiparisleriGetir() {
    const dashboardBody = document.getElementById('dashboardSiparisBody');
    const detayBody = document.getElementById('siparislerDetayBody');

    try {
        const response = await fetch(`${API_URL}/api/admin/siparisler`, {
            headers: getAuthHeaders(),
            credentials: 'include'
        });
        if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.hata || "Bilinmeyen API Hatası");
        }

        const siparisler = await response.json();

        if (!Array.isArray(siparisler) || siparisler.length === 0) {
            const emptyRow = '<tr><td colspan="6" style="text-align:center; color:var(--muted);">Henüz sipariş yok.</td></tr>';
            if (dashboardBody) dashboardBody.innerHTML = emptyRow;
            if (detayBody) detayBody.innerHTML = emptyRow;
            return;
        }

        const renderRows = (rows) => rows.map(s => {
            const durum = s.SiparisDurumu || 'Yeni';
            let renk = '#10b981';
            if (durum === 'Yeni' || durum === 'Hazırlanıyor' || durum === 'Ödeme Bekliyor') renk = '#f59e0b';
            if (durum === 'İptal') renk = '#ef4444';

            const tarih = new Date(s.SiparisTarihi).toLocaleDateString('tr-TR');
            const kargoBilgi = s.TakipKodu
                ? `<div style="font-size:11px; color:var(--muted); margin-top:4px;">${escapeHtml(s.KargoFirmasi || '')} &bull; <span style="color:var(--active); font-family:monospace;">${escapeHtml(s.TakipKodu)}</span></div>`
                : '';
            const qrBilgi = Number(s.QrSayisi || 0) > 0
                ? `<span style="font-size:10px; color:var(--active); margin-left:6px; border:1px solid rgba(204,167,106,0.4); padding:1px 5px; border-radius:4px;">${Number(s.QrSayisi)} QR</span>`
                : '';

            const kargoDisabled = (durum === 'İptal' || durum === 'Ödeme Bekliyor') ? 'disabled style="opacity:0.4; cursor:not-allowed;"' : '';

            return `
                <tr>
                    <td style="font-weight:bold;">#${Number(s.SiparisID)}${qrBilgi}</td>
                    <td>${escapeHtml(s.AdSoyad)}</td>
                    <td>${tarih}</td>
                    <td style="font-weight:bold; color:var(--active);">${new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(s.ToplamTutar)}</td>
                    <td>
                        <span style="color: ${renk}; border:1px solid ${renk}; padding:3px 9px; border-radius:12px; font-size:11px; font-weight:700;">${escapeHtml(durum)}</span>
                        ${kargoBilgi}
                    </td>
                    <td>
                        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                            <select class="admin-select" aria-label="Sipariş #${Number(s.SiparisID)} durumu" onchange="durumGuncelle('${Number(s.SiparisID)}', this.value)">
                                <option value="">Durum Seç...</option>
                                <option value="Yeni" ${durum === 'Yeni' ? 'selected' : ''}>Yeni</option>
                                <option value="Hazırlanıyor" ${durum === 'Hazırlanıyor' ? 'selected' : ''}>Hazırlanıyor</option>
                                <option value="Kargolandı" ${durum === 'Kargolandı' ? 'selected' : ''}>Kargolandı</option>
                                <option value="Teslim Edildi" ${durum === 'Teslim Edildi' ? 'selected' : ''}>Teslim Edildi</option>
                                <option value="İptal" ${durum === 'İptal' ? 'selected' : ''}>İptal</option>
                            </select>
                            <button type="button" class="admin-btn-sm" ${kargoDisabled} onclick="openKargoModal(${Number(s.SiparisID)}, '${escapeHtml(s.KargoFirmasi || 'Yurtiçi Kargo')}', '${escapeHtml(s.TakipKodu || '')}')">
                                ${s.TakipKodu ? 'Kargo Düzenle' : 'Kargo Gir'}
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        if (dashboardBody) dashboardBody.innerHTML = renderRows(siparisler.slice(0, 10));
        if (detayBody) detayBody.innerHTML = renderRows(siparisler);
    } catch (err) {
        console.error("Siparişler çekilemedi:", err);
        const errRow = `<tr><td colspan="6" style="color:#ef4444; text-align:center;">Hata: ${escapeHtml(err.message)}</td></tr>`;
        if (dashboardBody) dashboardBody.innerHTML = errRow;
        if (detayBody) detayBody.innerHTML = errRow;
    }
}

// 3. GERÇEK STOK VERİLERİNİ ÇEK VE CANLI GÜNCELLE
async function adminStokGetir() {
    const tbody = document.getElementById('adminStokBody');
    if (!tbody) return;

    try {
        const response = await fetch(`${API_URL}/api/admin/stok`, {
            headers: getAuthHeaders(),
            credentials: 'include'
        });
        if (!response.ok) throw new Error("Stok API hatası");
        const stoklar = await response.json();

        tbody.innerHTML = stoklar.map(s => {
            const id = Number(s.ParfumID);
            const kalan = Number(s.Kalan_Stok_ml ?? 0);
            const anaHacim = Number(s.Ana_Sise_Hacmi_ml ?? 0);
            const kritik = kalan < 50;
            const durumHTML = kritik
                ? `<span style="color:#ef4444; border:1px solid #ef4444; padding:3px 8px; border-radius:12px; font-size:11px; font-weight:700;">Kritik</span>`
                : `<span style="color:#10b981; border:1px solid #10b981; padding:3px 8px; border-radius:12px; font-size:11px; font-weight:700;">Yeterli</span>`;

            return `
                <tr>
                    <td style="font-weight:bold;">${escapeHtml(s.Marka)} - ${escapeHtml(s.Ad)}</td>
                    <td style="color:var(--muted);">${escapeHtml(s.KategoriAdi || 'Niş Parfüm')}</td>
                    <td style="font-family:monospace; font-size:12px; color:var(--active);">${escapeHtml(s.BatchKodu || '—')}</td>
                    <td style="color:${kritik ? '#ef4444' : 'var(--text)'}; font-weight:bold;">
                        ${kalan} ml <span style="color:var(--muted); font-weight:400; font-size:11px;">/ ${anaHacim} ml</span>
                    </td>
                    <td>${durumHTML}</td>
                    <td>
                        <div class="stock-edit-wrap">
                            <input type="number" id="stokEkle-${id}" class="stock-ml-input" value="${anaHacim || 100}" min="-5000" max="10000" aria-label="${escapeHtml(s.Ad)} ml değişikliği" title="Eklenecek (+) veya düşülecek (-) ml">
                            <button type="button" class="admin-btn-sm" onclick="adminStokEkle(${id})">+ml Ekle</button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    } catch (err) {
        console.error("Stok çekilemedi:", err);
        tbody.innerHTML = `<tr><td colspan="6" style="color:#ef4444; text-align:center;">Stok verisi alınamadı: ${escapeHtml(err.message)}</td></tr>`;
    }
}

async function adminStokEkle(parfumID) {
    const input = document.getElementById(`stokEkle-${parfumID}`);
    if (!input) return;
    const ekleMl = parseInt(input.value, 10);
    if (!Number.isInteger(ekleMl) || ekleMl === 0) {
        showAdminToast("Lütfen 0 dışında geçerli bir tamsayı ml değeri girin.", true);
        return;
    }

    try {
        const response = await fetch(`${API_URL}/api/admin/stok/${parfumID}`, {
            method: 'PATCH',
            headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
            credentials: 'include',
            body: JSON.stringify({ ekleMl })
        });
        const data = await response.json();
        if (response.ok) {
            showAdminToast(data.mesaj || "Stok güncellendi.");
            adminStokGetir();
            adminOzetGetir();
        } else {
            showAdminToast(data.hata || "Stok güncellenemedi.", true);
        }
    } catch (err) {
        showAdminToast("Sunucu bağlantı hatası.", true);
    }
}

// 4. SİPARİŞ DURUMU GÜNCELLEME
async function durumGuncelle(siparisID, yeniDurum) {
    if (!yeniDurum) return;
    const onay = await showAdminConfirm(
        "Sipariş Durumu Güncelle",
        `#${siparisID} numaralı siparişin durumu "${yeniDurum}" olarak güncellensin mi?`
    );
    if (!onay) {
        adminSiparisleriGetir();
        return;
    }

    try {
        const response = await fetch(`${API_URL}/api/admin/siparis-guncelle`, {
            method: 'POST',
            headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
            credentials: 'include',
            body: JSON.stringify({ siparisID: Number(siparisID), yeniDurum })
        });
        const data = await response.json();
        if (response.ok) {
            showAdminToast(`#${siparisID} sipariş durumu "${yeniDurum}" olarak güncellendi.`);
            adminOzetGetir();
            adminSiparisleriGetir();
        } else {
            showAdminToast("Güncelleme başarısız: " + (data.hata || ''), true);
        }
    } catch (e) {
        showAdminToast("Sunucu bağlantı hatası.", true);
    }
}

// 5. KARGO TAKİP MODALI VE KAYIT
function openKargoModal(siparisID, firma, takipKodu) {
    document.getElementById('kargoModalSiparisID').value = siparisID;
    document.getElementById('kargoModalSiparisText').textContent = `#${siparisID}`;
    document.getElementById('kargoFirmaInput').value = firma || 'Yurtiçi Kargo';
    document.getElementById('kargoTakipInput').value = takipKodu || '';
    document.getElementById('kargoModalOverlay').style.display = 'flex';
}

function closeKargoModal() {
    document.getElementById('kargoModalOverlay').style.display = 'none';
}

async function kargoBilgisiKaydet() {
    const siparisID = Number(document.getElementById('kargoModalSiparisID').value);
    const kargoFirmasi = document.getElementById('kargoFirmaInput').value.trim();
    const takipKodu = document.getElementById('kargoTakipInput').value.trim();

    if (!siparisID || !kargoFirmasi || !takipKodu) {
        showAdminToast("Lütfen kargo firması ve takip kodunu eksiksiz girin.", true);
        return;
    }

    try {
        const response = await fetch(`${API_URL}/api/admin/kargo`, {
            method: 'POST',
            headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
            credentials: 'include',
            body: JSON.stringify({ siparisID, kargoFirmasi, takipKodu })
        });
        const data = await response.json();
        if (response.ok) {
            showAdminToast(data.mesaj || "Kargo bilgisi kaydedildi.");
            closeKargoModal();
            adminOzetGetir();
            adminSiparisleriGetir();
        } else {
            showAdminToast(data.hata || "Kargo kaydedilemedi.", true);
        }
    } catch (err) {
        showAdminToast("Sunucu bağlantı hatası.", true);
    }
}

// 6. GERÇEK QR ORİJİNALLİK MERKEZİ & TERMAL ETİKET
async function adminQrKayitlariGetir() {
    const tbody = document.getElementById('adminQrTableBody');
    if (!tbody) return;

    try {
        const response = await fetch(`${API_URL}/api/admin/qr-kayitlari`, {
            headers: getAuthHeaders(),
            credentials: 'include'
        });
        if (!response.ok) throw new Error("QR kayıtları alınamadı");
        const kayitlar = await response.json();
        adminQrCache = Array.isArray(kayitlar) ? kayitlar : [];

        if (adminQrCache.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--muted);">Henüz QR kaydı yok.</td></tr>';
            return;
        }

        tbody.innerHTML = adminQrCache.map((q, idx) => {
            const tarama = Number(q.TaramaSayisi || 0);
            const uyari = tarama >= 5;
            const taramaBadge = uyari
                ? `<span style="color:#f59e0b; font-weight:800;">UYARI (${tarama})</span>`
                : `<span style="color:#10b981; font-weight:700;">${tarama}</span>`;

            return `
                <tr>
                    <td style="font-weight:700;">#${Number(q.SiparisID)}</td>
                    <td>${escapeHtml(q.Marka)} - ${escapeHtml(q.ParfumAdi)} <span style="color:var(--active); font-weight:700;">(${Number(q.Hacim_ml)}ml)</span></td>
                    <td style="font-family:monospace; font-size:11px; color:var(--muted);">${escapeHtml(q.BatchKodu)}</td>
                    <td>${taramaBadge}</td>
                    <td>
                        <button type="button" class="admin-btn-sm" onclick="adminQrEtiketOnizle(${idx})">Etiket</button>
                    </td>
                </tr>
            `;
        }).join('');

        adminQrEtiketOnizle(0);
    } catch (err) {
        console.error("QR listesi hatası:", err);
        tbody.innerHTML = `<tr><td colspan="5" style="color:#ef4444; text-align:center;">${escapeHtml(err.message)}</td></tr>`;
    }
}

function adminQrEtiketOnizle(index) {
    const q = adminQrCache[index];
    if (!q) return;

    const verifyUrl = `${window.location.origin}/verify.html?token=${encodeURIComponent(q.Token)}`;
    const qrBox = document.getElementById('thermalQrCanvas');
    const labelEl = document.getElementById('printableLabel');
    const placeholder = document.getElementById('qrLabelPlaceholder');
    const actionsEl = document.getElementById('qrLabelActions');

    qrBox.innerHTML = '';
    new QRCode(qrBox, {
        text: verifyUrl,
        width: 96,
        height: 96,
        colorDark: "#000000",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.M
    });

    document.getElementById('thermalTitle').textContent = `${q.Marka} ${q.ParfumAdi} (${Number(q.Hacim_ml)} ml)`;
    document.getElementById('thermalBatch').textContent = q.BatchKodu || '—';
    document.getElementById('thermalDate').textContent = q.DolumTarihi ? new Date(q.DolumTarihi).toLocaleDateString('tr-TR') : '—';
    document.getElementById('thermalOrder').textContent = `#${Number(q.SiparisID)}`;
    document.getElementById('thermalTokenShort').textContent = String(q.Token || '').slice(0, 10).toUpperCase();
    document.getElementById('qrVerifyOpenLink').href = verifyUrl;

    if (placeholder) placeholder.style.display = 'none';
    if (labelEl) labelEl.style.display = 'grid';
    if (actionsEl) actionsEl.style.display = 'flex';
}

async function adminSiparisQrUret() {
    const input = document.getElementById('qrSiparisIdInput');
    const siparisID = parseInt(input ? input.value : '', 10);
    if (!Number.isInteger(siparisID) || siparisID <= 0) {
        showAdminToast("Lütfen geçerli bir Sipariş No girin.", true);
        return;
    }

    try {
        const response = await fetch(`${API_URL}/api/admin/qr-olustur`, {
            method: 'POST',
            headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
            credentials: 'include',
            body: JSON.stringify({ siparisID })
        });
        const data = await response.json();
        if (response.ok) {
            showAdminToast(data.mesaj || "QR kaydı oluşturuldu.");
            if (input) input.value = '';
            adminQrKayitlariGetir();
            adminSiparisleriGetir();
        } else {
            showAdminToast(data.hata || "QR üretilemedi.", true);
        }
    } catch (err) {
        showAdminToast("Sunucu bağlantı hatası.", true);
    }
}
