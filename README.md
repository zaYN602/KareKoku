# KareKoku — Niş Parfüm & Dekant E-Ticaret Platformu

**KareKoku**, yüksek fiyatlı niş ve designer parfümleri 2 ml, 3 ml, 5 ml, 10 ml, 15 ml ve 25 ml steril dekant hacimlerinde sunan; **mililitre (ml) bazlı atomik envanter takibi**, **HMAC-SHA256 imzalı sandbox ödeme geçidi** ve **QR Orijinallik & Ana Flakon Batch Doğrulama** sistemi üzerine kurulu uçtan uca bir full-stack e-ticaret portföy projesidir.

---

## Problem ve Çözüm

Niş parfüm dekant pazarındaki iki temel teknik ve operasyonel soruna doğrudan mühendislik çözümü üretir:

1. **Çoklu Hacim — Tekil Ana Flakon Stok Tutarsızlığı:** Aynı ana flakondan farklı hacimlerde (2 ml–25 ml) eşzamanlı sipariş alındığında standart adet bazlı stok takibi yetersiz kalır. KareKoku tüm hacim satışlarını sunucu tarafında `SQL TRANSACTION` içinde atomik olarak ana flakonun `Kalan_Stok_ml` değerinden düşer (`WHERE Kalan_Stok_ml >= @Dusulecek`).
2. **Dekant Orijinallik Güven Sorunu:** Küçük cam şişelere aktarılan parfümlerde müşterinin ana flakon kaynağını doğrulayamaması. KareKoku her onaylanan dekant birimi için ana flakonun `Flakon_Batch` kaydına bağlı **128-bit kriptografik doğrulama token'ı** üretir, herkese açık `verify.html` sayfasından doğrulama sunar ve **5+ tekrarlı taramada olası etiket kopyalanması uyarısı** verir.

---

## Öne Çıkan Mimari Özellikler

- **Güvenlik Odaklı Backend (Express 5 + MSSQL):**
  - Tüm SQL sorguları parametreli (`@param`), sipariş oluşturmada `Parfum_Fiyatlari` tablosu üzerinden **sunucu tarafı fiyat/kupon/kargo hesaplama** ve atomik kupon limiti kontrolü (`KullanilanMiktar < KullanimSiniri`).
  - `JWT` (`HttpOnly` cookie + Bearer desteği), `bcrypt` şifre özetleme, kritik uçlarda sahip doğrulama (IDOR koruması), `crypto.randomInt` ile 10 dk TTL + maks 5 denemeli OTP, `express-rate-limit`, `xss` girdi temizliği ve `escapeHtml` ile XSS koruması.
  - KVKK uyumlu hesap silme (`DELETE /api/hesap-sil`): Geçmiş siparişi olan hesapları fatura/vergi yükümlülüğü gereği anonimleştirir, siparişi olmayan hesapları kalıcı olarak siler.
- **PCI-DSS Uyumlu Sandbox Ödeme Geçidi & Idempotency:**
  - İstemci tarafında ham kredi kartı/CVV bilgisi toplanmaz ve saklanmaz.
  - `POST /api/payment/initiate` (`Ödeme Bekliyor`) → `POST /api/payment/callback` (`HMAC-SHA256` `timingSafeEqual` imza kontrolü + `Odeme_Detay.PayTR_IslemNo` üzerinde `UPDLOCK/ROWLOCK` idempotency) akışı ile tekrarlı webhook çağrılarında çift stok düşümü engellenir.
- **QR Orijinallik, Batch Takip ve Termal Etiket Merkezi:**
  - Ödeme onayında her dekant adedi için `QR_Orijinallik` kaydı otomatik oluşur.
  - [verify.html](public/verify.html) üzerinden herkese açık mobil uyumlu doğrulama + tekrarlı tarama uyarısı.
  - [admin.html](public/admin.html) içinde veritabanı tabanlı QR kayıt yönetimi ve Xprinter 50×30mm `@media print` termal etiket yazdırma önizlemesi.
- **Erişilebilir ve Mobil Uyumlu Arayüz:**
  - Vanilla JS ES Modülleri, koyu/açık tema, 900px altında sol mobil navigasyon çekmecesi, gerçek `DogrulanmisAlici` yorum rozeti, 4 yönlü yorum sıralaması, site içi modal/toast diyalogları (sıfır native `alert`/`confirm`/`prompt`).

---

## Teknoloji Yığını

| Katman | Teknolojiler |
| :--- | :--- |
| **Backend** | Node.js, Express 5, `jsonwebtoken`, `bcrypt`, `cookie-parser`, `cors`, `express-rate-limit`, `xss`, `nodemailer` |
| **Veritabanı** | Microsoft SQL Server (MSSQL / `mssql` + `msnodesqlv8`), 18 ilişkisel tablo, View (`vw_KritikStok`, `vw_SiparisOzetleri`), Function (`fn_NetKarHesapla`), Trigger (`trg_Kullanicilar_SifreLog`) |
| **Frontend** | Vanilla JavaScript (ES Modules), Semantik HTML5, CSS3 (Dark/Light tema, responsive 2 sütun mobil vitrin), GSAP, `qrcodejs` |
| **Dokümantasyon** | Mermaid ERD, Sequence ve State Machine diyagramları ([docs/diagrams.md](docs/diagrams.md)) |

---

## Dürüst Kapsam ve Simülasyon Sınırları

Bu proje canlı prodüksiyona alınmak üzere değil, gerçekçi bir full-stack e-ticaret mimarisini sergilemek amacıyla hazırlanmıştır:

| Modül | Durum | Açıklama |
| :--- | :--- | :--- |
| **Katalog, Filtreleme, Koku Quiz'i, Sepet & Favoriler** | Tam Çalışır | Canlı MSSQL verisi, tek kaynak hacim fiyatlandırması ve anlık ml stok kontrolü. |
| **Kimlik Doğrulama, OTP, Şifre Sıfırlama & KVKK Hesap Silme** | Tam Çalışır | JWT + bcrypt + rate limit + atomik KVKK anonimleştirme/silme. |
| **Atomik ml Stok Düşümü & Admin Stok/Sipariş Yönetimi** | Tam Çalışır | Canlı DB üzerinde `PATCH /api/admin/stok/:id`, durum geçişleri ve `vw_KritikStok`. |
| **QR Orijinallik & Batch Doğrulama** | Tam Çalışır | Gerçek 128-bit kriptografik token üretimi, DB tarama sayacı ve tekrarlı tarama alarmı. |
| **Ödeme Geçidi (PayTR Mimarisi)** | Simüle (Sandbox) | Gerçek banka POS bağlantısı yerine **KareKoku Sandbox Payment Gateway** modalı ile gerçek `HMAC-SHA256` imza doğrulama ve webhook idempotency boru hattı çalıştırılır. |
| **Kargo Firması Entegrasyonu** | Simüle (Manuel Kayıt) | Admin panelinden firma ve takip numarası `Kargo` tablosuna yazılır ve müşteriye gösterilir; harici kargo API sorgusu yapılmaz. |
| **Termal Etiket Yazdırma** | Tarayıcı Baskı Önizlemesi | 50×30mm Xprinter oranında `@media print` CSS ile tarayıcı yazdırma diyaloğuna çıkarılır; doğrudan USB/ZPL yazıcı sürücüsü bağlanmaz. |
| **E-Posta Gönderimi (OTP)** | Opsiyonel SMTP | `.env` içine geçerli `EMAIL_USER`/`EMAIL_PASS` girilirse gerçek SMTP gönderimi yapar. |

---

## Proje Yapısı

```text
Kare_Koku/
├── server.js                      # Express 5 giriş noktası, CORS, Rate Limit, static serving
├── backend/
│   ├── config/db.js               # MSSQL bağlantı havuzu (.env tabanlı)
│   ├── middlewares/authMiddleware.js # JWT doğrulama ve Admin yetki kontrolü
│   ├── routes/apiRoutes.js        # REST API yönlendirmeleri
│   └── controllers/apiController.js  # İş mantığı (Auth, Sipariş, Sandbox Ödeme, QR, Admin)
├── database/
│   ├── schema.sql                 # Sıfırdan temiz kurulum şeması (18 tablo, indeks, view, fn)
│   ├── seed.sql                   # Temiz başlangıç verisi (40 parfüm, bcrypt hesaplar, batch, QR)
│   ├── migrate_phase1.sql         # Mevcut DB için Faz 1 idempotent yükseltme scripti
│   └── migrate_phase2.sql         # Mevcut DB için Faz 2 idempotent yükseltme scripti
├── docs/
│   └── diagrams.md                # Güncel Mermaid ERD, Sequence ve State Machine diyagramları
├── public/
│   ├── index.html                 # Ana mağaza, Hesabım, Ürün Detay ve Sandbox Ödeme arayüzü
│   ├── admin.html & admin.js      # Yönetim paneli (Özet, Sipariş/Kargo, Stok, QR Merkezi)
│   ├── verify.html                # Herkese açık QR Orijinallik & Batch doğrulama sayfası
│   ├── style.css                  # Tema, responsive düzen ve erişilebilirlik stilleri
│   └── js/                        # Modüler vitrin scriptleri (state, api, ui, auth, shop, cart, pdp, checkout, quiz, init)
└── .env.example                   # Ortam değişkeni şablonu
```

---

## Kurulum Rehberi

### Ön Gereksinimler
- **Node.js** v18+ (v20/v24 önerilir)
- **Microsoft SQL Server Express** (yerel `.\SQLEXPRESS` veya TCP/IP SQL Server) ve Windows üzerinde ODBC Driver for SQL Server

### 1. Depoyu Klonlayın ve Bağımlılıkları Kurun
```bash
git clone <repo-url>
cd Kare_Koku
npm install
```

### 2. Ortam Değişkenlerini Hazırlayın
`.env.example` dosyasını `.env` olarak kopyalayıp kendi yerel bilgilerinize göre doldurun:
```bash
cp .env.example .env
```
En azından aşağıdaki değerlerin tanımlı olduğundan emin olun:
- `JWT_SECRET`: En az 32 karakterlik rastgele gizli anahtar (tanımsızsa sunucu güvenlik gereği açılmaz).
- `PAYMENT_HMAC_SECRET`: Sandbox ödeme webhook'larını imzalamak için gizli anahtar.
- `DB_SERVER`, `DB_NAME`, `DB_TRUSTED_CONNECTION` (varsayılan: `.\SQLEXPRESS`, `Kare_Koku`, `true`).

### 3. Veritabanını Kurun (SQL Server Management Studio / `sqlcmd`)
1. İlk olarak [database/schema.sql](database/schema.sql) dosyasını çalıştırarak `Kare_Koku` veritabanını, tabloları, kısıtları, indeksleri, view ve fonksiyonları oluşturun.
2. Ardından [database/seed.sql](database/seed.sql) dosyasını çalıştırarak 40 parfüm, fiyat matrisi, demo kullanıcılar, `Flakon_Batch` ve örnek `QR_Orijinallik` verilerini yükleyin.

### 4. Uygulamayı Başlatın
```bash
npm start
```
Sunucu varsayılan olarak `http://localhost:3000` adresinde başlar:
- **Vitrin:** `http://localhost:3000/`
- **Yönetim Paneli:** `http://localhost:3000/admin.html`
- **QR Orijinallik Doğrulama:** `http://localhost:3000/verify.html`

---

## Örnek Demo Hesapları (`database/seed.sql`)

| Rol | E-Posta | Şifre | Açıklama |
| :--- | :--- | :--- | :--- |
| **Müşteri (User)** | `yusuf@gmail.com` | `KareKoku123!` | Geçmiş siparişleri bulunan standart müşteri hesabı |
| **Müşteri (User)** | `eren@gmail.com` | `KareKoku123!` | Standart müşteri hesabı |
| **Yönetici (Admin)** | `mertakbulut6060@gmail.com` | *(Kayıtlı bcrypt hash)* | Yeni bir admin test etmek için `Kullanicilar` tablosunda herhangi bir hesabın `Yetki` sütununu `'Admin'` yapabilirsiniz. |

> **Kupon Test Kodu:** Ödeme adımında `KARE200` (200 TL indirim) kuponunu test edebilirsiniz.

---

## Temel API Uçları

| Metot & Yol | Yetki | Açıklama |
| :--- | :--- | :--- |
| `GET /api/parfumler` | Public | Tüm parfümler, tek kaynak hacim fiyatları ve canlı `Kalan_Stok_ml` |
| `POST /api/register`, `/api/login`, `/api/logout` | Public | Kayıt (OTP), JWT girişi ve güvenli cookie temizliği |
| `POST /api/payment/initiate` | User (JWT) | Sunucu tarafı tutar hesabı + `Ödeme Bekliyor` siparişi başlatma |
| `POST /api/payment/callback` | HMAC-SHA256 | İmzalı ödeme webhook'u, idempotency, atomik stok düşümü ve QR üretimi |
| `POST /api/payment/sandbox-complete` | User (JWT) | Tarayıcıdaki Sandbox Gateway simülasyon köprüsü |
| `GET /api/qr/verify/:token` | Public | 128-bit QR doğrulama, tarama sayacı ve tekrarlı tarama uyarısı |
| `DELETE /api/hesap-sil` | User (JWT) | KVKK uyumlu hesap anonimleştirme veya kalıcı silme |
| `GET /api/admin/ozet`, `/stok`, `/siparisler`, `/qr-kayitlari` | Admin (JWT) | Gerçek verili yönetim paneli rapor ve listeleri |
| `PATCH /api/admin/stok/:id`, `POST /api/admin/kargo`, `POST /api/admin/qr-olustur` | Admin (JWT) | Canlı ml stok güncelleme, kargo takip kaydı ve manuel QR üretimi |

---

## Sistem Diyagramları

Güncel ER diyagramı, HMAC-SHA256 ödeme akışı, QR doğrulama akışı ve sipariş durum makinesi için [docs/diagrams.md](docs/diagrams.md) dosyasına göz atabilirsiniz.
