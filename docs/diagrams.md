# KareKoku — Sistem Mimarisi ve Mermaid Diyagramları

Bu doküman, [database/schema.sql](../database/schema.sql) veritabanı şeması ve [backend/controllers/apiController.js](../backend/controllers/apiController.js) iş mantığı ile birebir senkronize güncel sistem diyagramlarını içerir.

---

## 1. Varlık-İlişki Diyagramı (ERD)

Ana çekirdek e-ticaret, envanter (flakon ml takibi), ödeme idempotency, kargo, müşteri etkileşimi ve **QR Orijinallik & Batch Takip** tabloları:

```mermaid
erDiagram
    Kategoriler ||--o{ Parfumler : "sınıflandırır"
    Parfumler ||--o{ Parfum_Fiyatlari : "hacim fiyatlarına sahip"
    Parfumler ||--o{ Flakon_Batch : "lot kayıtlarına sahip"
    Tedarikciler ||--o{ Flakon_Batch : "ana flakon tedarik eder"
    Tedarikciler ||--o{ Ambalaj_Stok : "ambalaj tedarik eder"
    Tedarikciler ||--o{ Tedarik_Islemleri : "tedarik faturası"

    Kullanicilar ||--o{ Adres_Tablosu : "adres tanımlar"
    Kullanicilar ||--o{ Siparisler : "sipariş verir"
    Kullanicilar ||--o{ Yorumlar : "yorum yazar"
    Kullanicilar ||--o{ Favoriler : "favoriler"
    Kullanicilar ||--o{ StokBildirimleri : "stok talebi açar"
    Kullanicilar ||--o{ Sifre_Degisim_Log : "şifre geçmişi"

    Personeller ||--o{ Siparisler : "siparişi işler"
    Adres_Tablosu ||--o{ Siparisler : "teslimat adresi"
    Siparisler ||--|{ Siparis_Detay : "satırlarını içerir"
    Parfum_Fiyatlari ||--o{ Siparis_Detay : "satılan hacim"

    Siparisler ||--o| Odeme_Detay : "ödeme kaydı (1:1)"
    Siparisler ||--o| Kargo : "kargo kaydı (1:1)"

    Siparis_Detay ||--o{ QR_Orijinallik : "birim başına 128-bit QR"
    Flakon_Batch ||--o{ QR_Orijinallik : "doldurulan kaynak lot"

    Parfumler ||--o{ Yorumlar : "değerlendirilir"
    Parfumler ||--o{ Favoriler : "favorilenir"
    Parfumler ||--o{ StokBildirimleri : "bekleme listesi"

    Kullanicilar {
        int KullaniciID PK
        nvarchar AdSoyad
        nvarchar Email UK
        nvarchar Sifre
        bit MailOnayliMi
        nvarchar Yetki
    }

    Parfumler {
        int ParfumID PK
        int KategoriID FK
        nvarchar Marka
        nvarchar Ad
        decimal Bir_ml_Maliyeti
        int Ana_Sise_Hacmi_ml
        int Kalan_Stok_ml
    }

    Parfum_Fiyatlari {
        int SatisID PK
        int ParfumID FK
        int Hacim_ml UK
        decimal SatisFiyati
    }

    Siparisler {
        int SiparisID PK
        int KullaniciID FK
        int AdresID FK
        int PersonelID FK
        decimal ToplamTutar
        nvarchar KuponKodu
        nvarchar SiparisDurumu
        datetime2 SiparisTarihi
    }

    Siparis_Detay {
        int SiparisDetayID PK
        int SiparisID FK
        int SatisID FK
        int Adet
        decimal SatisFiyati
        decimal SatisAnlikMaliyet
    }

    Odeme_Detay {
        int OdemeDetayID PK
        int SiparisID FK
        nvarchar PayTR_IslemNo UK
        decimal KomisyonKesinti
        nvarchar Durum
    }

    Kargo {
        int KargoID PK
        int SiparisID FK
        nvarchar KargoFirmasi
        nvarchar TakipKodu
        datetime2 KargoyaVerilisTarihi
    }

    Flakon_Batch {
        int BatchID PK
        int ParfumID FK
        int TedarikciID FK
        nvarchar BatchKodu UK
        date TedarikTarihi
        bit AktifMi
    }

    QR_Orijinallik {
        int QRID PK
        nvarchar Token UK
        int SiparisDetayID FK
        int BatchID FK
        datetime2 DolumTarihi
        int TaramaSayisi
        datetime2 IlkTaramaTarihi
        datetime2 SonTaramaTarihi
    }

    Kuponlar {
        int KuponID PK
        nvarchar Kod UK
        nvarchar IndirimTipi
        decimal IndirimDegeri
        int KullanimSiniri
        int KullanilanMiktar
        nvarchar Durum
    }
```

---

## 2. Sipariş ve Sandbox Ödeme Geçidi Akışı (HMAC-SHA256 + Idempotency)

Ödeme adımında ham kart verisi toplanmaz (PCI-DSS uyumlu akış). Tutar, indirim ve kargo kuralı yalnızca sunucu tarafında `Parfum_Fiyatlari` tablosundan hesaplanır; stok düşümü ve QR üretimi sadece geçerli HMAC-SHA256 imzalı callback onayında atomik olarak gerçekleşir.

```mermaid
sequenceDiagram
    actor Musteri as Müşteri (Tarayıcı)
    participant API as Express API
    participant GW as Sandbox Payment Gateway
    participant DB as SQL Server (Kare_Koku)

    Musteri->>API: POST /api/payment/initiate (Adres, Sepet, Kupon)
    API->>DB: BEGIN TRAN — Parfum_Fiyatlari & Kuponlar & Stok kontrolü
    API->>DB: INSERT Siparisler (Durum='Ödeme Bekliyor') + Siparis_Detay + Odeme_Detay (Durum='Bekliyor')
    DB-->>API: COMMIT (siparisID, merchantOid, toplamKurus)
    API-->>Musteri: 200 OK (Sunucu onaylı tutar + merchantOid)

    Musteri->>GW: Sandbox Modalı — "Ödemeyi Onayla" veya "Ödeme Başarısız"
    GW->>API: POST /api/payment/callback (HMAC-SHA256 X-PayTR-Signature)
    API->>API: timingSafeEqual(beklenenImza, gelenImza)

    alt Geçersiz HMAC İmzası
        API-->>GW: 403 Forbidden (İmza doğrulama hatası)
    else Geçerli İmza ve status = "failed"
        API->>DB: UPDATE Odeme_Detay='Başarısız', Siparisler='İptal' (Stok dokunulmaz)
        API-->>Musteri: 200 OK (Ödeme başarısız, sepet korunur)
    else Geçerli İmza ve status = "success"
        API->>DB: SELECT Odeme_Detay WITH (UPDLOCK, ROWLOCK)
        alt Zaten "Başarılı" (Tekrarlı Webhook / Replay)
            API-->>GW: 200 OK (idempotent: true — ikinci stok düşümü engellendi)
        else İlk Onay
            API->>DB: UPDATE Parfumler SET Kalan_Stok_ml -= (ml * adet) WHERE Kalan_Stok_ml >= talep
            API->>DB: UPDATE Kuponlar (atomik KullanilanMiktar < KullanimSiniri)
            API->>DB: INSERT QR_Orijinallik (birim başına 128-bit token + aktif Flakon_Batch)
            API->>DB: UPDATE Odeme_Detay='Başarılı', Siparisler='Yeni'
            DB-->>API: COMMIT
            API-->>Musteri: 200 OK (siparisID + qrKodlari[])
        end
    end
```

---

## 3. QR Orijinallik ve Batch Doğrulama Akışı

Müşteri dekant şişesi üzerindeki karekodu okuttuğunda veya `verify.html?token=...` bağlantısını açtığında, herkese açık doğrulama ucu atomik olarak tarama sayacını artırır ve olası etiket kopyalanmasına karşı eşik kontrolü yapar.

```mermaid
sequenceDiagram
    actor Kullanici as Müşteri / Ziyaretçi
    participant UI as verify.html
    participant API as Express API
    participant DB as SQL Server (QR_Orijinallik & Flakon_Batch)

    Kullanici->>UI: QR kodu okutur (/verify.html?token=...)
    UI->>API: GET /api/qr/verify/:token
    API->>API: Regex format doğrulama (^[a-f0-9]{32,64}$)

    alt Geçersiz Format
        API-->>UI: 400 Bad Request (GECERSIZ_FORMAT)
    else Geçerli Format
        API->>DB: UPDATE QR_Orijinallik SET TaramaSayisi += 1, IlkTaramaTarihi = ISNULL(..., GETDATE())
        alt Kayıt Yok
            API-->>UI: 404 Not Found (GECERSIZ — Sahte/Kayıtsız risk)
        else Kayıt Bulundu
            API->>DB: JOIN Flakon_Batch + Tedarikciler + Siparis_Detay + Parfum_Fiyatlari + Parfumler
            alt TaramaSayisi >= 5
                API-->>UI: 200 OK (TEKRARLI_TARAMA_UYARISI + ürün & batch detayları)
            else TaramaSayisi < 5
                API-->>UI: 200 OK (ORIJINAL + ürün, notalar, batch, tedarikçi, dolum tarihi)
            end
        end
    end
```

---

## 4. Standart Sipariş Durum Makinesi (`CK_Siparisler_Durum`)

Veritabanı seviyesinde `CK_Siparisler_Durum` check kısıtı ile garanti altına alınan tekil sipariş yaşam döngüsü:

```mermaid
stateDiagram-v2
    [*] --> OdemeBekliyor : POST /api/payment/initiate
    OdemeBekliyor : Ödeme Bekliyor

    OdemeBekliyor --> Yeni : Webhook Başarılı (HMAC OK + Stok Düşümü + QR Üretimi)
    OdemeBekliyor --> Iptal : Webhook Başarısız (Stok Etkilenmez)

    Yeni --> Hazirlaniyor : Admin hazırlığa alır
    Yeni --> Iptal : Admin iptal eder

    Hazirlaniyor --> Kargolandi : POST /api/admin/kargo (Takip Kodu Kaydı)
    Hazirlaniyor --> Iptal : Admin iptal eder

    Kargolandi : Kargolandı
    Kargolandi --> TeslimEdildi : Müşteriye teslim edildi

    TeslimEdildi : Teslim Edildi
    Iptal : İptal

    TeslimEdildi --> [*]
    Iptal --> [*]
```
