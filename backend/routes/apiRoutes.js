const apiController = require('../controllers/apiController');
const { verifyToken, isAdmin } = require('../middlewares/authMiddleware');

module.exports = function (app) {
    // Kimlik Doğrulama, OTP & KVKK Hesap Silme
    app.post('/api/register', apiController.register);
    app.post('/api/login', apiController.login);
    app.post('/api/logout', apiController.logout);
    app.delete('/api/hesap-sil', verifyToken, apiController.hesapSil);
    app.delete('/api/hesap-sil/:kullaniciID', verifyToken, apiController.hesapSil);
    app.post('/api/verify-register-otp', apiController.verifyRegisterOtp);
    app.post('/api/resend-register-otp', apiController.resendRegisterOtp);

    // Şifre Yönetimi
    app.post('/api/sifre-sifirla', apiController.sifreSifirla);
    app.post('/api/sifre-yeni-belirle', apiController.sifreYeniBelirle);
    app.post('/api/sifre-degistir', verifyToken, apiController.sifreDegistir);

    // Vitrin & Kupon
    app.get('/api/parfumler', apiController.getParfumler);
    app.post('/api/kupon', apiController.kuponKontrol);

    // Ödeme Geçidi (KareKoku Sandbox Payment Gateway — HMAC-SHA256 & Idempotent Webhook)
    app.post('/api/payment/initiate', verifyToken, apiController.paymentInitiate);
    app.post('/api/payment/sandbox-complete', verifyToken, apiController.paymentSandboxComplete);
    app.post('/api/payment/callback', apiController.paymentCallback);

    // QR Orijinallik Doğrulama (Public)
    app.get('/api/qr/verify/:token', apiController.verifyQrToken);

    // Sipariş & Adres (Auth + IDOR Korumalı)
    app.post('/api/siparis', verifyToken, apiController.siparisOlustur);
    app.get('/api/siparislerim/:kullaniciID', verifyToken, apiController.siparislerim);
    app.get('/api/adreslerim/:kullaniciID', verifyToken, apiController.adreslerim);
    app.post('/api/adres-ekle', verifyToken, apiController.adresEkle);
    app.delete('/api/adres-sil/:adresID', verifyToken, apiController.adresSil);

    // Yorumlar
    app.get('/api/yorumlar/:parfumID', apiController.getYorumlar);
    app.post('/api/yorum-ekle', verifyToken, apiController.yorumEkle);

    // Favoriler & Stok Bildirimi
    app.get('/api/favoriler/:id', verifyToken, apiController.getFavoriler);
    app.post('/api/favoriler', verifyToken, apiController.toggleFavori);
    app.post('/api/stok-bildirim', apiController.stokBildirim);

    // Admin Paneli
    app.get('/api/admin/siparisler', verifyToken, isAdmin, apiController.adminSiparisler);
    app.get('/api/admin/ozet', verifyToken, isAdmin, apiController.adminOzet);
    app.get('/api/admin/stok', verifyToken, isAdmin, apiController.adminStok);
    app.patch('/api/admin/stok/:id', verifyToken, isAdmin, apiController.adminStokGuncelle);
    app.post('/api/admin/kargo', verifyToken, isAdmin, apiController.adminKargoKaydet);
    app.post('/api/admin/siparis-guncelle', verifyToken, isAdmin, apiController.adminSiparisGuncelle);
    app.get('/api/admin/qr-kayitlari', verifyToken, isAdmin, apiController.adminQrKayitlari);
    app.post('/api/admin/qr-olustur', verifyToken, isAdmin, apiController.adminQrOlustur);
};
