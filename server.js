require('dotenv').config();
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');

// Başlangıçta JWT_SECRET doğrulaması (yoksa fail-fast)
require('./backend/middlewares/authMiddleware');

const app = express();

// İstek loglama
app.use((req, res, next) => {
    if (process.env.NODE_ENV !== 'test') {
        console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
    }
    next();
});

// Ortam değişkeninden yönetilen sıkı CORS politikası
const varsayilanOriginler = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5500',
    'http://127.0.0.1:5500'
];
const izinVerilenOriginler = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map(o => o.trim()).filter(Boolean)
    : varsayilanOriginler;

app.use(cors({
    origin: function (origin, callback) {
        if (!origin || izinVerilenOriginler.includes(origin)) {
            callback(null, true);
        } else {
            callback(new Error('CORS politikası gereği erişim engellendi!'));
        }
    },
    credentials: true
}));

// Genel API Hız Sınırı (15 dakikada 500 istek)
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 500,
    standardHeaders: true,
    legacyHeaders: false,
    message: { hata: 'Çok fazla istek gönderdiniz, lütfen daha sonra tekrar deneyin.' }
});

// Hassas Kimlik Doğrulama & OTP İşlemleri Sınırı (15 dakikada 10 istek)
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { hata: 'Çok fazla deneme yaptınız, lütfen 15 dakika bekleyin.' }
});

app.use('/api/', apiLimiter);
app.use('/api/login', authLimiter);
app.use('/api/register', authLimiter);
app.use('/api/verify-register-otp', authLimiter);
app.use('/api/resend-register-otp', authLimiter);
app.use('/api/sifre-sifirla', authLimiter);
app.use('/api/sifre-yeni-belirle', authLimiter);
app.use('/api/sifre-degistir', authLimiter);

app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(express.static('public'));

// API Rotaları (Route -> Controller mimarisi)
require('./backend/routes/apiRoutes')(app);

// Merkezi Hata Yakalayıcı (CORS / JSON parse vb.)
app.use((err, req, res, next) => {
    if (err && err.message && err.message.includes('CORS')) {
        return res.status(403).json({ hata: err.message });
    }
    if (err && err.type === 'entity.parse.failed') {
        return res.status(400).json({ hata: 'Geçersiz JSON gövdesi!' });
    }
    console.error('Sunucu Hatası:', err);
    res.status(500).json({ hata: 'Beklenmeyen bir sunucu hatası oluştu.' });
});

const PORT = parseInt(process.env.PORT, 10) || 3000;
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`✅ KareKoku sunucusu aktif (Port: ${PORT})`);
    });
}

module.exports = app;
