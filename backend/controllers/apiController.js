const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const xss = require('xss');
const { sql, poolPromise } = require('../config/db');
const { JWT_SECRET } = require('../middlewares/authMiddleware');

const OTP_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const FREE_SHIPPING_THRESHOLD = 2000;
const SHIPPING_FEE = 95;
const QR_DUPLICATE_SCAN_THRESHOLD = 5;
const ALLOWED_ORDER_STATUSES = ['Ödeme Bekliyor', 'Yeni', 'Hazırlanıyor', 'Kargolandı', 'Teslim Edildi', 'İptal'];

// Webhook imza anahtarı (ayrı env tanımlı değilse JWT_SECRET'tan deterministik türetilir)
const PAYMENT_HMAC_SECRET =
    process.env.PAYMENT_HMAC_SECRET && process.env.PAYMENT_HMAC_SECRET.trim().length >= 16
        ? process.env.PAYMENT_HMAC_SECRET.trim()
        : crypto.createHash('sha256').update(`${JWT_SECRET}:karekoku-payment-hmac`).digest('hex');

// Global SMTP Transporter (soket sızıntısını önlemek için tek örnek)
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});

const EMAIL_FROM = process.env.EMAIL_FROM || `"KareKoku Destek" <${process.env.EMAIL_USER || 'infokarekoku@gmail.com'}>`;

function sanitizeText(value, maxLen = 500) {
    if (typeof value !== 'string') return '';
    return xss(value.trim()).slice(0, maxLen);
}

function isValidEmail(email) {
    return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 255;
}

function parsePositiveInt(val) {
    const num = Number(val);
    return Number.isInteger(num) && num > 0 ? num : null;
}

function generateSecureOtp() {
    return crypto.randomInt(100000, 1000000).toString();
}

function generateQrToken() {
    return crypto.randomBytes(16).toString('hex'); // 128-bit kriptografik token (32 hex)
}

function signPaymentPayload(merchantOid, totalKurus, status) {
    return crypto
        .createHmac('sha256', PAYMENT_HMAC_SECRET)
        .update(`${merchantOid}|${totalKurus}|${status}`)
        .digest('hex');
}

function timingSafeCompare(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
}

function getAuthCookieOptions() {
    return {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000
    };
}

async function safeBcryptCompare(plain, storedHash) {
    if (typeof plain !== 'string' || typeof storedHash !== 'string') return false;
    if (!storedHash.startsWith('$2a$') && !storedHash.startsWith('$2b$') && !storedHash.startsWith('$2y$')) {
        return false;
    }
    return bcrypt.compare(plain, storedHash);
}

// Sepet doğrulama + sunucu tarafı fiyat/kupon/kargo/stok hazırlığı
async function prepareOrderInTransaction(transaction, kullaniciID, payload, { consumeImmediately }) {
    const sehir = sanitizeText(payload.sehir, 50);
    const ilce = sanitizeText(payload.ilce, 50);
    const mahalle = sanitizeText(payload.mahalle || 'Belirtilmedi', 50);
    const acikAdres = sanitizeText(payload.acikAdres, 255);
    const telefon = sanitizeText(payload.telefon || '', 20);
    const kuponKodu = payload.kuponKodu ? sanitizeText(payload.kuponKodu, 50).toUpperCase() : null;
    const rawSepet = payload.sepet;

    if (!sehir || !ilce || !acikAdres) {
        const err = new Error('Teslimat adresi eksiksiz doldurulmalıdır!');
        err.statusCode = 400;
        throw err;
    }
    if (!Array.isArray(rawSepet) || rawSepet.length === 0 || rawSepet.length > 50) {
        const err = new Error('Sepet boş veya geçersiz!');
        err.statusCode = 400;
        throw err;
    }

    const sepet = [];
    for (const item of rawSepet) {
        const id = parsePositiveInt(item && item.id);
        const ml = parsePositiveInt(item && item.ml);
        const adet = parsePositiveInt(item && item.adet);
        if (!id || !ml || !adet || adet > 50) {
            const err = new Error('Sepette geçersiz ürün, hacim veya adet bilgisi tespit edildi!');
            err.statusCode = 400;
            throw err;
        }
        sepet.push({ id, ml, adet });
    }

    const uniqueParfumIds = [...new Set(sepet.map(u => u.id))];

    // 1. Adres kontrol / kayıt
    const checkAdresRes = await new sql.Request(transaction)
        .input('KullaniciID', sql.Int, kullaniciID)
        .input('Sehir', sql.NVarChar(50), sehir)
        .input('Ilce', sql.NVarChar(50), ilce)
        .input('Mahalle', sql.NVarChar(50), mahalle)
        .input('AcikAdres', sql.NVarChar(255), acikAdres)
        .query(`
            SELECT AdresID FROM Adres_Tablosu
            WHERE KullaniciID = @KullaniciID AND Sehir = @Sehir AND Ilce = @Ilce
              AND Mahalle = @Mahalle AND AcikAdres = @AcikAdres
        `);

    let adresID;
    if (checkAdresRes.recordset.length > 0) {
        adresID = Number(checkAdresRes.recordset[0].AdresID);
    } else {
        const adresRes = await new sql.Request(transaction)
            .input('KullaniciID', sql.Int, kullaniciID)
            .input('Sehir', sql.NVarChar(50), sehir)
            .input('Ilce', sql.NVarChar(50), ilce)
            .input('Mahalle', sql.NVarChar(50), mahalle)
            .input('AcikAdres', sql.NVarChar(255), acikAdres)
            .input('Telefon', sql.NVarChar(20), telefon || null)
            .query(`
                INSERT INTO Adres_Tablosu (KullaniciID, Sehir, Ilce, Mahalle, AcikAdres, Telefon)
                OUTPUT INSERTED.AdresID
                VALUES (@KullaniciID, @Sehir, @Ilce, @Mahalle, @AcikAdres, @Telefon)
            `);
        adresID = Number(adresRes.recordset[0].AdresID);
    }

    // 2. Parametreli IN sorgusu (SQL Injection korumalı)
    const requestTopluStok = new sql.Request(transaction);
    const paramNames = uniqueParfumIds.map((pid, idx) => {
        const paramName = `pid${idx}`;
        requestTopluStok.input(paramName, sql.Int, pid);
        return `@${paramName}`;
    });

    const stokVeFiyatRes = await requestTopluStok.query(`
        SELECT
            p.ParfumID,
            p.Ad,
            p.Bir_ml_Maliyeti,
            p.Kalan_Stok_ml,
            pf.SatisID,
            pf.Hacim_ml,
            pf.SatisFiyati
        FROM Parfumler p
        LEFT JOIN Parfum_Fiyatlari pf ON p.ParfumID = pf.ParfumID
        WHERE p.ParfumID IN (${paramNames.join(', ')})
    `);

    const dbVerileri = stokVeFiyatRes.recordset;

    // 3. Stok, birim fiyat ve gerçek maliyet hesabı
    const toplamMlByParfum = new Map();
    const islenmisKalemler = [];
    let araToplam = 0;

    for (const urun of sepet) {
        const dbParfumRows = dbVerileri.filter(d => Number(d.ParfumID) === urun.id);
        if (dbParfumRows.length === 0) {
            throw new Error(`Geçersiz ürün (ID: ${urun.id})!`);
        }

        const parfumInfo = dbParfumRows[0];
        const dbFiyat = dbParfumRows.find(d => Number(d.Hacim_ml) === urun.ml && d.SatisID !== null);
        if (!dbFiyat) {
            throw new Error(`${parfumInfo.Ad} için ${urun.ml}ml satış seçeneği bulunamadı!`);
        }

        const istenenMl = urun.ml * urun.adet;
        const birikmisMl = (toplamMlByParfum.get(urun.id) || 0) + istenenMl;
        toplamMlByParfum.set(urun.id, birikmisMl);

        if (Number(parfumInfo.Kalan_Stok_ml) < birikmisMl) {
            throw new Error(`${parfumInfo.Ad} için yeterli stok bulunmuyor! (Mevcut: ${parfumInfo.Kalan_Stok_ml}ml)`);
        }

        const gercekSatisFiyati = Number(dbFiyat.SatisFiyati);
        const gercekBirimMaliyet = Number((Number(parfumInfo.Bir_ml_Maliyeti) * urun.ml).toFixed(2));
        araToplam += gercekSatisFiyati * urun.adet;

        islenmisKalemler.push({
            parfumID: urun.id,
            parfumAdi: parfumInfo.Ad,
            satisID: Number(dbFiyat.SatisID),
            ml: urun.ml,
            adet: urun.adet,
            satisFiyati: gercekSatisFiyati,
            birimMaliyet: gercekBirimMaliyet
        });
    }

    // 4. Kupon doğrulama (ödeme bekleniyorsa sadece doğrula; anlık siparişte atomik düş)
    let indirimMiktari = 0;
    if (kuponKodu) {
        let kuponRow;
        if (consumeImmediately) {
            const kuponUpdateRes = await new sql.Request(transaction)
                .input('kod', sql.NVarChar(50), kuponKodu)
                .query(`
                    UPDATE Kuponlar
                    SET KullanilanMiktar = KullanilanMiktar + 1,
                        Durum = CASE WHEN KullanilanMiktar + 1 >= KullanimSiniri THEN N'Kullanıldı' ELSE Durum END
                    OUTPUT INSERTED.IndirimTipi, INSERTED.IndirimDegeri
                    WHERE Kod = @kod
                      AND Durum = N'Aktif'
                      AND KullanilanMiktar < KullanimSiniri
                      AND BitisTarihi >= GETDATE()
                `);
            kuponRow = kuponUpdateRes.recordset[0];
        } else {
            const kuponCheckRes = await new sql.Request(transaction)
                .input('kod', sql.NVarChar(50), kuponKodu)
                .query(`
                    SELECT IndirimTipi, IndirimDegeri
                    FROM Kuponlar
                    WHERE Kod = @kod
                      AND Durum = N'Aktif'
                      AND KullanilanMiktar < KullanimSiniri
                      AND BitisTarihi >= GETDATE()
                `);
            kuponRow = kuponCheckRes.recordset[0];
        }

        if (!kuponRow) {
            throw new Error('Kupon geçersiz, süresi dolmuş veya kullanım limiti dolmuş!');
        }

        const deger = Number(kuponRow.IndirimDegeri);
        if (kuponRow.IndirimTipi === 'Yuzde') {
            indirimMiktari = (araToplam * deger) / 100;
        } else if (kuponRow.IndirimTipi === 'Tutar') {
            if (araToplam < deger * 2) {
                throw new Error(`Bu kuponu kullanabilmek için sepet tutarınız en az ${deger * 2} TL olmalıdır!`);
            }
            indirimMiktari = Math.min(deger, araToplam);
        }
    }

    const indirimliToplam = Math.max(0, araToplam - indirimMiktari);
    const kargoUcreti = indirimliToplam >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;
    const gercekToplamTutar = Number((indirimliToplam + kargoUcreti).toFixed(2));

    return {
        adresID,
        kuponKodu,
        islenmisKalemler,
        araToplam: Number(araToplam.toFixed(2)),
        indirimMiktari: Number(indirimMiktari.toFixed(2)),
        kargoUcreti,
        gercekToplamTutar
    };
}

// Bir parfüm için aktif Flakon_Batch ID bul (yoksa otomatik oluştur)
async function getOrCreateActiveBatchId(transaction, parfumID) {
    const batchRes = await new sql.Request(transaction)
        .input('pid', sql.Int, parfumID)
        .query('SELECT TOP 1 BatchID FROM Flakon_Batch WHERE ParfumID = @pid AND AktifMi = 1 ORDER BY BatchID DESC');

    if (batchRes.recordset.length > 0) {
        return Number(batchRes.recordset[0].BatchID);
    }

    const batchKodu = `KK-${new Date().getFullYear()}-B${String(parfumID).padStart(3, '0')}-${crypto.randomInt(10, 99)}`;
    const ins = await new sql.Request(transaction)
        .input('pid', sql.Int, parfumID)
        .input('kod', sql.NVarChar(50), batchKodu)
        .input('notu', sql.NVarChar(255), 'Avrupa B2B Faturalı Orijinal Flakon — Steril Peristaltik Dolum')
        .query(`
            INSERT INTO Flakon_Batch (ParfumID, BatchKodu, OrijinallikNotu, AktifMi)
            OUTPUT INSERTED.BatchID
            VALUES (@pid, @kod, @notu, 1)
        `);
    return Number(ins.recordset[0].BatchID);
}

// HMAC-SHA256 doğrulamalı + Idempotent PayTR Sandbox Callback işleyici
async function processPaymentCallback({ merchantOid, totalKurus, status, signature }) {
    const cleanOid = sanitizeText(merchantOid, 50);
    const normalizedStatus = typeof status === 'string' ? status.trim().toLowerCase() : '';
    const parsedKurus = Number(totalKurus);

    if (!cleanOid || !Number.isInteger(parsedKurus) || parsedKurus < 0 || !['success', 'failed'].includes(normalizedStatus)) {
        return { httpStatus: 400, body: { hata: 'Geçersiz ödeme callback parametreleri!' } };
    }

    const expectedSig = signPaymentPayload(cleanOid, parsedKurus, normalizedStatus);
    if (!timingSafeCompare(String(signature || ''), expectedSig)) {
        return { httpStatus: 403, body: { hata: 'Geçersiz HMAC-SHA256 ödeme imzası! Webhook reddedildi.' } };
    }

    const pool = await poolPromise;
    const transaction = new sql.Transaction(pool);
    await transaction.begin();

    try {
        // Satır kilidi ile eşzamanlı mükerrer webhook çağrılarına karşı koruma
        const payRes = await new sql.Request(transaction)
            .input('oid', sql.NVarChar(50), cleanOid)
            .query(`
                SELECT
                    od.OdemeDetayID,
                    od.SiparisID,
                    od.Durum AS OdemeDurumu,
                    s.ToplamTutar,
                    s.SiparisDurumu,
                    s.KuponKodu
                FROM Odeme_Detay od WITH (UPDLOCK, ROWLOCK)
                INNER JOIN Siparisler s WITH (UPDLOCK, ROWLOCK) ON od.SiparisID = s.SiparisID
                WHERE od.PayTR_IslemNo = @oid
            `);

        if (payRes.recordset.length === 0) {
            await transaction.rollback();
            return { httpStatus: 404, body: { hata: 'Ödeme oturumu bulunamadı!' } };
        }

        const kayit = payRes.recordset[0];
        const siparisID = Number(kayit.SiparisID);

        // IDEMPOTENCY: Daha önce tamamlandıysa tekrar stok düşme / QR üretme
        if (kayit.OdemeDurumu === 'Başarılı') {
            const mevcutQrRes = await new sql.Request(transaction)
                .input('sid', sql.Int, siparisID)
                .query(`
                    SELECT q.Token
                    FROM QR_Orijinallik q
                    INNER JOIN Siparis_Detay sd ON q.SiparisDetayID = sd.SiparisDetayID
                    WHERE sd.SiparisID = @sid
                `);
            await transaction.commit();
            return {
                httpStatus: 200,
                body: {
                    status: 'OK',
                    idempotent: true,
                    siparisID,
                    merchantOid: cleanOid,
                    qrKodlari: mevcutQrRes.recordset.map(x => x.Token),
                    mesaj: 'Bu ödeme daha önce onaylandı (idempotent yanıt).'
                }
            };
        }

        if (kayit.OdemeDurumu === 'Başarısız') {
            await transaction.commit();
            return {
                httpStatus: 200,
                body: {
                    status: 'FAILED',
                    idempotent: true,
                    siparisID,
                    merchantOid: cleanOid,
                    mesaj: 'Bu ödeme daha önce başarısız olarak işaretlendi.'
                }
            };
        }

        // Tutar uyuşmazlığı koruması
        const expectedKurus = Math.round(Number(kayit.ToplamTutar) * 100);
        if (expectedKurus !== parsedKurus) {
            await transaction.rollback();
            return { httpStatus: 400, body: { hata: 'Ödeme tutarı sipariş tutarıyla uyuşmuyor!' } };
        }

        if (normalizedStatus === 'failed') {
            await new sql.Request(transaction)
                .input('oid', sql.NVarChar(50), cleanOid)
                .query("UPDATE Odeme_Detay SET Durum = N'Başarısız', KomisyonKesinti = 0 WHERE PayTR_IslemNo = @oid");

            await new sql.Request(transaction)
                .input('sid', sql.Int, siparisID)
                .query("UPDATE Siparisler SET SiparisDurumu = N'İptal' WHERE SiparisID = @sid");

            await transaction.commit();
            return {
                httpStatus: 200,
                body: {
                    status: 'FAILED',
                    idempotent: false,
                    siparisID,
                    merchantOid: cleanOid,
                    mesaj: 'Ödeme reddedildi; sipariş iptal edildi ve stok düşülmedi.'
                }
            };
        }

        // BAŞARILI ÖDEME: Atomik stok düşümü + kupon kullanım artışı + QR token üretimi
        const detayRes = await new sql.Request(transaction)
            .input('sid', sql.Int, siparisID)
            .query(`
                SELECT
                    sd.SiparisDetayID,
                    sd.Adet,
                    pf.ParfumID,
                    pf.Hacim_ml,
                    p.Ad AS ParfumAdi
                FROM Siparis_Detay sd
                INNER JOIN Parfum_Fiyatlari pf ON sd.SatisID = pf.SatisID
                INNER JOIN Parfumler p ON pf.ParfumID = p.ParfumID
                WHERE sd.SiparisID = @sid
            `);

        const generatedQrs = [];

        for (const row of detayRes.recordset) {
            const parfumID = Number(row.ParfumID);
            const siparisDetayID = Number(row.SiparisDetayID);
            const adet = Number(row.Adet);
            const dusulecekMl = Number(row.Hacim_ml) * adet;

            const stokUpdate = await new sql.Request(transaction)
                .input('dus', sql.Int, dusulecekMl)
                .input('pid', sql.Int, parfumID)
                .query(`
                    UPDATE Parfumler
                    SET Kalan_Stok_ml = Kalan_Stok_ml - @dus
                    WHERE ParfumID = @pid AND Kalan_Stok_ml >= @dus
                `);

            if (stokUpdate.rowsAffected[0] === 0) {
                throw new Error(`${row.ParfumAdi} için ödeme onayı sırasında stok yetersiz kaldı!`);
            }

            const batchID = await getOrCreateActiveBatchId(transaction, parfumID);
            for (let i = 0; i < adet; i++) {
                const token = generateQrToken();
                await new sql.Request(transaction)
                    .input('token', sql.NVarChar(64), token)
                    .input('sdid', sql.Int, siparisDetayID)
                    .input('bid', sql.Int, batchID)
                    .query(`
                        INSERT INTO QR_Orijinallik (Token, SiparisDetayID, BatchID, DolumTarihi, TaramaSayisi)
                        VALUES (@token, @sdid, @bid, GETDATE(), 0)
                    `);
                generatedQrs.push(token);
            }
        }

        if (kayit.KuponKodu) {
            const kuponUpd = await new sql.Request(transaction)
                .input('kod', sql.NVarChar(50), kayit.KuponKodu)
                .query(`
                    UPDATE Kuponlar
                    SET KullanilanMiktar = KullanilanMiktar + 1,
                        Durum = CASE WHEN KullanilanMiktar + 1 >= KullanimSiniri THEN N'Kullanıldı' ELSE Durum END
                    WHERE Kod = @kod
                      AND Durum = N'Aktif'
                      AND KullanilanMiktar < KullanimSiniri
                      AND BitisTarihi >= GETDATE()
                `);
            if (kuponUpd.rowsAffected[0] === 0) {
                throw new Error('Siparişte kullanılan kuponun geçerliliği veya kullanım limiti doldu!');
            }
        }

        await new sql.Request(transaction)
            .input('oid', sql.NVarChar(50), cleanOid)
            .query("UPDATE Odeme_Detay SET Durum = N'Başarılı' WHERE PayTR_IslemNo = @oid");

        await new sql.Request(transaction)
            .input('sid', sql.Int, siparisID)
            .query("UPDATE Siparisler SET SiparisDurumu = N'Yeni' WHERE SiparisID = @sid");

        await transaction.commit();
        return {
            httpStatus: 200,
            body: {
                status: 'OK',
                idempotent: false,
                siparisID,
                merchantOid: cleanOid,
                qrKodlari: generatedQrs,
                mesaj: 'Ödeme doğrulandı, stok düşüldü ve QR orijinallik belgeleri üretildi.'
            }
        };
    } catch (err) {
        await transaction.rollback();
        console.error('Payment Callback Hatası:', err.message);
        return { httpStatus: 409, body: { hata: err.message || 'Ödeme onaylanırken hata oluştu!' } };
    }
}

const apiController = {
    // ==========================================
    // 1. KULLANICI KAYDI (REGISTER + OTP)
    // ==========================================
    register: async (req, res) => {
        const adSoyad = sanitizeText(req.body.adSoyad, 100);
        const email = sanitizeText(req.body.email, 255).toLowerCase();
        const telefon = sanitizeText(req.body.telefon || '', 18);
        const sifre = typeof req.body.sifre === 'string' ? req.body.sifre : '';

        if (!adSoyad || !email || !sifre) {
            return res.status(400).json({ hata: 'Ad Soyad, E-posta ve Şifre alanları zorunludur!' });
        }
        if (!isValidEmail(email)) {
            return res.status(400).json({ hata: 'Lütfen geçerli bir e-posta adresi girin!' });
        }
        if (sifre.length < 6) {
            return res.status(400).json({ hata: 'Şifreniz en az 6 karakter olmalıdır!' });
        }

        try {
            const pool = await poolPromise;
            const checkUser = await pool.request()
                .input('email', sql.NVarChar(255), email)
                .query('SELECT KullaniciID FROM Kullanicilar WHERE Email = @email');

            if (checkUser.recordset.length > 0) {
                return res.status(400).json({ hata: 'Bu e-posta adresi zaten kullanılıyor!' });
            }

            const hashedPassword = await bcrypt.hash(sifre, 10);
            const onayKodu = generateSecureOtp();

            const transaction = new sql.Transaction(pool);
            await transaction.begin();

            try {
                await new sql.Request(transaction)
                    .input('adSoyad', sql.NVarChar(100), adSoyad)
                    .input('email', sql.NVarChar(255), email)
                    .input('telefon', sql.NVarChar(18), telefon || null)
                    .input('sifre', sql.NVarChar(255), hashedPassword)
                    .input('onayKodu', sql.NVarChar(10), onayKodu)
                    .input('ttl', sql.Int, OTP_TTL_MINUTES)
                    .query(`
                        INSERT INTO Kullanicilar (
                            AdSoyad, Email, Telefon, Sifre, MailOnayliMi,
                            OnayKodu, OnayKoduSuresi, OnayKoduDenemeSayisi, Yetki
                        )
                        VALUES (
                            @adSoyad, @email, @telefon, @sifre, 0,
                            @onayKodu, DATEADD(minute, @ttl, GETDATE()), 0, 'User'
                        )
                    `);

                await transporter.sendMail({
                    from: EMAIL_FROM,
                    to: email,
                    subject: 'KareKoku Üyelik Onay Kodu',
                    html: `<h1>Merhaba ${adSoyad},</h1>
                           <p>Aramıza hoş geldiniz! Hesabınızı aktifleştirmek için 6 haneli onay kodunuz:</p>
                           <h2 style="color: #cca76a; font-size: 32px; letter-spacing: 5px;">${onayKodu}</h2>
                           <p>Bu kod ${OTP_TTL_MINUTES} dakika boyunca geçerlidir ve en fazla ${OTP_MAX_ATTEMPTS} kez denenebilir.</p>`
                });

                await transaction.commit();
                res.status(200).json({
                    mesaj: 'Kayıt başarılı! Lütfen e-postanıza gelen onay kodunu girin.',
                    requireOtp: true,
                    tempEmail: email
                });
            } catch (innerErr) {
                await transaction.rollback();
                console.error('Kayıt İşlemi Geri Alındı (Rollback):', innerErr.message);
                res.status(500).json({ hata: 'Kayıt tamamlanamadı. Lütfen e-posta adresinizin doğruluğundan emin olun.' });
            }
        } catch (err) {
            console.error('Kayıt Hatası:', err.message);
            res.status(500).json({ hata: 'Veritabanı hatası!' });
        }
    },

    // ==========================================
    // 2. KULLANICI GİRİŞİ, ÇIKIŞI VE HESAP SİLME (KVKK)
    // ==========================================
    login: async (req, res) => {
        const email = sanitizeText(req.body.email, 255).toLowerCase();
        const sifre = typeof req.body.sifre === 'string' ? req.body.sifre : '';

        if (!email || !sifre) {
            return res.status(400).json({ hata: 'E-posta ve şifre zorunludur!' });
        }

        try {
            const pool = await poolPromise;
            const result = await pool.request()
                .input('email', sql.NVarChar(255), email)
                .query('SELECT KullaniciID, AdSoyad, Email, Sifre, MailOnayliMi, Yetki FROM Kullanicilar WHERE Email = @email');

            if (result.recordset.length === 0) {
                return res.status(401).json({ hata: 'E-posta veya şifre hatalı!' });
            }

            const user = result.recordset[0];
            const isMatch = await safeBcryptCompare(sifre, user.Sifre);
            if (!isMatch) {
                return res.status(401).json({ hata: 'E-posta veya şifre hatalı!' });
            }

            if (!user.MailOnayliMi) {
                return res.status(403).json({
                    hata: 'Hesabınız henüz onaylanmamış! Lütfen e-posta adresinizi doğrulayın.',
                    requireOtp: true,
                    tempEmail: user.Email
                });
            }

            const rol = user.Yetki || 'User';
            const userId = Number(user.KullaniciID);
            const token = jwt.sign(
                { id: userId, email: user.Email, rol },
                JWT_SECRET,
                { expiresIn: '7d' }
            );

            res.cookie('kareToken', token, getAuthCookieOptions());
            res.status(200).json({
                mesaj: 'Giriş başarılı',
                kullanici: user.AdSoyad,
                id: userId,
                email: user.Email,
                mailOnayliMi: Boolean(user.MailOnayliMi),
                token,
                rol
            });
        } catch (err) {
            console.error('Giriş Hatası:', err.message);
            res.status(500).json({ hata: 'Veritabanı hatası!' });
        }
    },

    logout: (req, res) => {
        res.clearCookie('kareToken', {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax'
        });
        res.status(200).json({ mesaj: 'Başarıyla çıkış yapıldı!' });
    },

    hesapSil: async (req, res) => {
        const kullaniciID = Number(req.user.id);
        if (req.params.kullaniciID && parsePositiveInt(req.params.kullaniciID) !== kullaniciID) {
            return res.status(403).json({ hata: 'Yetkisiz işlem! Sadece kendi hesabınızı silebilirsiniz.' });
        }

        try {
            const pool = await poolPromise;
            const transaction = new sql.Transaction(pool);
            await transaction.begin();

            try {
                // Kişisel etkileşim verilerini temizle
                await new sql.Request(transaction)
                    .input('kid', sql.Int, kullaniciID)
                    .query('DELETE FROM Favoriler WHERE KullaniciID = @kid');

                await new sql.Request(transaction)
                    .input('kid', sql.Int, kullaniciID)
                    .query('DELETE FROM StokBildirimleri WHERE KullaniciID = @kid');

                await new sql.Request(transaction)
                    .input('kid', sql.Int, kullaniciID)
                    .query('DELETE FROM Yorumlar WHERE KullaniciID = @kid');

                // Siparişe bağlı olmayan adresleri sil
                await new sql.Request(transaction)
                    .input('kid', sql.Int, kullaniciID)
                    .query(`
                        DELETE FROM Adres_Tablosu
                        WHERE KullaniciID = @kid
                          AND AdresID NOT IN (SELECT AdresID FROM Siparisler WHERE KullaniciID = @kid)
                    `);

                const siparisCheck = await new sql.Request(transaction)
                    .input('kid', sql.Int, kullaniciID)
                    .query('SELECT COUNT(1) AS Sayi FROM Siparisler WHERE KullaniciID = @kid');

                const siparisSayisi = Number(siparisCheck.recordset[0].Sayi);
                let islemTuru;

                if (siparisSayisi > 0) {
                    // Vergi / fatura saklama yükümlülüğü gereği KVKK uyumlu anonimleştirme
                    const anonEmail = `deleted_${kullaniciID}_${crypto.randomBytes(4).toString('hex')}@anonymized.local`;
                    const lockedHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);

                    await new sql.Request(transaction)
                        .input('kid', sql.Int, kullaniciID)
                        .input('anonEmail', sql.NVarChar(255), anonEmail)
                        .input('lockedHash', sql.NVarChar(255), lockedHash)
                        .query(`
                            UPDATE Kullanicilar
                            SET AdSoyad = N'Silinmiş Kullanıcı',
                                Email = @anonEmail,
                                Sifre = @lockedHash,
                                Telefon = NULL,
                                MailOnayliMi = 0,
                                OnayKodu = NULL,
                                OnayKoduSuresi = NULL,
                                SifreSifirlamaKodu = NULL,
                                SifreSifirlamaSuresi = NULL,
                                Yetki = N'User'
                            WHERE KullaniciID = @kid
                        `);

                    await new sql.Request(transaction)
                        .input('kid', sql.Int, kullaniciID)
                        .query(`
                            UPDATE Adres_Tablosu
                            SET AcikAdres = N'KVKK Kapsamında Anonimleştirildi',
                                Telefon = NULL,
                                AdresBasligi = NULL
                            WHERE KullaniciID = @kid
                        `);
                    islemTuru = 'anonimlestirildi';
                } else {
                    await new sql.Request(transaction)
                        .input('kid', sql.Int, kullaniciID)
                        .query('DELETE FROM Sifre_Degisim_Log WHERE KullaniciID = @kid');

                    await new sql.Request(transaction)
                        .input('kid', sql.Int, kullaniciID)
                        .query('DELETE FROM Kullanicilar WHERE KullaniciID = @kid');
                    islemTuru = 'silindi';
                }

                await transaction.commit();
                res.clearCookie('kareToken', {
                    httpOnly: true,
                    secure: process.env.NODE_ENV === 'production',
                    sameSite: 'lax'
                });
                res.status(200).json({
                    mesaj: islemTuru === 'silindi'
                        ? 'Hesabınız ve tüm kişisel verileriniz kalıcı olarak silindi.'
                        : 'Hesabınız KVKK kapsamında anonimleştirilerek kapatıldı.',
                    durum: islemTuru
                });
            } catch (innerErr) {
                await transaction.rollback();
                console.error('Hesap Silme Transaction Hatası:', innerErr.message);
                res.status(500).json({ hata: 'Hesap silme işlemi tamamlanamadı!' });
            }
        } catch (err) {
            console.error('Hesap Silme Hatası:', err.message);
            res.status(500).json({ hata: 'Veritabanı hatası!' });
        }
    },

    // ==========================================
    // 2.1 OTP DOĞRULAMA & YENİDEN GÖNDERME
    // ==========================================
    verifyRegisterOtp: async (req, res) => {
        const email = sanitizeText(req.body.email, 255).toLowerCase();
        const kod = typeof req.body.kod === 'string' ? req.body.kod.trim() : '';

        if (!email || !/^\d{6}$/.test(kod)) {
            return res.status(400).json({ hata: 'Geçerli e-posta ve 6 haneli doğrulama kodu gereklidir!' });
        }

        try {
            const pool = await poolPromise;
            const result = await pool.request()
                .input('email', sql.NVarChar(255), email)
                .query(`
                    SELECT MailOnayliMi, OnayKodu, OnayKoduSuresi, ISNULL(OnayKoduDenemeSayisi, 0) AS Deneme
                    FROM Kullanicilar
                    WHERE Email = @email
                `);

            if (result.recordset.length === 0) {
                return res.status(400).json({ hata: 'Doğrulama işlemi geçersiz!' });
            }

            const user = result.recordset[0];
            if (user.MailOnayliMi) {
                return res.status(400).json({ hata: 'Hesabınız zaten onaylı!' });
            }
            if (Number(user.Deneme) >= OTP_MAX_ATTEMPTS) {
                return res.status(429).json({ hata: 'Maksimum hatalı deneme sınırına ulaştınız. Lütfen yeni kod isteyin.' });
            }
            if (!user.OnayKodu || (user.OnayKoduSuresi && new Date(user.OnayKoduSuresi) < new Date())) {
                return res.status(400).json({ hata: 'Doğrulama kodunun süresi dolmuş. Lütfen yeni kod isteyin.' });
            }

            if (timingSafeCompare(String(user.OnayKodu), kod)) {
                await pool.request()
                    .input('email', sql.NVarChar(255), email)
                    .query(`
                        UPDATE Kullanicilar
                        SET MailOnayliMi = 1,
                            OnayKodu = NULL,
                            OnayKoduSuresi = NULL,
                            OnayKoduDenemeSayisi = 0
                        WHERE Email = @email
                    `);
                return res.status(200).json({ mesaj: 'Hesabınız başarıyla onaylandı!' });
            }

            const yeniDeneme = Number(user.Deneme) + 1;
            await pool.request()
                .input('email', sql.NVarChar(255), email)
                .input('deneme', sql.Int, yeniDeneme)
                .query('UPDATE Kullanicilar SET OnayKoduDenemeSayisi = @deneme WHERE Email = @email');

            const kalanHak = Math.max(0, OTP_MAX_ATTEMPTS - yeniDeneme);
            res.status(400).json({
                hata: kalanHak > 0
                    ? `Hatalı doğrulama kodu! Kalan deneme hakkı: ${kalanHak}`
                    : 'Maksimum hatalı deneme sınırına ulaştınız. Lütfen yeni kod isteyin.'
            });
        } catch (err) {
            console.error('OTP Doğrulama Hatası:', err.message);
            res.status(500).json({ hata: 'Sunucu hatası!' });
        }
    },

    resendRegisterOtp: async (req, res) => {
        const email = sanitizeText(req.body.email, 255).toLowerCase();
        if (!isValidEmail(email)) {
            return res.status(400).json({ hata: 'Geçerli bir e-posta adresi girin!' });
        }

        try {
            const pool = await poolPromise;
            const result = await pool.request()
                .input('email', sql.NVarChar(255), email)
                .query('SELECT AdSoyad, MailOnayliMi FROM Kullanicilar WHERE Email = @email');

            if (result.recordset.length === 0) {
                return res.status(404).json({ hata: 'Kullanıcı bulunamadı!' });
            }
            if (result.recordset[0].MailOnayliMi) {
                return res.status(400).json({ hata: 'Hesabınız zaten onaylı!' });
            }

            const adSoyad = sanitizeText(result.recordset[0].AdSoyad, 100);
            const onayKodu = generateSecureOtp();

            await pool.request()
                .input('email', sql.NVarChar(255), email)
                .input('kod', sql.NVarChar(10), onayKodu)
                .input('ttl', sql.Int, OTP_TTL_MINUTES)
                .query(`
                    UPDATE Kullanicilar
                    SET OnayKodu = @kod,
                        OnayKoduSuresi = DATEADD(minute, @ttl, GETDATE()),
                        OnayKoduDenemeSayisi = 0
                    WHERE Email = @email
                `);

            await transporter.sendMail({
                from: EMAIL_FROM,
                to: email,
                subject: 'KareKoku Üyelik Onay Kodu (Yeni)',
                html: `<h1>Merhaba ${adSoyad},</h1>
                       <p>Yeni onay kodunuz aşağıdadır:</p>
                       <h2 style="color: #cca76a; font-size: 32px; letter-spacing: 5px;">${onayKodu}</h2>
                       <p>Bu kod ${OTP_TTL_MINUTES} dakika boyunca geçerlidir.</p>`
            });

            res.status(200).json({ mesaj: 'Yeni doğrulama kodu e-posta adresinize gönderildi!' });
        } catch (err) {
            console.error('OTP Yeniden Gönderme Hatası:', err.message);
            res.status(500).json({ hata: 'Sunucu hatası!' });
        }
    },

    // ==========================================
    // 3. VİTRİN ÜRÜNLERİ (TEK KAYNAK: Parfumler + Parfum_Fiyatlari)
    // ==========================================
    getParfumler: async (req, res) => {
        try {
            const pool = await poolPromise;
            const result = await pool.request().query(`
                SELECT
                    p.ParfumID,
                    p.KategoriID,
                    p.Marka,
                    p.Ad,
                    p.Bir_ml_Maliyeti,
                    p.Ana_Sise_Hacmi_ml,
                    p.Kalan_Stok_ml,
                    p.Notalar,
                    pf.SatisID,
                    pf.Hacim_ml,
                    pf.SatisFiyati
                FROM Parfumler p
                LEFT JOIN Parfum_Fiyatlari pf ON p.ParfumID = pf.ParfumID
                ORDER BY p.ParfumID ASC, pf.Hacim_ml ASC, pf.SatisID ASC
            `);

            const parfumMap = new Map();
            for (const row of result.recordset) {
                const pid = Number(row.ParfumID);
                if (!parfumMap.has(pid)) {
                    parfumMap.set(pid, {
                        ParfumID: pid,
                        KategoriID: Number(row.KategoriID),
                        Marka: row.Marka,
                        Ad: row.Ad,
                        Bir_ml_Maliyeti: Number(row.Bir_ml_Maliyeti),
                        Ana_Sise_Hacmi_ml: Number(row.Ana_Sise_Hacmi_ml),
                        Kalan_Stok_ml: Number(row.Kalan_Stok_ml),
                        Notalar: row.Notalar,
                        Fiyatlar: {}
                    });
                }
                if (row.Hacim_ml !== null && row.SatisFiyati !== null) {
                    const entry = parfumMap.get(pid);
                    const hacim = Number(row.Hacim_ml);
                    if (entry.Fiyatlar[hacim] === undefined) {
                        entry.Fiyatlar[hacim] = Number(row.SatisFiyati);
                    }
                }
            }

            res.status(200).json(Array.from(parfumMap.values()));
        } catch (err) {
            console.error('Parfüm Çekme Hatası:', err.message);
            res.status(500).json({ hata: 'Veritabanı Hatası!' });
        }
    },

    // ==========================================
    // 4. KUPON KODU DOĞRULAMA
    // ==========================================
    kuponKontrol: async (req, res) => {
        const kod = sanitizeText(req.body.kod, 50).toUpperCase();
        if (!kod) {
            return res.status(400).json({ hata: 'Kupon kodu boş bırakılamaz!' });
        }

        try {
            const pool = await poolPromise;
            const result = await pool.request()
                .input('kod', sql.NVarChar(50), kod)
                .query('SELECT Kod, IndirimTipi, IndirimDegeri, Durum, KullanimSiniri, KullanilanMiktar, BitisTarihi FROM Kuponlar WHERE Kod = @kod');

            if (result.recordset.length === 0) {
                return res.status(404).json({ hata: 'Geçersiz kupon kodu!' });
            }

            const kupon = result.recordset[0];
            if (kupon.Durum !== 'Aktif' || Number(kupon.KullanilanMiktar) >= Number(kupon.KullanimSiniri)) {
                return res.status(400).json({ hata: 'Bu kupon kullanılmış veya artık geçerli değil!' });
            }
            if (new Date(kupon.BitisTarihi) < new Date()) {
                return res.status(400).json({ hata: 'Bu kuponun süresi dolmuş!' });
            }

            res.status(200).json({
                mesaj: 'Kupon uygulandı!',
                tip: kupon.IndirimTipi,
                deger: Number(kupon.IndirimDegeri)
            });
        } catch (err) {
            console.error('Kupon Hatası:', err.message);
            res.status(500).json({ hata: 'Sunucu hatası!' });
        }
    },

    // ==========================================
    // 5. KAREKOKU SANDBOX PAYMENT GATEWAY (INITIATE + CALLBACK + SANDBOX COMPLETE)
    // ==========================================
    paymentInitiate: async (req, res) => {
        const kullaniciID = Number(req.user.id);

        try {
            const pool = await poolPromise;
            const transaction = new sql.Transaction(pool);
            await transaction.begin();

            try {
                const prep = await prepareOrderInTransaction(transaction, kullaniciID, req.body, { consumeImmediately: false });
                const merchantOid = 'KK-SBX-' + crypto.randomBytes(6).toString('hex').toUpperCase();
                const komisyon = Number((prep.gercekToplamTutar * 0.02).toFixed(2));

                const siparisRes = await new sql.Request(transaction)
                    .input('KullaniciID', sql.Int, kullaniciID)
                    .input('AdresID', sql.Int, prep.adresID)
                    .input('PersonelID', sql.Int, 2)
                    .input('ToplamTutar', sql.Decimal(15, 2), prep.gercekToplamTutar)
                    .input('KuponKodu', sql.NVarChar(50), prep.kuponKodu)
                    .query(`
                        INSERT INTO Siparisler (KullaniciID, AdresID, PersonelID, ToplamTutar, KuponKodu, SiparisDurumu, SiparisTarihi)
                        OUTPUT INSERTED.SiparisID
                        VALUES (@KullaniciID, @AdresID, @PersonelID, @ToplamTutar, @KuponKodu, N'Ödeme Bekliyor', GETDATE())
                    `);
                const siparisID = Number(siparisRes.recordset[0].SiparisID);

                for (const kalem of prep.islenmisKalemler) {
                    await new sql.Request(transaction)
                        .input('SiparisID', sql.Int, siparisID)
                        .input('SatisID', sql.Int, kalem.satisID)
                        .input('Adet', sql.Int, kalem.adet)
                        .input('SatisFiyati', sql.Decimal(10, 2), kalem.satisFiyati)
                        .input('Maliyet', sql.Decimal(10, 2), kalem.birimMaliyet)
                        .query(`
                            INSERT INTO Siparis_Detay (SiparisID, SatisID, Adet, SatisFiyati, SatisAnlikMaliyet)
                            VALUES (@SiparisID, @SatisID, @Adet, @SatisFiyati, @Maliyet)
                        `);
                }

                await new sql.Request(transaction)
                    .input('SiparisID', sql.Int, siparisID)
                    .input('PayTR', sql.NVarChar(50), merchantOid)
                    .input('Komisyon', sql.Decimal(10, 2), komisyon)
                    .query(`
                        INSERT INTO Odeme_Detay (SiparisID, PayTR_IslemNo, KomisyonKesinti, Durum)
                        VALUES (@SiparisID, @PayTR, @Komisyon, N'Bekliyor')
                    `);

                await transaction.commit();

                res.status(200).json({
                    mesaj: 'Ödeme oturumu başlatıldı.',
                    gateway: 'KareKoku Sandbox Payment Gateway',
                    siparisID,
                    merchantOid,
                    araToplam: prep.araToplam,
                    indirimMiktari: prep.indirimMiktari,
                    kargoUcreti: prep.kargoUcreti,
                    toplamTutar: prep.gercekToplamTutar,
                    toplamKurus: Math.round(prep.gercekToplamTutar * 100),
                    paraBirimi: 'TRY'
                });
            } catch (innerErr) {
                await transaction.rollback();
                console.error('Payment Initiate Hatası:', innerErr.message);
                res.status(innerErr.statusCode || 400).json({ hata: innerErr.message || 'Ödeme başlatılamadı!' });
            }
        } catch (err) {
            console.error('Sunucu Bağlantı Hatası:', err.message);
            res.status(500).json({ hata: 'SQL Sunucusuna bağlanılamadı!' });
        }
    },

    // Dış ödeme sağlayıcısından (veya sandbox'tan) gelen HMAC-SHA256 imzalı webhook
    paymentCallback: async (req, res) => {
        const signature = req.headers['x-paytr-signature'] || req.body.signature || req.body.hash;
        const result = await processPaymentCallback({
            merchantOid: req.body.merchantOid || req.body.merchant_oid,
            totalKurus: req.body.totalKurus ?? req.body.total_amount,
            status: req.body.status,
            signature
        });
        return res.status(result.httpStatus).json(result.body);
    },

    // Tarayıcıdaki Sandbox Ödeme Modalı için sunucu-içi imzalayıp callback boru hattını tetikleyen uç
    paymentSandboxComplete: async (req, res) => {
        const kullaniciID = Number(req.user.id);
        const merchantOid = sanitizeText(req.body.merchantOid, 50);
        const decision = typeof req.body.status === 'string' ? req.body.status.trim().toLowerCase() : '';

        if (!merchantOid || !['success', 'failed'].includes(decision)) {
            return res.status(400).json({ hata: 'Geçersiz sandbox ödeme kararı!' });
        }

        try {
            const pool = await poolPromise;
            const ownerRes = await pool.request()
                .input('oid', sql.NVarChar(50), merchantOid)
                .query(`
                    SELECT s.KullaniciID, s.ToplamTutar
                    FROM Odeme_Detay od
                    INNER JOIN Siparisler s ON od.SiparisID = s.SiparisID
                    WHERE od.PayTR_IslemNo = @oid
                `);

            if (ownerRes.recordset.length === 0) {
                return res.status(404).json({ hata: 'Ödeme oturumu bulunamadı!' });
            }
            if (Number(ownerRes.recordset[0].KullaniciID) !== kullaniciID) {
                return res.status(403).json({ hata: 'Yetkisiz ödeme oturumu!' });
            }

            const totalKurus = Math.round(Number(ownerRes.recordset[0].ToplamTutar) * 100);
            const signature = signPaymentPayload(merchantOid, totalKurus, decision);
            const result = await processPaymentCallback({
                merchantOid,
                totalKurus,
                status: decision,
                signature
            });
            return res.status(result.httpStatus).json(result.body);
        } catch (err) {
            console.error('Sandbox Ödeme Tamamlama Hatası:', err.message);
            res.status(500).json({ hata: 'Ödeme simülasyonu sırasında hata oluştu!' });
        }
    },

    // Geriye dönük uyumluluk için doğrudan sipariş ucu (artık otomatik QR da üretir)
    siparisOlustur: async (req, res) => {
        const kullaniciID = Number(req.user.id);

        try {
            const pool = await poolPromise;
            const transaction = new sql.Transaction(pool);
            await transaction.begin();

            try {
                const prep = await prepareOrderInTransaction(transaction, kullaniciID, req.body, { consumeImmediately: true });
                const serverSiparisNo = 'KARE-' + generateSecureOtp();

                const siparisRes = await new sql.Request(transaction)
                    .input('KullaniciID', sql.Int, kullaniciID)
                    .input('AdresID', sql.Int, prep.adresID)
                    .input('PersonelID', sql.Int, 2)
                    .input('ToplamTutar', sql.Decimal(15, 2), prep.gercekToplamTutar)
                    .input('KuponKodu', sql.NVarChar(50), prep.kuponKodu)
                    .query(`
                        INSERT INTO Siparisler (KullaniciID, AdresID, PersonelID, ToplamTutar, KuponKodu, SiparisDurumu, SiparisTarihi)
                        OUTPUT INSERTED.SiparisID
                        VALUES (@KullaniciID, @AdresID, @PersonelID, @ToplamTutar, @KuponKodu, N'Yeni', GETDATE())
                    `);
                const siparisID = Number(siparisRes.recordset[0].SiparisID);

                const qrKodlari = [];
                for (const kalem of prep.islenmisKalemler) {
                    const detayRes = await new sql.Request(transaction)
                        .input('SiparisID', sql.Int, siparisID)
                        .input('SatisID', sql.Int, kalem.satisID)
                        .input('Adet', sql.Int, kalem.adet)
                        .input('SatisFiyati', sql.Decimal(10, 2), kalem.satisFiyati)
                        .input('Maliyet', sql.Decimal(10, 2), kalem.birimMaliyet)
                        .query(`
                            INSERT INTO Siparis_Detay (SiparisID, SatisID, Adet, SatisFiyati, SatisAnlikMaliyet)
                            OUTPUT INSERTED.SiparisDetayID
                            VALUES (@SiparisID, @SatisID, @Adet, @SatisFiyati, @Maliyet)
                        `);
                    const siparisDetayID = Number(detayRes.recordset[0].SiparisDetayID);

                    const dusulecekMl = kalem.ml * kalem.adet;
                    const checkUpdate = await new sql.Request(transaction)
                        .input('Dusulecek', sql.Int, dusulecekMl)
                        .input('ParfumID', sql.Int, kalem.parfumID)
                        .query(`
                            UPDATE Parfumler
                            SET Kalan_Stok_ml = Kalan_Stok_ml - @Dusulecek
                            WHERE ParfumID = @ParfumID AND Kalan_Stok_ml >= @Dusulecek
                        `);

                    if (checkUpdate.rowsAffected[0] === 0) {
                        throw new Error(`${kalem.parfumAdi} için işlem sırasında stok tükendi!`);
                    }

                    const batchID = await getOrCreateActiveBatchId(transaction, kalem.parfumID);
                    for (let i = 0; i < kalem.adet; i++) {
                        const token = generateQrToken();
                        await new sql.Request(transaction)
                            .input('token', sql.NVarChar(64), token)
                            .input('sdid', sql.Int, siparisDetayID)
                            .input('bid', sql.Int, batchID)
                            .query(`
                                INSERT INTO QR_Orijinallik (Token, SiparisDetayID, BatchID, DolumTarihi, TaramaSayisi)
                                VALUES (@token, @sdid, @bid, GETDATE(), 0)
                            `);
                        qrKodlari.push(token);
                    }
                }

                const komisyon = Number((prep.gercekToplamTutar * 0.02).toFixed(2));
                await new sql.Request(transaction)
                    .input('SiparisID', sql.Int, siparisID)
                    .input('PayTR', sql.NVarChar(50), serverSiparisNo)
                    .input('Komisyon', sql.Decimal(10, 2), komisyon)
                    .query(`
                        INSERT INTO Odeme_Detay (SiparisID, PayTR_IslemNo, KomisyonKesinti, Durum)
                        VALUES (@SiparisID, @PayTR, @Komisyon, N'Başarılı')
                    `);

                await transaction.commit();
                res.status(200).json({
                    mesaj: 'Siparişiniz başarıyla alındı!',
                    siparisID,
                    siparisNo: serverSiparisNo,
                    toplamTutar: prep.gercekToplamTutar,
                    qrKodlari
                });
            } catch (innerErr) {
                await transaction.rollback();
                console.error('Sipariş Transaction Hatası:', innerErr.message);
                res.status(innerErr.statusCode || 400).json({ hata: innerErr.message || 'Sipariş işlenirken hata oluştu!' });
            }
        } catch (err) {
            console.error('Sunucu Bağlantı Hatası:', err.message);
            res.status(500).json({ hata: 'SQL Sunucusuna bağlanılamadı!' });
        }
    },

    // ==========================================
    // 5.1 QR ORİJİNALLİK DOĞRULAMA (PUBLIC)
    // ==========================================
    verifyQrToken: async (req, res) => {
        const token = typeof req.params.token === 'string' ? req.params.token.trim().toLowerCase() : '';
        if (!/^[a-f0-9]{32,64}$/.test(token)) {
            return res.status(400).json({
                gecerli: false,
                durum: 'GECERSIZ_FORMAT',
                hata: 'Geçersiz karekod formatı!'
            });
        }

        try {
            const pool = await poolPromise;
            const updateRes = await pool.request()
                .input('token', sql.NVarChar(64), token)
                .query(`
                    UPDATE QR_Orijinallik
                    SET TaramaSayisi = TaramaSayisi + 1,
                        IlkTaramaTarihi = ISNULL(IlkTaramaTarihi, GETDATE()),
                        SonTaramaTarihi = GETDATE()
                    OUTPUT INSERTED.QRID, INSERTED.TaramaSayisi, INSERTED.IlkTaramaTarihi, INSERTED.SonTaramaTarihi
                    WHERE Token = @token
                `);

            if (updateRes.recordset.length === 0) {
                return res.status(404).json({
                    gecerli: false,
                    durum: 'GECERSIZ',
                    hata: 'Bu karekod KareKoku kayıtlarında bulunamadı! Sahte veya yetkisiz ürün riski.'
                });
            }

            const qrStat = updateRes.recordset[0];
            const taramaSayisi = Number(qrStat.TaramaSayisi);

            const infoRes = await pool.request()
                .input('qrid', sql.Int, Number(qrStat.QRID))
                .query(`
                    SELECT
                        q.Token,
                        q.DolumTarihi,
                        fb.BatchKodu,
                        fb.TedarikTarihi,
                        fb.OrijinallikNotu,
                        t.FirmaAdi AS TedarikciAdi,
                        pf.Hacim_ml,
                        p.Marka,
                        p.Ad AS ParfumAdi,
                        p.Notalar,
                        sd.SiparisID
                    FROM QR_Orijinallik q
                    INNER JOIN Flakon_Batch fb ON q.BatchID = fb.BatchID
                    LEFT JOIN Tedarikciler t ON fb.TedarikciID = t.TedarikciID
                    INNER JOIN Siparis_Detay sd ON q.SiparisDetayID = sd.SiparisDetayID
                    INNER JOIN Parfum_Fiyatlari pf ON sd.SatisID = pf.SatisID
                    INNER JOIN Parfumler p ON pf.ParfumID = p.ParfumID
                    WHERE q.QRID = @qrid
                `);

            const d = infoRes.recordset[0];
            const tekrarliUyari = taramaSayisi >= QR_DUPLICATE_SCAN_THRESHOLD;

            res.status(200).json({
                gecerli: true,
                durum: tekrarliUyari ? 'TEKRARLI_TARAMA_UYARISI' : 'ORIJINAL',
                tekrarliTaramaUyarisi: tekrarliUyari,
                taramaEsigi: QR_DUPLICATE_SCAN_THRESHOLD,
                mesaj: tekrarliUyari
                    ? `Dikkat: Bu karekod ${taramaSayisi} kez tarandı! Olası etiket kopyalanması riskine karşı lütfen KareKoku destek ile doğrulayın.`
                    : 'Bu dekant parfüm, KareKoku tarafından orijinal flakonundan medikal steril şartlarda doldurulmuştur.',
                token: d.Token,
                siparisID: Number(d.SiparisID),
                dolumTarihi: d.DolumTarihi,
                taramaSayisi,
                ilkTaramaTarihi: qrStat.IlkTaramaTarihi,
                sonTaramaTarihi: qrStat.SonTaramaTarihi,
                urun: {
                    marka: d.Marka,
                    ad: d.ParfumAdi,
                    hacimMl: Number(d.Hacim_ml),
                    notalar: d.Notalar
                },
                batch: {
                    batchKodu: d.BatchKodu,
                    tedarikTarihi: d.TedarikTarihi,
                    tedarikciAdi: d.TedarikciAdi || 'Yetkili Avrupa B2B Tedarikçi',
                    orijinallikNotu: d.OrijinallikNotu || 'Orijinal Flakon — Steril Peristaltik Dolum'
                }
            });
        } catch (err) {
            console.error('QR Doğrulama Hatası:', err.message);
            res.status(500).json({ gecerli: false, hata: 'Doğrulama sırasında sunucu hatası oluştu!' });
        }
    },

    // ==========================================
    // 6. GEÇMİŞ SİPARİŞLERİM (KARGO + QR BİLGİSİ DÂHİL)
    // ==========================================
    siparislerim: async (req, res) => {
        const hedefID = parsePositiveInt(req.params.kullaniciID);
        if (!hedefID || hedefID !== Number(req.user.id)) {
            return res.status(403).json({ hata: 'Yetkisiz erişim! Sadece kendi siparişlerinizi görebilirsiniz.' });
        }

        try {
            const pool = await poolPromise;
            const result = await pool.request()
                .input('id', sql.Int, Number(req.user.id))
                .query(`
                    SELECT
                        s.SiparisID,
                        s.ToplamTutar,
                        s.SiparisDurumu,
                        s.SiparisTarihi,
                        k.KargoFirmasi,
                        k.TakipKodu,
                        (
                            SELECT STRING_AGG(p.Ad + ' (' + CAST(pf.Hacim_ml AS VARCHAR) + 'ml)', ', ')
                            FROM Siparis_Detay sd
                            INNER JOIN Parfum_Fiyatlari pf ON sd.SatisID = pf.SatisID
                            INNER JOIN Parfumler p ON pf.ParfumID = p.ParfumID
                            WHERE sd.SiparisID = s.SiparisID
                        ) AS Urunler,
                        (
                            SELECT TOP 1 q.Token
                            FROM QR_Orijinallik q
                            INNER JOIN Siparis_Detay sd2 ON q.SiparisDetayID = sd2.SiparisDetayID
                            WHERE sd2.SiparisID = s.SiparisID
                            ORDER BY q.QRID ASC
                        ) AS QRToken
                    FROM Siparisler s
                    LEFT JOIN Kargo k ON k.SiparisID = s.SiparisID
                    WHERE s.KullaniciID = @id
                    ORDER BY s.SiparisTarihi DESC
                `);

            res.status(200).json(result.recordset);
        } catch (err) {
            console.error('Siparişlerim Hatası:', err.message);
            res.status(500).json({ hata: 'Siparişler getirilemedi!' });
        }
    },

    // ==========================================
    // 7. KAYITLI ADRESLERİM
    // ==========================================
    adreslerim: async (req, res) => {
        const hedefID = parsePositiveInt(req.params.kullaniciID);
        if (!hedefID || hedefID !== Number(req.user.id)) {
            return res.status(403).json({ hata: 'Yetkisiz erişim! Sadece kendi adreslerinizi görebilirsiniz.' });
        }

        try {
            const pool = await poolPromise;
            const result = await pool.request()
                .input('id', sql.Int, Number(req.user.id))
                .query(`
                    SELECT AdresID, KullaniciID, Sehir, Ilce, Mahalle, AcikAdres, Telefon, AdresBasligi
                    FROM Adres_Tablosu
                    WHERE KullaniciID = @id
                    ORDER BY AdresID DESC
                `);
            res.status(200).json(result.recordset);
        } catch (err) {
            console.error('Adreslerim Hatası:', err.message);
            res.status(500).json({ hata: 'Adresler getirilemedi!' });
        }
    },

    // ==========================================
    // 8. ŞİFRE SIFIRLAMA
    // ==========================================
    sifreSifirla: async (req, res) => {
        const email = sanitizeText(req.body.email, 255).toLowerCase();
        if (!isValidEmail(email)) {
            return res.status(400).json({ hata: 'Lütfen geçerli bir e-posta adresi girin!' });
        }

        try {
            const pool = await poolPromise;
            const userRes = await pool.request()
                .input('email', sql.NVarChar(255), email)
                .query('SELECT AdSoyad FROM Kullanicilar WHERE Email = @email');

            if (userRes.recordset.length > 0) {
                const ad = sanitizeText(userRes.recordset[0].AdSoyad, 100);
                const dogrulamaKodu = generateSecureOtp();

                await pool.request()
                    .input('email', sql.NVarChar(255), email)
                    .input('kod', sql.NVarChar(10), dogrulamaKodu)
                    .input('ttl', sql.Int, OTP_TTL_MINUTES)
                    .query(`
                        UPDATE Kullanicilar
                        SET SifreSifirlamaKodu = @kod,
                            SifreSifirlamaSuresi = DATEADD(minute, @ttl, GETDATE()),
                            SifreSifirlamaDenemeSayisi = 0
                        WHERE Email = @email
                    `);

                await transporter.sendMail({
                    from: EMAIL_FROM,
                    to: email,
                    subject: 'KareKoku Şifre Sıfırlama Kodu',
                    html: `<h1>Merhaba ${ad},</h1>
                           <p>Şifrenizi sıfırlamak için 6 haneli doğrulama kodunuz aşağıdadır:</p>
                           <h2 style="color: #cca76a; font-size: 32px; letter-spacing: 5px;">${dogrulamaKodu}</h2>
                           <p>Bu kod ${OTP_TTL_MINUTES} dakika boyunca geçerlidir ve en fazla ${OTP_MAX_ATTEMPTS} kez denenebilir.</p>`
                });
            }

            res.status(200).json({
                mesaj: 'Eğer bu e-posta adresi sistemimizde kayıtlıysa doğrulama kodu gönderilmiştir.'
            });
        } catch (err) {
            console.error('Şifre Sıfırlama E-posta Hatası:', err.message);
            res.status(500).json({ hata: 'İşlem sırasında hata oluştu!' });
        }
    },

    sifreYeniBelirle: async (req, res) => {
        const email = sanitizeText(req.body.email, 255).toLowerCase();
        const kod = typeof req.body.kod === 'string' ? req.body.kod.trim() : '';
        const yeniSifre = typeof req.body.yeniSifre === 'string' ? req.body.yeniSifre : '';

        if (!isValidEmail(email) || !/^\d{6}$/.test(kod)) {
            return res.status(400).json({ hata: 'Geçerli e-posta ve 6 haneli kod gereklidir!' });
        }
        if (yeniSifre.length < 6) {
            return res.status(400).json({ hata: 'Yeni şifreniz en az 6 karakter olmalıdır!' });
        }

        try {
            const pool = await poolPromise;
            const result = await pool.request()
                .input('email', sql.NVarChar(255), email)
                .query(`
                    SELECT SifreSifirlamaKodu, SifreSifirlamaSuresi, ISNULL(SifreSifirlamaDenemeSayisi, 0) AS Deneme
                    FROM Kullanicilar
                    WHERE Email = @email
                `);

            if (result.recordset.length === 0) {
                return res.status(400).json({ hata: 'Doğrulama kodu geçersiz veya süresi dolmuş!' });
            }

            const user = result.recordset[0];
            if (Number(user.Deneme) >= OTP_MAX_ATTEMPTS) {
                return res.status(429).json({ hata: 'Maksimum hatalı deneme sınırına ulaştınız. Lütfen yeni kod isteyin.' });
            }
            if (!user.SifreSifirlamaKodu || !user.SifreSifirlamaSuresi || new Date(user.SifreSifirlamaSuresi) < new Date()) {
                return res.status(400).json({ hata: 'Kodun süresi dolmuş. Lütfen tekrar kod isteyin.' });
            }

            if (!timingSafeCompare(String(user.SifreSifirlamaKodu), kod)) {
                await pool.request()
                    .input('email', sql.NVarChar(255), email)
                    .input('deneme', sql.Int, Number(user.Deneme) + 1)
                    .query('UPDATE Kullanicilar SET SifreSifirlamaDenemeSayisi = @deneme WHERE Email = @email');
                return res.status(400).json({ hata: 'Hatalı doğrulama kodu girdiniz!' });
            }

            const hashedSifre = await bcrypt.hash(yeniSifre, 10);
            await pool.request()
                .input('email', sql.NVarChar(255), email)
                .input('yeniSifre', sql.NVarChar(255), hashedSifre)
                .query(`
                    UPDATE Kullanicilar
                    SET Sifre = @yeniSifre,
                        SifreSifirlamaKodu = NULL,
                        SifreSifirlamaSuresi = NULL,
                        SifreSifirlamaDenemeSayisi = 0
                    WHERE Email = @email
                `);

            res.status(200).json({ mesaj: 'Şifreniz başarıyla güncellendi! Giriş yapabilirsiniz.' });
        } catch (err) {
            console.error('Şifre güncelleme hatası:', err.message);
            res.status(500).json({ hata: 'Veritabanı hatası oluştu!' });
        }
    },

    // ==========================================
    // 9. KULLANICI ŞİFRE DEĞİŞTİRME
    // ==========================================
    sifreDegistir: async (req, res) => {
        const kullaniciID = Number(req.user.id);
        const eskiSifre = typeof req.body.eskiSifre === 'string' ? req.body.eskiSifre : '';
        const yeniSifre = typeof req.body.yeniSifre === 'string' ? req.body.yeniSifre : '';

        if (!eskiSifre || !yeniSifre) {
            return res.status(400).json({ hata: 'Lütfen eski ve yeni şifrenizi girin!' });
        }
        if (yeniSifre.length < 6) {
            return res.status(400).json({ hata: 'Yeni şifreniz en az 6 karakter olmalıdır!' });
        }

        try {
            const pool = await poolPromise;
            const result = await pool.request()
                .input('id', sql.Int, kullaniciID)
                .query('SELECT Sifre FROM Kullanicilar WHERE KullaniciID = @id');

            if (result.recordset.length === 0) {
                return res.status(404).json({ hata: 'Kullanıcı bulunamadı!' });
            }

            const isMatch = await safeBcryptCompare(eskiSifre, result.recordset[0].Sifre);
            if (!isMatch) {
                return res.status(401).json({ hata: 'Mevcut şifrenizi yanlış girdiniz!' });
            }

            const hashedYeniSifre = await bcrypt.hash(yeniSifre, 10);
            await pool.request()
                .input('id', sql.Int, kullaniciID)
                .input('yeniSifre', sql.NVarChar(255), hashedYeniSifre)
                .query('UPDATE Kullanicilar SET Sifre = @yeniSifre WHERE KullaniciID = @id');

            res.status(200).json({ mesaj: 'Şifreniz başarıyla güncellendi!' });
        } catch (err) {
            console.error('Şifre Değiştirme Hatası:', err.message);
            res.status(500).json({ hata: 'Veritabanı hatası!' });
        }
    },

    // ==========================================
    // 10-11. ADRES EKLEME VE SİLME
    // ==========================================
    adresEkle: async (req, res) => {
        const kullaniciID = Number(req.user.id);
        const baslik = sanitizeText(req.body.baslik || 'Ev', 50);
        const telefon = sanitizeText(req.body.telefon || '', 20);
        const il = sanitizeText(req.body.il, 50);
        const ilce = sanitizeText(req.body.ilce, 50);
        const acikAdres = sanitizeText(req.body.acikAdres, 255);

        if (!il || !ilce || !acikAdres) {
            return res.status(400).json({ hata: 'Lütfen İl, İlçe ve Açık Adres alanlarını doldurun!' });
        }

        try {
            const pool = await poolPromise;
            const checkAdres = await pool.request()
                .input('KullaniciID', sql.Int, kullaniciID)
                .input('Sehir', sql.NVarChar(50), il)
                .input('Ilce', sql.NVarChar(50), ilce)
                .input('AcikAdres', sql.NVarChar(255), acikAdres)
                .query(`
                    SELECT AdresID FROM Adres_Tablosu
                    WHERE KullaniciID = @KullaniciID
                      AND Sehir = @Sehir
                      AND Ilce = @Ilce
                      AND AcikAdres = @AcikAdres
                `);

            if (checkAdres.recordset.length > 0) {
                return res.status(400).json({ hata: 'Bu adres zaten kayıtlı! Aynı adresi tekrar ekleyemezsiniz.' });
            }

            await pool.request()
                .input('KullaniciID', sql.Int, kullaniciID)
                .input('AdresBasligi', sql.NVarChar(50), baslik)
                .input('Telefon', sql.NVarChar(20), telefon)
                .input('Sehir', sql.NVarChar(50), il)
                .input('Ilce', sql.NVarChar(50), ilce)
                .input('Mahalle', sql.NVarChar(50), 'Belirtilmedi')
                .input('AcikAdres', sql.NVarChar(255), acikAdres)
                .query(`
                    INSERT INTO Adres_Tablosu (KullaniciID, AdresBasligi, Telefon, Sehir, Ilce, Mahalle, AcikAdres)
                    VALUES (@KullaniciID, @AdresBasligi, @Telefon, @Sehir, @Ilce, @Mahalle, @AcikAdres)
                `);

            res.status(200).json({ mesaj: 'Yeni adresiniz başarıyla kaydedildi!' });
        } catch (err) {
            console.error('Adres Ekleme SQL Hatası:', err.message);
            res.status(500).json({ hata: 'Adres kaydedilemedi!' });
        }
    },

    adresSil: async (req, res) => {
        const adresID = parsePositiveInt(req.params.adresID);
        if (!adresID) {
            return res.status(400).json({ hata: 'Geçersiz adres ID!' });
        }

        try {
            const pool = await poolPromise;
            const adresSahipligi = await pool.request()
                .input('id', sql.Int, adresID)
                .query('SELECT KullaniciID FROM Adres_Tablosu WHERE AdresID = @id');

            if (adresSahipligi.recordset.length === 0) {
                return res.status(404).json({ hata: 'Adres bulunamadı!' });
            }
            if (Number(adresSahipligi.recordset[0].KullaniciID) !== Number(req.user.id)) {
                return res.status(403).json({ hata: 'Yetkisiz işlem! Başkasına ait adresi silemezsiniz.' });
            }

            const checkSiparis = await pool.request()
                .input('id', sql.Int, adresID)
                .query('SELECT TOP 1 SiparisID FROM Siparisler WHERE AdresID = @id');

            if (checkSiparis.recordset.length > 0) {
                return res.status(400).json({ hata: 'Bu adrese ait geçmiş siparişleriniz var. Adres silinemez!' });
            }

            await pool.request()
                .input('id', sql.Int, adresID)
                .input('kid', sql.Int, Number(req.user.id))
                .query('DELETE FROM Adres_Tablosu WHERE AdresID = @id AND KullaniciID = @kid');

            res.status(200).json({ mesaj: 'Adres başarıyla silindi!' });
        } catch (err) {
            console.error('Adres Silme Hatası:', err.message);
            res.status(500).json({ hata: 'Veritabanı silme hatası!' });
        }
    },

    // ==========================================
    // 12-13. PARFÜM YORUMLARI (GERÇEK DOĞRULANMIŞ ALICI KONTROLÜ)
    // ==========================================
    getYorumlar: async (req, res) => {
        const parfumID = parsePositiveInt(req.params.parfumID);
        if (!parfumID) {
            return res.status(400).json({ hata: 'Geçersiz parfüm ID!' });
        }

        try {
            const pool = await poolPromise;
            const result = await pool.request()
                .input('parfumID', sql.Int, parfumID)
                .query(`
                    SELECT
                        y.YorumID,
                        y.YorumMetni,
                        y.Tarih,
                        y.Puan,
                        k.AdSoyad,
                        CASE
                            WHEN EXISTS (
                                SELECT 1
                                FROM Siparisler s
                                INNER JOIN Siparis_Detay sd ON s.SiparisID = sd.SiparisID
                                INNER JOIN Parfum_Fiyatlari pf ON sd.SatisID = pf.SatisID
                                WHERE s.KullaniciID = y.KullaniciID
                                  AND pf.ParfumID = y.ParfumID
                                  AND s.SiparisDurumu NOT IN (N'İptal', N'Ödeme Bekliyor')
                            ) THEN CAST(1 AS BIT)
                            ELSE CAST(0 AS BIT)
                        END AS DogrulanmisAlici
                    FROM Yorumlar y
                    INNER JOIN Kullanicilar k ON y.KullaniciID = k.KullaniciID
                    WHERE y.ParfumID = @parfumID
                    ORDER BY y.Tarih DESC
                `);
            res.status(200).json(result.recordset);
        } catch (err) {
            console.error('Yorum Çekme Hatası:', err.message);
            res.status(500).json({ hata: 'Yorumlar yüklenirken hata oluştu!' });
        }
    },

    yorumEkle: async (req, res) => {
        const kullaniciID = Number(req.user.id);
        const parfumID = parsePositiveInt(req.body.parfumID);
        const yorumMetni = sanitizeText(req.body.yorumMetni, 1000);
        const puan = parsePositiveInt(req.body.puan) || 5;

        if (!parfumID || !yorumMetni) {
            return res.status(400).json({ hata: 'Parfüm ve yorum alanı boş bırakılamaz!' });
        }
        if (puan < 1 || puan > 5) {
            return res.status(400).json({ hata: 'Puan 1 ile 5 arasında olmalıdır!' });
        }

        try {
            const pool = await poolPromise;
            await pool.request()
                .input('parfumID', sql.Int, parfumID)
                .input('kullaniciID', sql.Int, kullaniciID)
                .input('yorumMetni', sql.NVarChar(sql.MAX), yorumMetni)
                .input('puan', sql.Int, puan)
                .query(`
                    INSERT INTO Yorumlar (ParfumID, KullaniciID, YorumMetni, Puan, Tarih)
                    VALUES (@parfumID, @kullaniciID, @yorumMetni, @puan, GETDATE())
                `);

            res.status(200).json({ mesaj: 'Yorumunuz başarıyla gönderildi!' });
        } catch (err) {
            console.error('Yorum Ekleme Hatası:', err.message);
            res.status(500).json({ hata: 'Yorum kaydedilirken veritabanı hatası oluştu!' });
        }
    },

    // ==========================================
    // 14-17. ADMIN PANELİ (GERÇEK VERİ, STOK GÜNCELLEME, KARGO VE QR)
    // ==========================================
    adminSiparisler: async (req, res) => {
        try {
            const pool = await poolPromise;
            const result = await pool.request().query(`
                SELECT
                    s.SiparisID,
                    ISNULL(k.AdSoyad, N'Bilinmeyen Müşteri') AS AdSoyad,
                    ISNULL(s.ToplamTutar, 0) AS ToplamTutar,
                    ISNULL(s.SiparisDurumu, N'Yeni') AS SiparisDurumu,
                    ISNULL(s.SiparisTarihi, GETDATE()) AS SiparisTarihi,
                    kr.KargoFirmasi,
                    kr.TakipKodu,
                    (
                        SELECT COUNT(1)
                        FROM QR_Orijinallik q
                        INNER JOIN Siparis_Detay sd ON q.SiparisDetayID = sd.SiparisDetayID
                        WHERE sd.SiparisID = s.SiparisID
                    ) AS QrSayisi
                FROM Siparisler s
                LEFT JOIN Kullanicilar k ON k.KullaniciID = s.KullaniciID
                LEFT JOIN Kargo kr ON kr.SiparisID = s.SiparisID
                ORDER BY s.SiparisTarihi DESC
            `);
            res.status(200).json(result.recordset);
        } catch (err) {
            console.error('Admin Sipariş Hatası:', err.message);
            res.status(500).json({ hata: 'Siparişler çekilemedi!' });
        }
    },

    adminOzet: async (req, res) => {
        try {
            const pool = await poolPromise;
            const ozetResult = await pool.request().query(`
                SELECT
                    (SELECT ISNULL(SUM(ToplamTutar), 0) FROM Siparisler WHERE SiparisDurumu NOT IN (N'Ödeme Bekliyor', N'İptal', N'İptal Edildi')) AS ToplamGelir,
                    (SELECT COUNT(SiparisID) FROM Siparisler WHERE SiparisDurumu IN (N'Yeni', N'Hazırlanıyor')) AS BekleyenSiparis,
                    (SELECT COUNT(*) FROM vw_KritikStok) AS KritikStok
            `);
            const row = ozetResult.recordset[0] || {};
            res.status(200).json({
                ToplamGelir: Number(row.ToplamGelir || 0),
                BekleyenSiparis: Number(row.BekleyenSiparis || 0),
                KritikStok: Number(row.KritikStok || 0)
            });
        } catch (err) {
            console.error('Admin Özet Hatası:', err.message);
            res.status(500).json({ hata: 'Özet çekilemedi!' });
        }
    },

    adminStok: async (req, res) => {
        try {
            const pool = await poolPromise;
            const result = await pool.request().query(`
                SELECT
                    p.ParfumID,
                    p.KategoriID,
                    p.Marka,
                    p.Ad,
                    p.Kalan_Stok_ml,
                    p.Ana_Sise_Hacmi_ml,
                    k.Ad AS KategoriAdi,
                    (SELECT TOP 1 fb.BatchKodu FROM Flakon_Batch fb WHERE fb.ParfumID = p.ParfumID AND fb.AktifMi = 1 ORDER BY fb.BatchID DESC) AS BatchKodu
                FROM Parfumler p
                LEFT JOIN Kategoriler k ON p.KategoriID = k.KategoriID
                ORDER BY p.Kalan_Stok_ml ASC, p.Marka ASC
            `);
            res.status(200).json(result.recordset);
        } catch (err) {
            console.error('Admin Stok Hatası:', err.message);
            res.status(500).json({ hata: 'Stok çekilemedi!' });
        }
    },

    adminStokGuncelle: async (req, res) => {
        const parfumID = parsePositiveInt(req.params.id);
        if (!parfumID) {
            return res.status(400).json({ hata: 'Geçersiz parfüm ID!' });
        }

        const hasEkle = req.body.ekleMl !== undefined && req.body.ekleMl !== null && req.body.ekleMl !== '';
        const hasYeni = req.body.yeniStokMl !== undefined && req.body.yeniStokMl !== null && req.body.yeniStokMl !== '';

        if (!hasEkle && !hasYeni) {
            return res.status(400).json({ hata: 'ekleMl veya yeniStokMl değeri belirtilmelidir!' });
        }

        const ekleMl = hasEkle ? Number(req.body.ekleMl) : null;
        const yeniStokMl = hasYeni ? Number(req.body.yeniStokMl) : null;

        if ((hasEkle && (!Number.isInteger(ekleMl) || ekleMl < -10000 || ekleMl > 10000)) ||
            (hasYeni && (!Number.isInteger(yeniStokMl) || yeniStokMl < 0 || yeniStokMl > 50000))) {
            return res.status(400).json({ hata: 'Geçersiz stok ml değeri!' });
        }

        try {
            const pool = await poolPromise;
            const currentRes = await pool.request()
                .input('id', sql.Int, parfumID)
                .query('SELECT Marka, Ad, Kalan_Stok_ml FROM Parfumler WHERE ParfumID = @id');

            if (currentRes.recordset.length === 0) {
                return res.status(404).json({ hata: 'Parfüm bulunamadı!' });
            }

            const eskiStok = Number(currentRes.recordset[0].Kalan_Stok_ml);
            const hedefStok = hasYeni ? yeniStokMl : eskiStok + ekleMl;

            if (hedefStok < 0) {
                return res.status(400).json({ hata: 'Stok miktarı 0 ml altına düşemez!' });
            }

            await pool.request()
                .input('id', sql.Int, parfumID)
                .input('stok', sql.Int, hedefStok)
                .query('UPDATE Parfumler SET Kalan_Stok_ml = @stok WHERE ParfumID = @id');

            // Stok 0'dan pozitif değere geçtiyse bekleyen bildirim taleplerini işaretle
            let bildirilenTalep = 0;
            if (eskiStok === 0 && hedefStok > 0) {
                const notifRes = await pool.request()
                    .input('id', sql.Int, parfumID)
                    .query('UPDATE StokBildirimleri SET BildirildiMi = 1 WHERE ParfumID = @id AND BildirildiMi = 0');
                bildirilenTalep = notifRes.rowsAffected[0] || 0;
            }

            res.status(200).json({
                mesaj: `${currentRes.recordset[0].Marka} ${currentRes.recordset[0].Ad} stoğu ${hedefStok} ml olarak güncellendi.`,
                parfumID,
                eskiStokMl: eskiStok,
                yeniStokMl: hedefStok,
                bildirilenTalep
            });
        } catch (err) {
            console.error('Admin Stok Güncelleme Hatası:', err.message);
            res.status(500).json({ hata: 'Stok güncellenemedi!' });
        }
    },

    adminKargoKaydet: async (req, res) => {
        const siparisID = parsePositiveInt(req.body.siparisID);
        const kargoFirmasi = sanitizeText(req.body.kargoFirmasi, 50);
        const takipKodu = sanitizeText(req.body.takipKodu, 50).toUpperCase();

        if (!siparisID || !kargoFirmasi || !takipKodu) {
            return res.status(400).json({ hata: 'Sipariş ID, Kargo Firması ve Takip Kodu zorunludur!' });
        }

        try {
            const pool = await poolPromise;
            const transaction = new sql.Transaction(pool);
            await transaction.begin();

            try {
                const sipRes = await new sql.Request(transaction)
                    .input('sid', sql.Int, siparisID)
                    .query('SELECT SiparisID, SiparisDurumu FROM Siparisler WHERE SiparisID = @sid');

                if (sipRes.recordset.length === 0) {
                    await transaction.rollback();
                    return res.status(404).json({ hata: 'Sipariş bulunamadı!' });
                }
                if (sipRes.recordset[0].SiparisDurumu === 'İptal') {
                    await transaction.rollback();
                    return res.status(400).json({ hata: 'İptal edilmiş siparişe kargo girilemez!' });
                }

                const existingKargo = await new sql.Request(transaction)
                    .input('sid', sql.Int, siparisID)
                    .query('SELECT KargoID FROM Kargo WHERE SiparisID = @sid');

                if (existingKargo.recordset.length > 0) {
                    await new sql.Request(transaction)
                        .input('sid', sql.Int, siparisID)
                        .input('firma', sql.NVarChar(50), kargoFirmasi)
                        .input('kod', sql.NVarChar(50), takipKodu)
                        .query(`
                            UPDATE Kargo
                            SET KargoFirmasi = @firma, TakipKodu = @kod, KargoyaVerilisTarihi = GETDATE()
                            WHERE SiparisID = @sid
                        `);
                } else {
                    await new sql.Request(transaction)
                        .input('sid', sql.Int, siparisID)
                        .input('firma', sql.NVarChar(50), kargoFirmasi)
                        .input('kod', sql.NVarChar(50), takipKodu)
                        .query(`
                            INSERT INTO Kargo (SiparisID, KargoFirmasi, TakipKodu, KargoyaVerilisTarihi)
                            VALUES (@sid, @firma, @kod, GETDATE())
                        `);
                }

                await new sql.Request(transaction)
                    .input('sid', sql.Int, siparisID)
                    .query("UPDATE Siparisler SET SiparisDurumu = N'Kargolandı' WHERE SiparisID = @sid");

                await transaction.commit();
                res.status(200).json({
                    mesaj: `#${siparisID} numaralı sipariş kargolandı (${kargoFirmasi} - ${takipKodu}).`,
                    siparisID,
                    kargoFirmasi,
                    takipKodu
                });
            } catch (innerErr) {
                await transaction.rollback();
                console.error('Admin Kargo Transaction Hatası:', innerErr.message);
                res.status(500).json({ hata: 'Kargo bilgisi kaydedilemedi!' });
            }
        } catch (err) {
            console.error('Admin Kargo Hatası:', err.message);
            res.status(500).json({ hata: 'Veritabanı hatası!' });
        }
    },

    adminSiparisGuncelle: async (req, res) => {
        const siparisID = parsePositiveInt(req.body.siparisID);
        const yeniDurum = sanitizeText(req.body.yeniDurum, 50);

        if (!siparisID || !ALLOWED_ORDER_STATUSES.includes(yeniDurum)) {
            return res.status(400).json({ hata: 'Geçersiz sipariş ID veya sipariş durumu!' });
        }

        try {
            const pool = await poolPromise;
            const updateRes = await pool.request()
                .input('id', sql.Int, siparisID)
                .input('durum', sql.NVarChar(50), yeniDurum)
                .query('UPDATE Siparisler SET SiparisDurumu = @durum WHERE SiparisID = @id');

            if (updateRes.rowsAffected[0] === 0) {
                return res.status(404).json({ hata: 'Sipariş bulunamadı!' });
            }
            res.status(200).json({ mesaj: 'Güncellendi' });
        } catch (err) {
            console.error('Admin Sipariş Güncelleme Hatası:', err.message);
            res.status(500).json({ hata: 'Güncelleme başarısız!' });
        }
    },

    adminQrKayitlari: async (req, res) => {
        try {
            const pool = await poolPromise;
            const result = await pool.request().query(`
                SELECT TOP 100
                    q.QRID,
                    q.Token,
                    q.DolumTarihi,
                    q.TaramaSayisi,
                    q.IlkTaramaTarihi,
                    q.SonTaramaTarihi,
                    fb.BatchKodu,
                    fb.OrijinallikNotu,
                    sd.SiparisDetayID,
                    sd.SiparisID,
                    pf.Hacim_ml,
                    p.Marka,
                    p.Ad AS ParfumAdi,
                    ISNULL(k.AdSoyad, N'Müşteri') AS MusteriAdi
                FROM QR_Orijinallik q
                INNER JOIN Flakon_Batch fb ON q.BatchID = fb.BatchID
                INNER JOIN Siparis_Detay sd ON q.SiparisDetayID = sd.SiparisDetayID
                INNER JOIN Siparisler s ON sd.SiparisID = s.SiparisID
                LEFT JOIN Kullanicilar k ON s.KullaniciID = k.KullaniciID
                INNER JOIN Parfum_Fiyatlari pf ON sd.SatisID = pf.SatisID
                INNER JOIN Parfumler p ON pf.ParfumID = p.ParfumID
                ORDER BY q.QRID DESC
            `);
            res.status(200).json(result.recordset);
        } catch (err) {
            console.error('Admin QR Kayıtları Hatası:', err.message);
            res.status(500).json({ hata: 'QR kayıtları getirilemedi!' });
        }
    },

    adminQrOlustur: async (req, res) => {
        const siparisID = parsePositiveInt(req.body.siparisID);
        if (!siparisID) {
            return res.status(400).json({ hata: 'Geçerli bir Sipariş ID girin!' });
        }

        try {
            const pool = await poolPromise;
            const transaction = new sql.Transaction(pool);
            await transaction.begin();

            try {
                const detayRes = await new sql.Request(transaction)
                    .input('sid', sql.Int, siparisID)
                    .query(`
                        SELECT sd.SiparisDetayID, sd.Adet, pf.ParfumID, pf.Hacim_ml, p.Marka, p.Ad AS ParfumAdi
                        FROM Siparis_Detay sd
                        INNER JOIN Parfum_Fiyatlari pf ON sd.SatisID = pf.SatisID
                        INNER JOIN Parfumler p ON pf.ParfumID = p.ParfumID
                        WHERE sd.SiparisID = @sid
                    `);

                if (detayRes.recordset.length === 0) {
                    await transaction.rollback();
                    return res.status(404).json({ hata: 'Bu siparişe ait ürün detayı bulunamadı!' });
                }

                const uretilenler = [];
                for (const row of detayRes.recordset) {
                    const batchID = await getOrCreateActiveBatchId(transaction, Number(row.ParfumID));
                    const token = generateQrToken();
                    await new sql.Request(transaction)
                        .input('token', sql.NVarChar(64), token)
                        .input('sdid', sql.Int, Number(row.SiparisDetayID))
                        .input('bid', sql.Int, batchID)
                        .query(`
                            INSERT INTO QR_Orijinallik (Token, SiparisDetayID, BatchID, DolumTarihi, TaramaSayisi)
                            VALUES (@token, @sdid, @bid, GETDATE(), 0)
                        `);
                    uretilenler.push({
                        token,
                        marka: row.Marka,
                        parfumAdi: row.ParfumAdi,
                        hacimMl: Number(row.Hacim_ml)
                    });
                }

                await transaction.commit();
                res.status(200).json({
                    mesaj: `#${siparisID} siparişi için ${uretilenler.length} adet QR orijinallik belgesi üretildi.`,
                    kayitlar: uretilenler
                });
            } catch (innerErr) {
                await transaction.rollback();
                console.error('Admin QR Oluşturma Hatası:', innerErr.message);
                res.status(500).json({ hata: 'QR kaydı oluşturulamadı!' });
            }
        } catch (err) {
            console.error('Admin QR Hatası:', err.message);
            res.status(500).json({ hata: 'Veritabanı hatası!' });
        }
    },

    // ==========================================
    // 18. FAVORİLER
    // ==========================================
    getFavoriler: async (req, res) => {
        const hedefID = parsePositiveInt(req.params.id);
        if (!hedefID || hedefID !== Number(req.user.id)) {
            return res.status(403).json({ hata: 'Yetkisiz erişim! Sadece kendi favorilerinizi görebilirsiniz.' });
        }

        try {
            const pool = await poolPromise;
            const result = await pool.request()
                .input('kid', sql.Int, Number(req.user.id))
                .query('SELECT ParfumID FROM Favoriler WHERE KullaniciID = @kid');
            res.status(200).json(result.recordset.map(x => Number(x.ParfumID)));
        } catch (err) {
            console.error('Favoriler Çekme Hatası:', err.message);
            res.status(500).json({ hata: 'Favoriler çekilemedi!' });
        }
    },

    toggleFavori: async (req, res) => {
        const kullaniciID = Number(req.user.id);
        const parfumID = parsePositiveInt(req.body.parfumID);

        if (!parfumID) {
            return res.status(400).json({ hata: 'Geçersiz parfüm ID!' });
        }

        try {
            const pool = await poolPromise;
            const check = await pool.request()
                .input('kid', sql.Int, kullaniciID)
                .input('pid', sql.Int, parfumID)
                .query('SELECT FavoriID FROM Favoriler WHERE KullaniciID = @kid AND ParfumID = @pid');

            if (check.recordset.length > 0) {
                await pool.request()
                    .input('kid', sql.Int, kullaniciID)
                    .input('pid', sql.Int, parfumID)
                    .query('DELETE FROM Favoriler WHERE KullaniciID = @kid AND ParfumID = @pid');
                return res.status(200).json({ isFavorite: false });
            }

            await pool.request()
                .input('kid', sql.Int, kullaniciID)
                .input('pid', sql.Int, parfumID)
                .query('INSERT INTO Favoriler (KullaniciID, ParfumID) VALUES (@kid, @pid)');
            res.status(200).json({ isFavorite: true });
        } catch (err) {
            console.error('Favori İşlem Hatası:', err.message);
            res.status(500).json({ hata: 'Favori işlemi başarısız!' });
        }
    },

    // ==========================================
    // 19. STOK BİLDİRİMİ (GELİNCE HABER VER)
    // ==========================================
    stokBildirim: async (req, res) => {
        const email = sanitizeText(req.body.email, 255).toLowerCase();
        const parfumID = parsePositiveInt(req.body.parfumID);
        const kullaniciID = parsePositiveInt(req.body.kullaniciID);

        if (!isValidEmail(email) || !parfumID) {
            return res.status(400).json({ hata: 'Geçerli e-posta ve parfüm bilgisi gereklidir!' });
        }

        try {
            const pool = await poolPromise;
            const check = await pool.request()
                .input('email', sql.NVarChar(255), email)
                .input('pid', sql.Int, parfumID)
                .query('SELECT BildirimID FROM StokBildirimleri WHERE Email = @email AND ParfumID = @pid AND BildirildiMi = 0');

            if (check.recordset.length > 0) {
                return res.status(400).json({ hata: 'Bu parfüm için zaten bir talebiniz var!' });
            }

            await pool.request()
                .input('kid', sql.Int, kullaniciID)
                .input('email', sql.NVarChar(255), email)
                .input('pid', sql.Int, parfumID)
                .query('INSERT INTO StokBildirimleri (KullaniciID, Email, ParfumID) VALUES (@kid, @email, @pid)');

            res.status(200).json({ mesaj: 'Talebiniz alındı! Stok yenilendiğinde size e-posta ile haber vereceğiz.' });
        } catch (err) {
            console.error('Stok Bildirim Hatası:', err.message);
            res.status(500).json({ hata: 'Talep oluşturulamadı!' });
        }
    },

    // Test & iç modül için HMAC imzalama yardımcısı
    _signPaymentPayload: signPaymentPayload
};

module.exports = apiController;
