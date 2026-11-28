const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET ? process.env.JWT_SECRET.trim() : '';

if (!JWT_SECRET || JWT_SECRET.length < 16) {
    throw new Error(
        'KRİTİK GÜVENLİK HATASI: .env dosyasında en az 16 karakterlik geçerli bir JWT_SECRET tanımlanmalıdır.'
    );
}

const verifyToken = (req, res, next) => {
    let token = req.cookies ? req.cookies.kareToken : null;
    if (!token && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
        token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
        return res.status(401).json({ hata: 'Erişim reddedildi. Lütfen giriş yapın.' });
    }

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({ hata: 'Oturum geçersiz veya süresi dolmuş. Lütfen tekrar giriş yapın.' });
        }
        req.user = user;
        next();
    });
};

const isAdmin = (req, res, next) => {
    if (!req.user) {
        return res.status(401).json({ hata: 'Önce giriş yapmalısınız.' });
    }
    if (req.user.rol !== 'Admin') {
        return res.status(403).json({ hata: 'Bu işlem için yönetici yetkisi gerekmektedir!' });
    }
    next();
};

module.exports = { verifyToken, isAdmin, JWT_SECRET };
