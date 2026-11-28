# KareKoku Projesi — Kapsamlı Teknik, Mimari ve Çapraz Tutarlılık Denetim Raporu

**Denetim Kapsamı:** `C:\Users\merta\OneDrive\Masaüstü\Kare_Koku` kök dizinindeki tüm uygulama kodları (Frontend/Backend), SQL veritabanı scripti, Excel finansal modeli, SDLC dokümanı (gömülü 50+ görsel dâhil), bağımsız diyagram görselleri, yapılandırma dosyaları ve bakım/refactor scriptleri.  
**Denetim Türü:** Salt okunur (mevcut hiçbir proje dosyasında değişiklik yapılmamıştır).

---

## İncelenen Dosya Envanteri ve Okunabilirlik Durumu

| Kategori | İncelenen Varlıklar | Durum |
| :--- | :--- | :--- |
| **SQL Veritabanı** | `KareKokuTümKodlar (1).sql` (2.086 satır; 18 tablo, 2 view, 2 fonksiyon, 1 SP, seed veriler) | Tamamen okundu |
| **Excel Finansal Model** | `Maliyet_Hesabı_Karekoku 1-5.xlsx` (11 çalışma sayfası, tüm formüller ve önbellek değerleri) | Tamamen okundu (XML formül çıkarımı) |
| **SDLC Dokümanı** | `KareKoku SDLC.docx` (15,4 MB; 9 bölüm, tablolar, ekler ve gömülü tüm diyagramlar `media/image*.png`) | Tamamen okundu (XML + gömülü görseller) |
| **Bağımsız Diyagram & Görseller** | `1131.png`, `14141.png`, `141414.png`, `2131.png`, `353532.png`, `Poster.jpeg`, `KareKoku Logo.png`, `public/parfüm RESİM/` (39 görsel) | Tamamen incelendi |
| **Backend Kodu** | `server.js`, `package.json`, `.env`, `.gitignore`, `backend/config/db.js`, `backend/middlewares/authMiddleware.js`, `backend/routes/apiRoutes.js`, `backend/controllers/apiController.js`, `backend/alter_db.js`, `backend/test_mail.js` | Tamamen okundu |
| **Frontend Kodu** | `public/index.html`, `public/style.css`, `public/admin.html`, `public/admin.js`, `public/js/{api,auth,cart,checkout,init,main,pdp,quiz,shop,state,ui}.js` | Tamamen okundu |
| **Kök Dizin Yardımcı Scriptleri** | 24 adet bakım/refactor/scratch `.js` dosyası (`apply_phase2.js`, `scratch_price.js`, `scratch_xss.js`, `update_prices.js`, `create_new_tables.js`, `update_role.js`, `clean_db*.js` vb.) | Tamamen tarandı ve kritik olanlar okundu |
| **Harici Linkler (Okunamayan)** | `KareKoku SDLC.docx` EK-4 ve EK-5 içindeki iki SharePoint Excel bağlantısı (kurumsal oturum gerektiren harici bulut linkleri) | Harici ağ/yetki nedeniyle erişilmedi |

---

## 1. Güçlü Yönler ve İyi Tasarlanmış Kısımlar

1. **Net Problem Tanımı ve Pazar Doğrulaması (`KareKoku SDLC.docx` Bölüm 1.4–1.7):**
   - Niş parfüm pazarındaki "yüksek şişe maliyeti + kör alış riski + orijinallik şüphesi" problemini 72 kişilik hedef kitle anketi verileriyle (%83,3 18–24 yaş, %55,6 kör alış çekincesi, %51,4 orijinallik kaygısı, %68,1 akıllı öneri beklentisi) somutlaştırması akademik ve iş geliştirme açısından çok sağlamdır.
   - "İlk Satış İlkesi (First Sale Doctrine)" ile fikri mülkiyet riskinin ele alınması, hava temassız peristaltik pompa + 18°C depolama ile oksidasyon riskinin ve paralel ithalatla distribütör ambargosunun planlanması gerçekçi operasyonel farkındalık göstermektedir.
   - Öğrenci projelerinde sıkça unutulan **Sweat Equity (Ter Sermayesi)** kavramının nakit akışından ayrıştırılarak değerlemeye eklenmesi (`SDLC.docx` Bölüm 3.2) bilinçli bir finansal yaklaşımdır.

2. **İlişkisel Veritabanında Temel 3NF Kurulumu ve Mililitre Bazlı Envanter Fikri (`KareKokuTümKodlar (1).sql`):**
   - Adreslerin `Kullanicilar` tablosundan ayrılıp `Adres_Tablosu`'na taşınması, ürünlerin hacim bazlı varyasyonlarının `Parfum_Fiyatlari` tablosuyla modellenmesi, `Siparis_Detay` ara tablosuyla sipariş–ürün N:M ilişkisinin çözülmesi ve `Parfumler.Kalan_Stok_ml >= 0` için `CK_Parfumler_Stok_Limit` CHECK kısıtının konulması doğru tasarım refleksleridir.
   - Türkçe karakterler için tüm metin sütunlarında tutarlı biçimde `NVARCHAR` ve parasal tutarlar için `DECIMAL(10,2)` / `DECIMAL(15,2)` / `DECIMAL(18,2)` tercih edilmiştir.

3. **Güvenlik ve Performans İyileştirme Refleksleri (`server.js`, `backend/routes/apiRoutes.js`, `backend/middlewares/authMiddleware.js`):**
   - `bcrypt` ile şifre hashleme, `JWT` + `HttpOnly` cookie desteği, `express-rate-limit` ile genel (`/api/`) ve hassas oturum uçlarına (`authLimiter`) istek sınırı eklenmesi olumludur.
   - `backend/routes/apiRoutes.js` içinde:
     - SMTP soket sızıntısını önlemek için tek global `nodemailer` transporter kullanılması (satır 4–7).
     - `/api/register` akışında e-posta gönderimi başarısız olursa kullanıcı kaydını geri alan `sql.Transaction` kullanımı (satır 31–63).
     - `/api/siparis` içinde atomik koşullu stok düşümü (`WHERE ParfumID = @ParfumID3 AND Kalan_Stok_ml >= @Dusulecek` + `rowsAffected[0] === 0` kontrolü, satır 334–340) ile temel yarış durumu (overselling) engelleme çabası.
     - `/api/siparislerim/:kullaniciID`, `/api/adreslerim/:kullaniciID` ve `/api/adres-sil/:adresID` uçlarında `verifyToken` + sahiplik (IDOR) kontrolü (satır 380–383, 418–421, 618–632).
     - `/api/admin/*` rotalarının `verifyToken, isAdmin` ile korunması (satır 705, 729, 749, 762).
   - Veritabanı bağlantı havuzu (`poolPromise` — `backend/config/db.js`) tekil global pool olarak kurgulanmıştır.

4. **Frontend Modüler Ayrıştırması ve E-Ticaret UX Detayları (`public/index.html`, `public/js/*.js`, `public/style.css`):**
   - Saf Vanilla JS ile ES Modules (`main.js` üzerinden 10 ayrı modül) ayrımı, skeleton loading (`shop.js:7-10`), 300ms debounce'lu canlı arama önerileri (`shop.js:187-193`), 5 soruluk "İmza Kokunu Bul" quiz motoru (`quiz.js`), ücretsiz kargo ilerleme çubuğu (`cart.js:71-73`), dinamik `Product` JSON-LD enjeksiyonu (`pdp.js:22-43`) ve koyu/açık tema geçişi (`style.css`, `init.js`) niş parfüm mağazası vizyonuna yakışan başarılı özelliklerdir.

---

## 2. Varlık Bazlı Detaylı İnceleme (Eksikler & Hatalar)

### 2.1. SQL Kodları (`KareKokuTümKodlar (1).sql`)

1. **Eksik Kısıtlar (UNIQUE, CHECK, FK) ve Tekrarlı Veri Bütünlüğü Bozulması:**
   - **`Parfum_Fiyatlari` tablosunda `UNIQUE (ParfumID, Hacim_ml)` kısıtı yok:** Seed verisinde tam **37 adet mükerrer `(ParfumID, Hacim_ml)` çifti** oluşmuştur (ör. `ParfumID=1, Hacim_ml=2` için hem `SatisID=29` hem `SatisID=45`; `ParfumID=30` için tüm 6 hacim ikişer kez `SatisID=219..230`). Ayrıca `ParfumID=8` (`Frederic Malle - Portrait of a Lady`) için `Parfum_Fiyatlari` tablosunda **hiç kayıt yoktur**.
   - **Eksik Foreign Key'ler:**
     - `Sifre_Degisim_Log.KullaniciID` sütununda `Kullanicilar`'a FK yok (satır 327–336, 2008–2058).
     - `StokBildirimleri.KullaniciID` sütununda `Kullanicilar`'a FK yok (satır 343–354).
   - **1:1 İlişki Kısıtı Eksik:** `Kargo.SiparisID` ve `Odeme_Detay.SiparisID` sütunlarında `UNIQUE` kısıtı bulunmadığından aynı siparişe birden fazla kargo/ödeme kaydı girilebilir (SDLC Bölüm 4.3.5'te 1:1 vaat edilmesine rağmen).
   - **Favorilerde Mükerrerlik Kısıtı Yok:** `Favoriler` tablosunda `UNIQUE (KullaniciID, ParfumID)` yok.
   - **Eksik CHECK Kısıtları:**
     - `Yorumlar.Puan` için `CHECK (Puan BETWEEN 1 AND 5)` yok (uygulama 999 veya -5 puan yazabilir).
     - `Siparis_Detay.Adet > 0`, `Siparis_Detay.SatisFiyati >= 0`, `Parfum_Fiyatlari.Hacim_ml > 0`, `Parfum_Fiyatlari.SatisFiyati > 0`, `Kuponlar.IndirimTipi IN ('Yuzde','Tutar')`, `Ambalaj_Stok.KalanStok >= 0`, `Siparisler.SiparisDurumu` durum kümesi kısıtı yok.
   - **Yetim Sipariş Verisi:** `Siparisler` tablosundaki ilk 30 siparişin (`SiparisID 1..30`) **`Siparis_Detay` tablosunda hiçbir satırı yoktur** (`Siparis_Detay` `SiparisID=31` ile başlamaktadır). Bu nedenle `vw_SiparisOzetleri` ilk 30 siparişte `SatilanUrunler = NULL` döndürür; `fn_MusteriSiparisGecmisi` ise `INNER JOIN` yaptığı için 1–30 arası kullanıcıların siparişlerini **hiç döndürmez**.

2. **Veri Tipi ve Tasarım Zafiyetleri:**
   - **Tarih Tipleri:** Tüm tarih alanları (`KayitTarihi`, `SiparisTarihi`, `KargoyaVerilisTarihi`, `BitisTarihi`, `DegisimTarihi`, `TalepTarihi`, `Tarih`) eski `DATETIME` olarak tanımlıdır; modern hassasiyet ve saat dilimi uyumu için `DATETIME2(0)` veya `DATETIMEOFFSET` kullanılmalıdır.
   - **`Kullanicilar.Email` Uzunluğu:** `NVARCHAR(50)` (satır 34) RFC 5321 (maks. 254–320 karakter) için yetersizdir; `StokBildirimleri.Email` ise `NVARCHAR(255)` olup tutarsızdır.
   - **3NF / İlişki Kopuklukları:**
     - `Parfumler.Notalar` virgülle ayrılmış tek metin (`NVARCHAR(255)`) olarak tutulmaktadır (1NF ihlali — atomik değil; ayrı `Notalar` + `Parfum_Notalari` ara tablosu yok).
     - `Siparisler` tablosunda `KuponID` (nullable FK) ve `IndirimTutari` / `KargoUcreti` sütunları yoktur; hangi siparişte hangi kuponun kullanıldığı ve kargo bedelinin ne kadar olduğu geriye dönük denetlenememektedir.
     - `Parfumler` tablosunda `Cinsiyet`, `KokuAilesi` ve `GorselYolu` sütunları yoktur; bu yüzden Frontend (`shop.js:18-57`) 38 parfümü statik JS sözlüğüyle eşleştirmek zorunda kalmıştır.
     - `Tedarik_Islemleri` ile `Parfumler` / `Ambalaj_Stok` arasında hiçbir ilişki tablosu yoktur; yapılan ithalatın hangi parfümün stoğunu artırdığı SQL'de takip edilememektedir.
     - **QR Orijinallik / Batch Takip Tablosu Yok:** Platformun ana vaadi olan QR orijinallik belgesi, şişe/flakon batch kodu, tedarik faturası bağlantısı ve tarama loglarını tutan hiçbir tablo yoktur.

3. **İş Mantığı, Stok, Maliyet ve Vergi Hesaplama Hataları:**
   - **`fn_NetKarHesapla` Tamamen Hatalı (`KareKokuTümKodlar (1).sql:8-24`):**
     ```sql
     SET @NetKar = (@ToplamTutar / 1.20) - ISNULL(@Komisyon, 0);
     ```
     Bu fonksiyon **ürün maliyetini (COGS), şişe/ambalaj maliyetini, kargo giderini, dolum firesini ve kurumlar vergisini hiç düşmeden** yalnızca KDV hariç cirodan PayTR komisyonunu çıkarıp bunu "Net Kâr" olarak döndürmektedir. Ayrıca `Odeme_Detay` tablosunda aynı `SiparisID` için birden fazla satır olursa belirsiz sonuç üretir ve `Siparisler` kaydı yoksa `NULL` döner.
   - **`Siparis_Detay.SatisAnlikMaliyet` Tamamen Sıfır:** Tablodaki mevcut tüm satırlarda (satır 1606–1721) `SatisAnlikMaliyet = 0.00` kayıtlıdır.
   - **Ambalaj ve Fire Düşümü Yok:** `Ambalaj_Stok` tablosu (2ml–25ml cam şişeler, kutular, etiketler, pelur) oluşturulmuş ancak sipariş sırasında ne SQL trigger ile ne de uygulama koduyla hiçbir zaman düşülmemektedir. Dekant dolum firesi (ör. %1–5) SQL stok düşümünde hesaba katılmamaktadır.
   - **`KuponEkle` SP Güvenliği ve Tip Uyuşmazlığı (`satır 2068–2086`):** `@Tip NVARCHAR(50)` parametresi alıyor ancak `Kuponlar.IndirimTipi` sütunu `NVARCHAR(10)` (truncation riski); `BEGIN CATCH` bloğu hatayı sadece `PRINT` ile yutuyor (`THROW` etmiyor), çağıran uygulama başarısızlığı anlayamaz.
   - **Düz Metin Şifreler:** `Kullanicilar` seed verisinde 48 kullanıcının **32'sinin şifresi düz metindir** (`123456`, `1234567890`, `deneme123`; satır 664–726) ve `Sifre_Degisim_Log` satır 1574'te eski düz metin şifre `'123456'` açıkta durmaktadır.

4. **İndeks, Eşzamanlılık (Concurrency) ve Performans Riskleri:**
   - **Hiçbir Foreign Key sütununda Non-Clustered Index yoktur** (`NON-PK INDEXES = 0`). `Siparisler(KullaniciID, SiparisTarihi DESC)`, `Siparis_Detay(SiparisID)`, `Siparis_Detay(SatisID)`, `Parfum_Fiyatlari(ParfumID, Hacim_ml)`, `Yorumlar(ParfumID, Tarih DESC)`, `Adres_Tablosu(KullaniciID)`, `Favoriler(KullaniciID, ParfumID)` ve `StokBildirimleri(ParfumID, BildirildiMi)` indekslerinin olmaması veri büyüdükçe tam tablo taramasına (Table Scan) yol açacaktır.
   - **Trigger Eksikliği:** Scriptte `0` trigger vardır; oysa `Sifre_Degisim_Log` tablosunda 15 geçmiş kayıt bulunması bir zamanlar veritabanında bulunan şifre loglama trigger'ının script dışına düştüğünü göstermektedir.
   - **Eşzamanlı Kupon ve Stok Riski:** Kupon güncellemesi (`apiRoutes.js:356-359`) `WHERE Kod = @kod` ile yapılmakta, `AND KullanilanMiktar < KullanimSiniri AND Durum = 'Aktif'` koşulu içermemektedir; 1 kullanımlık kupon iki eşzamanlı istekte 2 kez kullanılabilir. Ayrıca `Siparisler` içinde aynı `ParfumID` farklı ml'lerle (ör. 5ml + 10ml) sepete eklendiğinde `apiRoutes.js:293-299` bellekteki ilk `Kalan_Stok_ml` değerini her iterasyonda güncelllemeden kontrol etmektedir (sonuçta satır 336'daki `UPDATE ... WHERE Kalan_Stok_ml >= @Dusulecek` yakalar ama ilk kontrol yanıltıcıdır).

---

### 2.2. Diyagramlar (SDLC.docx Gömülü Diyagramlar & Kök Dizindeki 5 Bağımsız Diyagram)

Projede **birbiriyle çelişen iki ayrı diyagram seti** bulunmaktadır: `KareKoku SDLC.docx` içine gömülü koyu tema diyagramlar (`image26`, `image27`, `image9`, `image6`, `image11`, `image7`) ve proje kök dizininde bırakılmış açık tema Mermaid diyagramları (`1131.png`, `14141.png`, `141414.png`, `2131.png`, `353532.png`).

| Diyagram | Tespit Edilen Hatalar, Kardinalite/Akış Sorunları ve Eksik Senaryolar |
| :--- | :--- |
| **ERD v1** (`SDLC.docx` `image7.png`) | • 16 tablo içerir; SQL'deki `Favoriler` ve `StokBildirimleri` tabloları **eksiktir**.<br>• `KULLANICILAR` tablosunda `Yetki`, `SifreSifirlamaKodu`, `SifreSifirlamaSuresi` sütunları eksiktir.<br>• `KUPONLAR` tablosu tamamen kopuk (isolated) bir adadır; `SIPARISLER` ile bağı yoktur.<br>• `TEDARIKCILER -> TEDARIK_ISLEMLERI` ve `AMBALAJ_STOK` alt grafiği `PARFUMLER` ve `SIPARISLER`'den tamamen kopuktur.<br>• `SIPARISLER -> KARGO` ve `SIPARISLER -> ODEME_DETAY` çizimde `1 : 0..N` (crow's foot) gösterilmişken SDLC metni (Bölüm 4.3.5) bunların `1:1` olduğunu iddia eder. |
| **ERD v2** (Kök dizin `14141.png`) | • **ERD Anti-Pattern:** `vw_KritikStok` ve `vw_SiparisOzetleri` SQL View'ları gerçek fiziksel tablo gibi entity olarak çizilip FK oklarıyla bağlanmıştır.<br>• **SQL'de Olmayan Hayali İlişkiler:** `PERSONELLER -> TEDARIK_ISLEMLERI`, `TEDARIK_ISLEMLERI -> PARFUMLER`, `AMBALAJ_STOK -> SIPARISLER` ve `KUPONLAR -> SIPARISLER ("uygulanır (KuponEkle SP)")` ilişkilerinin hiçbiri SQL şemasında yoktur.<br>• SQL'de mevcut olan `TEDARIKCILER -> AMBALAJ_STOK` ilişkisi çizilmemiştir. `Favoriler` ve `StokBildirimleri` yine yoktur; öznitelikler (columns) tamamen eksiktir. |
| **Use Case v1** (`SDLC.docx` `image27.png`) | • **Aktör–Use Case Karmaşası:** Altta üst üste binen `Ziyaretçi Müşteri` ve `Yönetici Admin` okları birbirine karışmıştır; görselde `Net Kar Analizi`, `Kargo Takip SMS Gönder` ve `Stok Yönetimi` çizgileri `Ziyaretçi Müşteri` kutusundan geçerek ciddi okuma hatası üretir.<br>• **UML Kural Hatası:** `<<extend>>` oku `Siparişi Tamamla`dan `Ödeme Hatası Yönetimi`ne çizilmiştir (UML'de extend oku uzatan/istisna senaryodan ana use case'e doğru olmalıdır).<br>• **Eksik Ana Use Case'ler:** Kayıt Ol / Giriş Yap, E-posta OTP Doğrulama, Şifre Sıfırlama, **QR Orijinallik Doğrulama**, Yorum/Puan Ekleme, Favoriler, İmza Koku Quiz, Adres Yönetimi tamamen eksiktir. `Dijital İş Emri` doğrudan `SMS Servisi`'ne bağlanmıştır. |
| **Use Case v2** (`141414.png`) | • Standart UML Use Case diyagramı değil, aktör-modül akış şemasıdır. `*Kullanicilar*` gibi ham Markdown yıldızları metin olarak basılmış; sistemde hiç çağrılmayan `KuponEkle SP`, `fn_NetKarHesapla`, `vw_KritikStok` nesnelerine bağlanmıştır. |
| **Sequence v1** (`SDLC.docx` `image9.png`) | • Görece en temiz diyagramdır (`loop` stok kontrolü, `alt` stok yetersiz/yeterli, `alt` ödeme başarılı/başarısız ve transaction onayı var).<br>• **Eksikler:** PayTR gerçek akışındaki asenkron **Webhook/Callback + Hash doğrulama** adımı yok; ödeme ile stok düşümü arasındaki sürede stok tükenmesi (stok rezervasyonu / ödeme iadesi rollback) senaryosu yok; kupon doğrulama/hata senaryosu, Xprinter/QR basımı ve e-fatura akışı eksik. |
| **Sequence v2** (`1131.png`) | • **Kritik Mantık Hatası:** Adım 2'de müşteri kupon girdiğinde `EXEC KuponEkle` prosedürü çağrılıyor! `KuponEkle` yeni kupon ekleyen admin SP'sidir, kupon sorgulama/kullanma değildir.<br>• Adım 5 `UPDATE Parfumler, Ambalaj_Stok` derken kodda `Ambalaj_Stok` hiç güncellenmez.<br>• Adım 9 `SELECT dbo.fn_NetKarHesapla()` zorunlu `@SiparisID` parametresi olmadan çağrılmıştır.<br>• PayTR ödeme adımı ve hiçbir hata/alternatif (`alt`) akışı yoktur. |
| **Activity v1** (`SDLC.docx` `image6.png`) | • Son kutunun metni kırpıktır: `_Düsüldü_ve_Kupon_Güncellendi`.<br>• Stok kontrolünden sonra kullanıcı ödeme yaparken stoğun başka kullanıcı tarafından tüketilmesi, geçersiz kupon veya kargo/QR üretim adımları yoktur. |
| **Activity v2** (`353532.png`) | • `OdemeEkrani` içinde yine yanlışlıkla `KuponEkle (SP)` çağrılmaktadır.<br>• `SistemKontrolu` içinde `(Tedarikciler)` `/` `(Tedarik_Islemleri)` şeklinde bozuk Mermaid renderı (3 kopuk kutu) vardır. Hata yolları (ödeme hatası, geçersiz kupon) eksiktir. |
| **Workflow** (`SDLC.docx` `image26.png`) | • Var olmayan **`Urunler` tablosundan** stok düşüldüğünü yazar (gerçek tablo: `Parfumler`).<br>• "Başarılı sipariş ekranı" kargo takip numarası girilip paketleme bittikten sonra gösteriliyor gibi sıralanmıştır (sıra hatası: ekran ödeme anında, kargo bildirimi saatler/günler sonra olur).<br>• "Misafir devam" seçeneği çizilmiştir ancak gerçek kodda misafir alışveriş (`checkout.js:4`) engellenmektedir. |
| **State Machine v1 & v2** (`image11.png` vs `2131.png`) | • İki diyagramın durum isimleri ve geçişleri birbiriyle çelişir:<br>  - `image11.png`: `Yeni -> Hazirlaniyor -> Kargoya_Verildi -> Teslim_Edildi` (+ `Yeni/Hazirlaniyor -> Iptal`).<br>  - `2131.png`: `YeniSiparis -> Hazırlanıyor -> Kargolandı -> Dağıtımda -> TeslimEdildi -> KarHesabiYapildi -> YorumBekleniyor` (+ `IadeEdildi`, `IptalEdildi`).<br>• `2131.png`'de `Hazırlanıyor` durumundan iptal geçişi yoktur; `IadeEdildi` durumu ise sitenin "dekant parfümlerde iade/cayma hakkı yok" politikasıyla çelişir ve stok/ücret iade geçişini tanımlamaz. |
| **Genel Eksik Diyagramlar** | • **Class Diagram** (Sınıf Diyagramı) ve **QR Orijinallik Doğrulama Akış/Sequence Diyagramı** (geçersiz QR, tekrarlı tarama/sahtecilik uyarısı, batch sorgusu) projede hiç yoktur. |

---

### 2.3. Excel Finansal Modeli (`Maliyet_Hesabı_Karekoku 1-5.xlsx`)

11 sayfalık çalışma kitabındaki tüm formüller ve değerler incelendiğinde **ciddi matematiksel, vergisel ve tutarlılık hataları** tespit edilmiştir:

1. **Tax-Free İade Hesaplama Hatası (`PARFÜM MALİYET-GELİR` F3:F11 & F31:F60):**
   - Niş parfümlerde `=E3/1.25`, Designer parfümlerde `=E31-(E31*0.2)` formülü kullanılmıştır. Her iki formül de matematiksel olarak brüt fiyattan **%20 direkt indirim** (`0,80 × E`) yapar. Oysa Avrupa %20 KDV dahil fiyattan KDV arındırılırken `E / 1.20` (Almanya %19 için `E / 1.19`) bölünmelidir; `%20` çarpmak %25 KDV varsaymakla eşdeğerdir. Bu hata CIF matrahını ve gümrük/ÖTV/KDV tabanını ~%4 düşük göstermektedir.
   - Ayrıca MyGermany aracı komisyonu/kargo ücreti (`J7 = 310*53 = 16.430 TL`) CIF gümrük matrahına dâhil edilmemiştir (Türk gümrük mevzuatında CIF = Mal Bedeli + Navlun + Sigorta üzerinden vergilendirilir).

2. **Kırık/Hatalı Formüller ve Sabit Gömülü (Hardcoded) Değerler:**
   - **`PARFÜM MALİYET-GELİR!D11`:** `=SUM(D3:D9)` = `10` şişe; **`D10` (Louis Vuitton Imagination) toplam dışında bırakılmıştır** (doğrusu 11 şişe).
   - **`PARFÜM MALİYET-GELİR!I18` (Tom Ford Oud Wood):** `C4 = 300 ml` olmasına rağmen gelir `=PRODUCT(B18, 250)` ile 250 ml üzerinden hesaplanmıştır (**50 ml = 10.928,42 TL gelir kaybı**).
   - **`PARFÜM MALİYET-GELİR!B17:B24`:** Gerçek ml başı gümrük masrafı `J11 = 63,38 TL/ml` iken tüm formüllerde eski **`66.03`** sabiti gömülüdür (`=(F3*53/C3+66.03)*1.5`). Ayrıca Euro kuru (`53`) parametre hücresi yerine her formüle elle yazılmıştır.
   - **`PARFÜM MALİYET-GELİR!J39`:** Designer toplam hacmi `C61 = 5035 ml` iken formül `=J38/4935` sabitini kullanmaktadır.
   - **`PARFÜM MALİYET-GELİR!E50` (Givenchy L'Interdit):** `D50 = 2` adet (`C50 = 300 ml`) olmasına rağmen `E50 = 113` olarak 1 şişe bedeli girilmiştir (satır 51 ve 60'ta `×2` yapılmışken burada unutulmuş; maliyet 113 € eksik).
   - **`PARFÜM MALİYET-GELİR!I32` vs `J32`:** `I32` hücresi `"AB Gümrük Muafiyeti"` yazmasına rağmen `J32 = J31*0.2` ile %20 Gümrük Vergisi (`29.451,63 TL`) hesaplamaya devam etmektedir.
   - **`PARFÜM MALİYET-GELİR!B16` & `B66`:** Başlıklar `"1 ml Maliyeti"` yazmaktadır ancak değerler kâr eklenmiş **1 ml satış fiyatlarıdır**; Designer tarafındaki `B67:B96` değerlerinin tamamı formülsüz elle girilmiştir.
   - **`Parfüm Satış Kar!I45`:** `=PRODUCT(B45,'PARFÜM MALİYET-GELİR'!I97)` formülü boş `B45` nedeniyle `468.250` döndürür; oysa bu sayfadaki `SUM(I15:I44)` gerçek toplamı farklıdır. `P15` hücresi boş `'PARFÜM MALİYET-GELİR'!M101`'e referans verir (`0`).
   - **`Şişe ve Kutu Maliyetleri!D8:D9`:** `=QUOTIENT(4187, 250)` tamsayı bölme kullanarak `16,75 TL`'yi `16 TL`'ye kesmektedir; `E8` ve `E9` formülsüz sabit `1600` girilmiştir.

3. **Çift Sayım (Double Counting), Eksik Gider ve Yanlış KDV / Kurumlar Vergisi Hesapları:**
   - **Ambalaj/Şişe Maliyetinde Çift Sayım ve Çifte KDV (`GENEL GİDER TABLOSU` Satır 4–5 vs `Şişe ve Kutu Maliyetleri`):**
     - `Şişe ve Kutu Maliyetleri!E2:E7` cam şişe toplamı zaten **KDV DAHİL `22.033 TL`**dir; `E12` (`26.017 TL`) ise hem cam şişeleri hem kutu/pelur/naylonu birlikte içerir.
     - Buna rağmen `GENEL GİDER TABLOSU` Satır 4'te `C4 = 22.033` (KDV hariç sanılıp tekrar +%20 KDV ile `26.439,60 TL`), Satır 5'te ise `C5 = 21.681` (`26.017 / 1.2`, yani **tüm şişe+kutu toplamı**) girilip tekrar +%20 KDV eklenmiştir (`26.017,20 TL`). Sonuç: **22.033 TL'lik şişe maliyeti hem 2 kez sayılmış hem de 2 kez KDV'lendirilmiştir (~26.440 TL şişirme)**.
   - **KDV Oranı 0 Olan Satıra %20 KDV Hesaplanması (`GENEL GİDER TABLOSU!D22:E22`):** Limited Şirket Kuruluş Masrafları için `D22 = 0` yazılmış ama `E22` paylaşılan `=C22*0.2` formülüyle **2.000 TL hayali KDV** üretmiştir (tüm `E` sütunu `=C*D` yerine `=C*0.2` ile sabitlenmiştir).
   - **İthalat KDV'sinde Fazla Mahsup (`GENEL GİDER TABLOSU!E2:E3`):** MyGermany yurtdışı aracılık faturası (`16.430 TL`) Türk KDV'sine tabi olmadığı hâlde `C2 = 284.352,40 / 1.2` yapılarak hem Niş hem Designer tarafında indirilecek KDV `~5.476 TL` fazla hesaplanmıştır.
   - **Mali Müşavir Tutarsızlığı (`GENEL GİDER TABLOSU` Satır 24):** Açıklama `I24 = "Aylık 3.000 TL"` (yıllık 36.000 TL) derken `C24 = 72.000 TL` (KDV dahil `86.400 TL` — tam 2 katı).
   - **1. Parti Maliyetinde SGK Eksik (`GENEL GİDER TABLOSU!B35`):** `=SUM(F2:F26) = 921.716,58 TL` formülü **`F27` (SGK Prim Ödemeleri: 233.832 TL)** satırını dışarıda bırakmıştır! Bu yüzden `F28 = 1.155.548,58 TL` iken `B35 = 921.716,58 TL` görünmekte ve tüm ROI/BEP/Net Kâr hesapları (`ROİ BEP NPV!B4:D4`) 233.832 TL'lik SGK giderini hiç düşmemektedir! Ayrıca `D32` hücresinde `"capex opex nasıl yaoacağız"` çalışma notu unutulmuştur.
   - **Vergiler Sayfası Hataları (`Vergiler`):**
     - `C5 = 875.548,68` elle girilmiş kopuk bir sayıdır (`GENEL GİDER TABLOSU!F28` ile uyuşmaz).
     - `C11` tüm `C28` toplamını (demirbaş CAPEX'in tamamı dâhil) tek yılda gider yazmakta, amortisman ayrımını uygulamamaktadır.
     - `C13 = C12 * 0.25 = -66.584,03 TL` zarar durumunda **negatif kurumlar vergisi** çıkarmaktadır (`=MAX(0, C12*0.25)` olmalıdır).

4. **Birim Fiyatlandırmada Eksik Değişken Maliyetler:**
   - Birim satış fiyatları tüm hacimlerde saf doğrusal çarpımdır (`2ml = 2 × B`, `25ml = 25 × B`).
   - **2ml şişe (11 TL) + kutu (16 TL) + etiket (2,50 TL) + kargo poşeti (3,50 TL) + dolum firesi + %2 PayTR komisyonu + KDV + kargo (55 TL)** birim maliyete hacim bazında yansıtılmamıştır. Örneğin 2ml Designer satışında (120–160 TL) ambalaj + kargo + POS kesintisi toplam fiyata oranla çok yüksek kalmakta, küçük hacimlerde birim kârlılık erimektedir.

5. **Sayfalar Arası Senaryo Çelişkileri (`ABC SENARYOLAR` vs `ROİ BEP NPV`):**
   - `ABC SENARYOLAR` günlük satış hedefini `118 / 39 / 20 ml/gün` hesaplarken (`H6:J8` ve `C14` hücreleri tamamen **boş**), `ROİ BEP NPV` sayfası elle `151 / 75 / 37 ml/gün` yazmıştır (`151 × 60 = 9.060 ml ≠ 7.075 ml`).
   - `ROİ BEP NPV!D6` negatif kârdan **`-465,72 ay`** BEP üretmektedir.
   - `ROİ BEP NPV` üst tablo (`B4:D4`) ile alt tablo (`B12:C16`) birbiriyle çelişen iki farklı kârlılık modelidir (ör. 1. parti net kârı üstte `-29.771 TL`, altta `+91.438,79 TL`).

---

### 2.4. SDLC & Analiz Dokümanları (`KareKoku SDLC.docx` ve `Poster.jpeg`)

1. **Ölçülebilirlik ve Test Edilebilirlik Eksikleri (NFR):**
   - `NFR-01`: "KVKK'ya tam uyumlu" ifadesi somut teknik kontrollere (açık rıza kaydı, veri saklama/imha süresi, silme/anonimleştirme akışı, erişim logları, veri işleme envanteri) bölünmemiştir.
   - `NFR-02`: "Ortalama sayfa yükleme < 2 sn" için ölçüm koşulu (p95/TTFB/LCP, eşzamanlı kullanıcı sayısı, ağ hızı) belirtilmemiştir.
   - `NFR-04` (%99,9 uptime) ve `NFR-05` (Black Friday ölçeklenebilirlik): Tek 1 Core / 2GB RAM bulut sunucu + tek MSSQL örneği ile %99,9 SLA ve ani trafik ölçeklenebilirliği (auto-scaling, load balancer, Redis cache, CDN olmadan) mimari olarak tutarsızdır.
   - `NFR-06` (Her gece 03:00 otomatik yedekleme): Yedekleme saklama süresi (retention), RPO/RTO hedefleri, geri yükleme (restore) testi ve yedek şifreleme planı yoktur.

2. **Eksik İş Kuralları ve Plan Boşlukları:**
   - **Eksik İş Kuralları:** İptal/iade durumunda stok geri alımı, kısmi teslimat, kupon alt limit/kullanım çakışması, stok rezervasyon süresi (sepet/ödeme anı), QR doğrulama sahtecilik eşiği (ör. aynı QR 5+ farklı IP'den taranırsa uyarı) tanımlanmamıştır.
   - **Güvenlik, Test ve Deployment Planı Yüzeysel:** Bölüm 5.2'de yalnızca 2 kısa paragraf (Unit + Stress test) vardır; entegrasyon testi, güvenlik/penetrasyon testi (OWASP Top 10), UAT, CI/CD, staging ortamı, rollback stratejisi ve izleme/alarm (monitoring/logging) planı yoktur.
   - **İç Çelişkiler (Dokümanın Kendi İçinde):**
     - Bölüm 2.4 `DoD`: "veritabanında en az 50-60 adet gerçekçi parfüm" şartı koyar; mevcut veritabanında 40 parfüm vardır.
     - Bölüm 3.3 Tablosu: 12 Ay Senaryosu (1 Parti/Yıl) sütununda hem `"1. Parti Sonu Net Kâr: 91.438,79 TL"` hem `"Yıl Sonu Toplam Kümülatif Net Kâr: -29.771,36 TL"` yazmakta ve Excel'deki `-465,72 ay` BEP değeri eksi işareti silinerek **`465,72 Ay`** gibi pozitif gösterilmektedir.
     - Bölüm 5.1 "Tailwind" kullandığını yazar (`Vanilla Javascript/Tailwind`), Bölüm 6.1 ve gerçek kodda Tailwind yoktur (saf CSS3).
     - Bölüm 6.6 ve Tablo: `PTT Kargo API`, `Kargonomi`, `Ecosio.com Fatura doğrulama servisi`, `Logo Muhasebe API` ve `Xprinter` entegrasyonları "bağlanmıştır / eşleştirilmiştir" şeklinde geçmiş zamanla sunulmuştur; oysa kodda bunların **hiçbiri yoktur**.
     - `Poster.jpeg`: Başlıkta **`K A R E K K O K U`** yazım hatası vardır, `1ml - 25ml` aralığı yazılmıştır (sistemde 1ml yok) ve `PCI-DSS` uyumu iddia edilirken uygulama ham kart numarası ve CVV toplamaktadır.

---

### 2.5. Uygulama Kodu (Frontend & Backend) ve Non-Fonksiyonel Kalite

#### A. Kritik Güvenlik Açıkları
1. **SQL Injection (`backend/routes/apiRoutes.js:276-284`):**
   ```js
   let parfumIds = sepet.map(u => u.id).join(',');
   ... WHERE p.ParfumID IN (${parfumIds})
   ```
   `req.body.sepet` dizisindeki `u.id` alanları tamsayıya zorlanmadan veya parametrelendirilmeden doğrudan SQL sorgusuna gömülmektedir. Herhangi bir saldırgan (üstelik `/api/siparis` auth bile gerektirmediği için anonim olarak!) `id: "1); DROP TABLE Kullanicilar; --"` benzeri payload ile tam veritabanı ele geçirme/SQL Injection gerçekleştirebilir.
2. **İstemci Tarafı Fiyat Manipülasyonu (Price Tampering) & Kimliksiz Sipariş (`apiRoutes.js:226-374`):**
   - `POST /api/siparis` rotasında **`verifyToken` middleware'i yoktur**. Herhangi biri başkasının `kullaniciID`'si adına sipariş oluşturabilir.
   - Sunucu `toplamTutar` ve her ürünün `urun.fiyat` değerini doğrudan istemciden (`req.body`) kabul eder; kupon geçerliliğini ve indirim tutarını sunucuda doğrulamaz! Saldırgan `toplamTutar: 0.01`, `fiyat: 0.01` göndererek sınırsız ürün siparişi geçebilir; üstelik sistemde olmayan bir hacim (ör. `ml: 99`) göndererek `Parfum_Fiyatlari` tablosuna kendi fiyatını `INSERT` ettirebilir (satır 308–315)!
3. **Kimlik Doğrulamasız (Broken Access Control / IDOR) Kritik Uçlar (`apiRoutes.js`):**
   - `POST /api/sifre-degistir` (satır 529): `verifyToken` yok, `kullaniciID` body'den alınıyor.
   - `POST /api/yorum-ekle` (satır 678): `verifyToken` yok; herhangi biri herhangi bir `kullaniciID` adına sahte yorum atabilir ve arayüz bunu otomatik **"Doğrulanmış Alıcı"** diye gösterir (`pdp.js:200`).
   - `GET /api/favoriler/:id` (satır 779) ve `POST /api/favoriler` (satır 792): `verifyToken` ve sahiplik kontrolü yok (IDOR).
   - `POST /api/verify-register-otp` (satır 108) ve `POST /api/resend-register-otp` (satır 134): `server.js`'teki `authLimiter` listesinde **yok**! 6 haneli OTP brute-force ve e-posta spam saldırısına açıktır; ayrıca OTP kodlarının geçerlilik süresi (`TTL`) ve deneme limiti yoktur.
4. **Açıkta Sırlar & Git Geçmişinde Sızmış Kimlik Bilgileri (`.env`, `git`, `authMiddleware.js`):**
   - `.env` dosyasında gerçek Gmail App Password (`EMAIL_PASS`) ve zayıf `JWT_SECRET=super_gizli_anahtar_12345_kare_koku` bulunmaktadır.
   - Git geçmişinde (`commit bf4eb71`) **`.env` dosyası commit edilmiştir** (`ed1ecc0` ile silinse de git tarihçesinde hâlâ okunabilir durumdadır; acilen şifre rotasyonu ve git geçmişi temizliği gerekir).
   - `backend/middlewares/authMiddleware.js:6` zayıf varsayılan fallback secret (`'kare_koku_cok_gizli_anahtar'`) barındırır.
5. **Stored & Reflected XSS (`xss` Paketi Kurulu Ama Hiç Kullanılmıyor):**
   - `package.json`'da `"xss": "^1.0.15"` yüklüdür ancak çalışan kodda hiçbir yerde çağrılmamaktadır (`scratch_xss.js` kalıcı uygulanmamıştır).
   - `pdp.js:200,205` (`y.AdSoyad`, `y.YorumMetni`), `checkout.js:430,432` (adres alanları), `admin.js:79,82,129` (`s.AdSoyad`, `s.Marka`, `s.Ad`), `init.js:18`, `auth.js:61` ve `apiRoutes.js:49,161,473` (e-posta HTML'leri) kullanıcı girdilerini doğrudan `innerHTML` / HTML içine basmaktadır.
6. **Güvensiz Oturum / Çerez / CORS Yapılandırması:**
   - `server.js:22`: `origin.includes('ngrok')` kontrolü `https://evil-ngrok.attacker.com` gibi saldırgan alan adlarını `credentials: true` ile kabul eder.
   - `apiRoutes.js:91`: Cookie `secure: false` ve `sameSite` tanımlı değil (CSRF riski); aynı JWT hem `HttpOnly` cookie hem de JSON body ile `localStorage`'a (XSS'e açık) yazılmaktadır.
   - `init.js:131-139`: `cikisYap()` backend'de `/api/logout` çağırıp `HttpOnly` `kareToken` çerezini silmez ve `sessionStorage.kareRol` değerini temizlemez; çıkış yapılsa bile çerez geçerli kalır!
   - `apiRoutes.js:456, 28`: `Math.random()` kriptografik olarak güvenli değildir (`crypto.randomInt` kullanılmalıdır); `sifre-sifirla` ve `sifre-yeni-belirle` (satır 482, 500) farklı hata mesajlarıyla e-posta keşfine (user enumeration) izin verir.

#### B. Kritik İş Mantığı ve Entegrasyon Eksikleri / Runtime Hataları
1. **PayTR Entegrasyonu Tamamen Sahte (Mock) & PCI-DSS İhlali:**
   - `index.html:439-447` ham kredi kartı numarası, SKT ve CVV toplar (PCI-DSS ihlali); `checkout.js:179-285` bu bilgileri hiçbir ödeme geçidine göndermeden tarayıcıda rastgele `KARE-xxxxxx` üretip `/api/siparis`'e atar.
   - PayTR token alma, iFrame, HMAC-SHA256 hash doğrulama, `/api/paytr/callback` webhook ve idempotency (`PayTR_IslemNo` tekilliği) **hiç yoktur**.
   - `checkout.js:281-284`: `finally` bloğu 2500 ms'lik `setTimeout` bitmeden `odemeOnayBtn`'yi tekrar aktif eder; kullanıcı çift tıklayarak mükerrer sipariş gönderebilir.
2. **QR Orijinallik Doğrulama, Kargonomi/PTT ve Xprinter Entegrasyonu Yok:**
   - `public/admin.html:121-203` yalnızca tarayıcıda çalışan genel bir `qrcodejs` metin->QR üreticisidir; veritabanına kayıt, kriptografik/tahmin edilemez doğrulama token'ı, `/verify/:token` doğrulama sayfası, batch/fatura eşleştirmesi ve tekrarlı tarama sahtecilik kontrolü **yoktur**.
   - Kargonomi / PTT API ve Xprinter termal yazıcı entegrasyonu **yoktur**.
3. **Admin Paneli Sahte Stok Gösterimi ve Hataları (`public/admin.js`, `public/admin.html`, `apiRoutes.js`):**
   - `apiRoutes.js:752` yalnızca `SELECT ParfumID, Marka, Ad FROM Parfumler` döner (`Kalan_Stok_ml` ve `KategoriID` seçilmez!).
   - `public/admin.js:120` bu yüzden her sayfa yenilemesinde **rastgele sahte stok sayısı üretir**: `let kalan = s.StokMiktari || Math.floor(Math.random() * 500) + 50;`.
   - `admin.js:122` "Sipariş Ver" butonu sadece `alert('Tedarikçiye mail gönderiliyor...')` gösterir.
   - `apiRoutes.js:738` `KritikStok: 3` sabitini döner; `apiRoutes.js:732` `WHERE SiparisDurumu != 'İptal'` yazdığı için `'İptal Edildi'` siparişleri toplam gelire ekler.
   - `admin.html:96` tablo başlığı 5 sütun iken `admin.js:96` içine 6 sütun (`Tarih` dâhil) basarak sütunları kaydırır. `admin.html:76` `"Mert (Kurucu)"` sabit yazılıdır.
4. **Çalışmayan / 404 Dönen Frontend Özellikleri ve JS Hataları:**
   - `pdp.js:288` (`DELETE /api/hesap-sil/:id`), `auth.js:271` (`POST /api/verify-email`) ve `auth.js:291` (`POST /api/resend-code`) backend'de **tanımlı değildir (404)**.
   - `checkout.js:343` (Favoriler sekmesi hacim seçici): `formatTL(${p.v}[this.value])` ifadesi `[object Object]` stringi üretip `SyntaxError` verir; satır 346'daki `sepeteEkle` de yanlış select ID'sine (`vol-` yerine `vol-acc-`) bakar.
   - `cart.js:83-89`: Sepet içindeki `+` butonu (`sepetMiktarDegistir`) stok limiti kontrolü yapmaz; kullanıcı 2ml stoku olan ürünü sepette 50 adede çıkarabilir.
   - `apiRoutes.js:92` login yanıtında `email` ve `mailOnayliMi` alanlarını dönmez; `auth.js:42-47` `sessionStorage`'a `"undefined"` yazar ve stok bildiriminde (`pdp.js:312`) giriş yapmış kullanıcıdan tekrar e-posta istenir.
   - `checkout.js:65`: Toast mesajında `"KareState.sepet tutarınız..."` değişken adı kullanıcıya sızar.
   - `checkout.js:586 vs 593`: Kayıtlı kart mükerrer kontrolü ham 16 haneli numarayı maskeli `**** **** **** 1234` ile kıyasladığı için hiç çalışmaz (ayrıca kartlar kullanıcıya özel değil ortak `localStorage`'da tutulur).
   - `index.html:678-679`: `js/state.js` hem klasik `<script>` hem `main.js` modülü üzerinden **iki kez** yüklenir.
   - `backend/controllers/apiController.js`: Hiçbir yerden import edilmeyen **ölü kod**dur; içinde tanımsız `sifreSifirlamaKodlari` değişkeni referansı bulunur.
   - **Linux Büyük/Küçük Harf Kırılması (`shop.js:18-57` vs `public/parfüm RESİM/`):** 6 ürün görseli (`Xerjoff Naxos.PNG`, `Frederic Malle Portrait of a Lady.PNG`, `Givenchy L'Interdit.PNG`, `Burberry Her.PNG`, `Narciso Rodriguez For Her.PNG`, `Dior J'adore.PNG`) kodda `.PNG`, diskte `.png` uzantılıdır; SDLC'de hedeflenen AlmaLinux sunucuda **6 görsel 404 hatası** verecektir. Ayrıca `Lorenzo Pazzaglia Artik Sea.png` `katalog`'da tanımlı değildir.
   - **Kök Dizin Dağınıklığı:** 24 adet tek kullanımlık `scratch*.js`, `refactor*.js`, `clean_db*.js` dosyası proje kökünde durmaktadır (`.gitignore`'a eklenseler de çalışma dizinini kirletmekte ve yanlışlıkla çalıştırılma riski taşımaktadır).

#### C. UI/UX, Mobil Uyumluluk ve Marka Algısı
- **Lüks Niş Parfüm Algısı:** Siyah-altın palet doğru seçilmiş olsa da tüm metinlerde aşırı emoji kullanımı (`🚨`, `🎉`, `👤`, `🛍️`, `💎`, `🔒`, `🚚`, `❤️`, `🤍`) ve `alert()`/`confirm()`/`prompt()` tarayıcı diyalogları (özellikle `admin.js` ve `pdp.js:314`) lüks marka hissini zedelemektedir.
- **Mobil & Erişilebilirlik:** `style.css:1686` altında `.header-nav` 900px altında `display: none !important` ile gizlenmekte ancak yerine mobil hamburger menü konulmamıştır (mobilde üst kategori navigasyonu tamamen kaybolur). `header-nav span`, `authBtn`, `fav-icon` gibi etkileşimli öğeler `<button>`/`<a>` yerine `<span>`/`<div>` olduğundan klavye navigasyonu (`Tab`/`Enter`) ve ekran okuyucu desteği eksiktir. `style.css:1166-1405` arasında `.shop-layout`, `.shop-sidebar`, `.hero-slim` kuralları birebir tekrar edilmiştir ve satır 1487'de karakter kodlama bozulması (`LKS ARAMA UBU U`) vardır.

---

## 3. Çapraz Tutarlılık Analizi (En Kritik Bölüm)

### 3.1. ERD / Diyagramlar ↔ SQL Kodları

| Konu | Diyagramlar (`SDLC.docx` v1 & Kök v2) | SQL (`KareKokuTümKodlar (1).sql`) | Uyuşmazlık / Etki |
| :--- | :--- | :--- | :--- |
| **Tablo Sayısı** | SDLC metni & `image7.png`: **16 tablo**; `14141.png`: 16 tablo + 2 View | **18 tablo** (+ 2 View, 2 Function, 1 SP) | `Favoriler` ve `StokBildirimleri` hiçbir ERD'de yok. |
| **Kullanicilar Sütunları** | `image7.png`: `Yetki`, `SifreSifirlamaKodu`, `SifreSifirlamaSuresi` yok | `Yetki` var; `SifreSifirlamaKodu` ve `SifreSifirlamaSuresi` **yok** | `apiRoutes.js:464-465` SQL'de olmayan 2 sütuna `UPDATE` atıyor (bu SQL ile sıfırdan kurulumda şifre sıfırlama çöker!). |
| **Kardinalite (Kargo / Ödeme)** | SDLC metni `1:1`; `image7.png` `1:0..N` | `SiparisID` FK var ama `UNIQUE` yok (`1:N`) | Aynı siparişe birden fazla ödeme/kargo kaydı engellenmiyor. |
| **Siparis_Detay İlişkisi** | SDLC metni (4.3.5): `ParfumID` ile bağlanır | `SatisID -> Parfum_Fiyatlari(SatisID)` ile bağlanır | Doküman açıklaması gerçek şema ve ERD ile çelişiyor. |
| **Tedarik / Ambalaj / Kupon Bağları** | `14141.png`: `Personel->Tedarik`, `Tedarik->Parfumler`, `Ambalaj->Siparis`, `Kupon->Siparis` | Bu 4 ilişkinin **hiçbiri** SQL'de FK olarak yok | `14141.png` ERD gerçek veritabanını yansıtmıyor; `Kuponlar` ve `Tedarik` sistemden kopuk. |
| **Tablo Adı (Workflow)** | `image26.png`: `Urunler` tablosu | `Parfumler` tablosu | Diyagramda yanlış tablo adı kullanılmış. |
| **Sipariş Durumları** | `image11.png`: `Kargoya_Verildi`, `Iptal`; `2131.png`: `YeniSiparis`, `Dağıtımda`, `IadeEdildi` | Veride 7 farklı değer: `Yeni`, `Onaylandı`, `Hazırlanıyor`, `Kargoda`, `Kargolandı`, `Teslim Edildi`, `İptal Edildi` | Durum makinesi standardı yok; raporlama sorguları (`!= 'İptal'`) yanlış toplam üretiyor. |

### 3.2. SQL Şeması ↔ Backend / Frontend Kodu

| Nesne / Alan | SQL Durumu | Uygulama Kodu (`apiRoutes.js` / `public/`) | Uyuşmazlık / Etki |
| :--- | :--- | :--- | :--- |
| **`Parfum_Fiyatlari` tablosu** | 269 satır (37 mükerrer, `ParfumID=8` eksik) | `shop.js:90` bu tabloyu **hiç okumaz**; `Bir_ml_Maliyeti * ml` kullanır | Örn. MFK BR540 2ml: `Parfum_Fiyatlari` = `693 TL`, vitrin = `322,12 TL` (%53 fiyat farkı!). |
| **7 Kullanılmayan Tablo** | `Ambalaj_Stok`, `Kargo`, `Kategoriler`, `Personeller`, `Sifre_Degisim_Log`, `Tedarik_Islemleri`, `Tedarikciler` | `apiRoutes.js` içinde **hiç sorgulanmaz** | Ambalaj stoğu düşmez, kargo kaydı oluşmaz, şifre değişikliği loglanmaz, personel sabit `2` atanır. |
| **5 Kullanılmayan SQL Programlama Nesnesi** | `vw_SiparisOzetleri`, `vw_KritikStok`, `fn_NetKarHesapla`, `fn_MusteriSiparisGecmisi`, `KuponEkle` | `apiRoutes.js` içinde **hiçbiri çağrılmaz** | Admin özeti `vw_KritikStok` yerine `KritikStok: 3` sabitini döner; `admin.js` stok için `Math.random()` üretir. |
| **`SifreSifirlamaKodu` / `SifreSifirlamaSuresi`** | `KareKokuTümKodlar (1).sql`'de **YOK** | `apiRoutes.js:464-465, 497, 517` bu sütunları kullanır | SQL dump'tan kurulan veritabanında şifre sıfırlama `Invalid column name` hatasıyla çöker. |
| **Eksik Backend Rotaları** | — | Frontend `/api/hesap-sil/:id`, `/api/verify-email`, `/api/resend-code` çağırır | Backend'de karşılığı yok -> 404 hatası. |
| **`Siparis_Detay.SatisAnlikMaliyet`** | `NOT NULL DECIMAL(10,2)` | `apiRoutes.js:325` her zaman `0` yazar | Kâr/maliyet geçmişi tamamen boştur. |

### 3.3. Excel Finansal / Fiyat Kuralları ↔ Kod / SQL Mantığı

| Kalem | Excel (`Maliyet_Hesabı_Karekoku 1-5.xlsx`) | SQL & Uygulama Kodu | Uyuşmazlık / Etki |
| :--- | :--- | :--- | :--- |
| **Niş Parfüm Kataloğu** | `PARFÜM MALİYET-GELİR`: **LV Imagination** var, Nishane Hacivat yok; `Parfüm Satış Kar`: **Nishane Hacivat** var, LV Imagination yok | SQL: **Nishane Hacivat** (`ID=6`) var, LV Imagination yok (+ eklenmiş `Artik Sea`, `Myrrh & Tonka`) | İki Excel sayfası ve SQL arasında ürün listesi uyuşmazlığı var. |
| **Birim Satış Fiyatı Kaynağı** | `PARFÜM MALİYET-GELİR` (Creed 1ml = `211,32 TL`, BR540 = `161,06 TL`) vs `Parfüm Satış Kar` (Creed = `189,12 TL`, BR540 = `346,50 TL`) | `Parfumler.Bir_ml_Maliyeti` 1. sayfayı (`211,32` / `161,06`), `Parfum_Fiyatlari` 2. sayfayı (`189,12` / `346,50`) taşır! | Veritabanında aynı parfüm için iki farklı Excel sayfasından kalma çelişkili fiyatlar vardır; vitrin 1. sayfayı, `Parfum_Fiyatlari` 2. sayfayı yansıtır. |
| **Kargo Ücreti & Eşiği** | `Yazıcı Maliyeti`: 55 TL + KDV; `GENEL GİDER`: 55 TL KDV dahil (`400 adet = 22.000 TL`) | `checkout.js:145`: `< 2000 TL` için **95 TL**, `>= 2000 TL` ücretsiz; `apiRoutes.js` kargo ücretini doğrulamaz | Müşteriden tahsil edilen 95 TL kargo geliri Excel gelir modelinde hiç yoktur. |
| **PayTR Komisyonu** | `GENEL GİDER!C19`: Gelirin `%2`'si (`17.838,90 TL`) | `apiRoutes.js:347`: `toplamTutar * 0.02` (`Odeme_Detay`) | Oran (`%2`) uyumlu; ancak gerçek PayTR oranları (kart/taksit/BSMV) sabit `%2` değildir ve kodda kargo dâhil tutardan kesilir. |
| **Net Kâr ve Vergi Hesabı** | `Vergiler` sayfası: %20 KDV mahsup + %25 Kurumlar Vergisi + tüm OPEX/COGS | SQL `fn_NetKarHesapla`: `(ToplamTutar / 1.20) - Komisyon` (COGS/ambalaj/kargo/KV yok) | SQL net kâr fonksiyonu gerçek mali modelle tamamen ilgisizdir. |
| **6 Ay Senaryosu Net Kâr & NPV** | `ROİ BEP NPV!C4 = 181.532,64 TL`, `C7 (NPV) = -339.860 TL` | `SDLC.docx` 3.3: Net Kâr **`283.655,69 TL`**, NPV **`+133.531,03 TL`** | Excel zarar/negatif NPV derken SDLC kâr/pozitif NPV raporlamaktadır! |

### 3.4. SDLC Dokümanı ↔ Mevcut Sistem (Gereksinim Gerçekleşme Matrisi)

| Gereksinim | SDLC Vaadi | Mevcut Sistemdeki Durum |
| :--- | :--- | :--- |
| **FR-01 (Kayıt/Giriş + SSO)** | E-posta/şifre + Google/Apple SSO | E-posta/şifre + OTP var; **Google/Apple SSO yok**; OTP brute-force korumasız. |
| **FR-02 (Gelişmiş Filtreleme)** | Marka, koku notası, cinsiyet filtresi | **Var** (ancak DB sütunu yerine frontend hardcode sözlük + metin eşleşmesiyle). |
| **FR-03 (Dinamik Hacim & Fiyat)** | 2/3/5/10/15/25 ml anlık fiyat güncelleme | **Var** (ancak `Parfum_Fiyatlari` yerine `Bir_ml_Maliyeti * ml` kullanıyor). |
| **FR-04 (Sepet & PayTR Sanal POS)** | Güvenli PayTR Sanal POS ödeme akışı | Sepet var; **PayTR entegrasyonu tamamen sahte/yok**. |
| **FR-05 (Milimetrik ml Stok Takibi)** | Ana şişeden ml düşümü | **Var** (`Parfumler.Kalan_Stok_ml` atomik düşüyor; ambalaj/fire düşmüyor). |
| **FR-06 (Xprinter Etiket & Barkod)** | Otomatik ürün etiketi ve kargo barkodu | **Yok** (0 satır kod). |
| **FR-07 (QR Orijinallik & E-Fatura & Batch)** | QR okutarak orijinallik belgesi, e-fatura, batch kodu | **Yok** (Admin'de yalnızca statik QR çizici var; doğrulama sayfası/DB yok). |
| **FR-08 (Yorum + Kalıcılık/Yayılım Puanı)** | Satın alanların yorumu + kalıcılık/yayılım 1–5 puan | Genel 1–5 puan ve yorum var; **satın alma doğrulaması, kalıcılık/yayılım alt puanları ve auth yok**. |
| **FR-09 (Admin Gerçek Zamanlı Kâr/Maliyet)** | ml maliyeti, günlük satış hacmi, net kâr marjı (%37) | **Yok/Hatalı** (sadece brüt gelir var; stok `Math.random()`, kritik stok sabit `3`). |
| **FR-10 (Favoriler / Wishlist)** | Profilden favori ekleme/görüntüleme | **Kısmen var** (IDOR açık; Hesabım favoriler hacim seçici JS hatası veriyor). |
| **FR-11 (Kritik Stok Otomatik E-posta/SMS)** | Yöneticiye otomatik stok yenileme bildirimi | **Yok** (yalnızca müşteri "Gelince Haber Ver" kaydı alınır, tetikleyen gönderim yok). |
| **NFR-01..07 (SSL, KVKK, Backup, SLA)** | TLS 1.3, KVKK, gece 03:00 yedek, %99,9 uptime | Localhost HTTP (`secure:false`); hesap silme 404; yedekleme/monitoring yok. |

---

## 4. Önceliklendirilmiş Eylem Listesi

### KRİTİK (Canlıya Çıkışı / Güvenliği Doğrudan Engelleyen)

1. **[KRİTİK | Güvenlik - Backend] SQL Injection Açığı**
   - **Sorun / Eksik:** `sepet.map(u => u.id).join(',')` doğrudan SQL `IN (...)` içine birleştiriliyor.
   - **İlgili Kaynak:** `backend/routes/apiRoutes.js:276-284`
   - **Önerilen Somut Çözüm:** Tüm `ParfumID` değerlerini `Number.isInteger` ile doğrulayıp MSSQL Table-Valued Parameter (TVP) veya parametreli `@id0, @id1...` sorgusuna geçir; boş/geçersiz sepeti en başta `400` ile reddet.

2. **[KRİTİK | Güvenlik & İş Mantığı - Backend] Kimliksiz Sipariş ve İstemci Fiyat Manipülasyonu (Price Tampering)**
   - **Sorun / Eksik:** `POST /api/siparis` `verifyToken` olmadan çalışıyor, `toplamTutar` ve `urun.fiyat` istemciden güvenilerek alınıyor ve `Parfum_Fiyatlari`'na istemci fiyatıyla kayıt atılıyor.
   - **İlgili Kaynak:** `backend/routes/apiRoutes.js:226-360`
   - **Önerilen Somut Çözüm:** `verifyToken` ekleyip `req.user.id` kullan; tüm birim fiyatları yalnızca `Parfum_Fiyatlari` tablosundan çek, kuponu ve 95 TL kargo kuralını sunucuda hesapla, kupon güncellemesine `AND KullanilanMiktar < KullanimSiniri AND Durum = 'Aktif'` atomik koşulunu ekle, `SatisAnlikMaliyet`'i gerçek ml+ambalaj maliyetinden hesaplayarak yaz.

3. **[KRİTİK | Güvenlik & Ödeme - Frontend/Backend] Sahte Ödeme Akışı ve PCI-DSS İhlali**
   - **Sorun / Eksik:** Uygulama ham kart numarası/CVV toplayıp hiçbir ödeme kuruluşuna bağlanmadan siparişi `'Başarılı'` kaydediyor.
   - **İlgili Kaynak:** `public/index.html:438-448`, `public/js/checkout.js:179-285`, `backend/routes/apiRoutes.js:343-350`
   - **Önerilen Somut Çözüm:** Ham kart formunu kaldır; PayTR iFrame API token üretimi (`POST /api/paytr/token`), HMAC-SHA256 imza doğrulamalı `POST /api/paytr/callback` webhook'u, `Odeme_Detay.PayTR_IslemNo` üzerinde `UNIQUE` kısıtıyla idempotency ve `Ödeme Bekliyor -> Onaylandı/İptal` akışını uygula.

4. **[KRİTİK | Güvenlik - Sırlar & Git] Açıkta E-Posta Şifresi, Zayıf JWT Secret ve Git Geçmişi Sızıntısı**
   - **Sorun / Eksik:** `.env` içindeki Gmail App Password git geçmişinde (`bf4eb71`) kayıtlı; `JWT_SECRET` tahmin edilebilir ve `authMiddleware.js:6` sabit fallback içeriyor.
   - **İlgili Kaynak:** `.env:1-4`, `backend/middlewares/authMiddleware.js:3-6`, Git commit `bf4eb71`
   - **Önerilen Somut Çözüm:** Gmail uygulama şifresini derhal iptal edip yenile, `git filter-repo` ile `.env`'yi geçmişten temizle, en az 256-bit kriptografik `JWT_SECRET` zorunlu kıl (yoksa sunucuyu başlatma).

5. **[KRİTİK | Şema Uyuşmazlığı - SQL/Backend] Şifre Sıfırlama Sütunları SQL Scriptinde Yok**
   - **Sorun / Eksik:** `apiRoutes.js` `Kullanicilar.SifreSifirlamaKodu` ve `SifreSifirlamaSuresi` sütunlarını sorguluyor ama `KareKokuTümKodlar (1).sql`'de bu sütunlar tanımlı değil.
   - **İlgili Kaynak:** `backend/routes/apiRoutes.js:464-465, 497, 517`, `KareKokuTümKodlar (1).sql:31-45`
   - **Önerilen Somut Çözüm:** Migration scripti ve ana SQL şemasına bu sütunları (tercihen ayrı `Dogrulama_Kodlari` tablosuyla TTL + deneme sayacı dâhil) ekle.

6. **[KRİTİK | Güvenlik - Backend/Frontend] Stored XSS ve Eksik Auth/IDOR/Rate-Limit Kontrolleri**
   - **Sorun / Eksik:** `xss` paketi kullanılmıyor; `/api/sifre-degistir`, `/api/yorum-ekle`, `/api/favoriler*` auth/sahiplik kontrolsüz; `/api/verify-register-otp` ve `/api/resend-register-otp` rate-limit dışı ve OTP'nin TTL/deneme sınırı yok.
   - **İlgili Kaynak:** `backend/routes/apiRoutes.js:108-172, 529, 678, 779-817`, `server.js:45-49`, `public/js/{pdp,checkout,init,auth}.js`, `public/admin.js`
   - **Önerilen Somut Çözüm:** Tüm korumalı uçlara `verifyToken` + `req.user.id` eşleştirmesi ekle; OTP uçlarını `authLimiter`'a bağla ve `crypto.randomInt` + 10 dk TTL + maks 5 deneme kuralı uygula; hem backend'de `xss()` hem frontend'de `textContent`/HTML escape kullan.

### YÜKSEK (İş Mantığını, Finansal Doğruluğu veya Ana Özellikleri Bozan)

7. **[YÜKSEK | Çekirdek Özellik - SQL/Backend/Frontend] QR Orijinallik Doğrulama Sisteminin Olmaması**
   - **Sorun / Eksik:** Markanın ana değer önerisi olan QR orijinallik belgesi, batch kodu, e-fatura bağlantısı ve tekrarlı tarama sahtecilik kontrolü hiç geliştirilmemiş.
   - **İlgili Kaynak:** `KareKoku SDLC.docx` FR-07, `public/admin.html:121-203`, `KareKokuTümKodlar (1).sql`
   - **Önerilen Somut Çözüm:** `Flakon_Batch` ve `QR_Orijinallik` (`Token` = 128-bit UUID/HMAC, `SiparisDetayID`, `BatchKodu`, `TaramaSayisi`, `IlkTaramaTarihi`, `SonTaramaIP`) tabloları + public `GET /api/qr/verify/:token` doğrulama sayfası ve anomali uyarısı ekle.

8. **[YÜKSEK | Veri & Fiyat Tutarlılığı - SQL/Frontend] Çift Fiyat Kaynağı ve 37 Mükerrer `Parfum_Fiyatlari` Satırı**
   - **Sorun / Eksik:** Vitrin `Parfum_Fiyatlari`'nı yok sayıp `Bir_ml_Maliyeti * ml` gösteriyor; iki tablo arasında %50+'ye varan fiyat farkları, 37 mükerrer satır ve `ParfumID=8` eksikliği var.
   - **İlgili Kaynak:** `public/js/shop.js:90`, `backend/routes/apiRoutes.js:177-186`, `KareKokuTümKodlar (1).sql:910-1450`
   - **Önerilen Somut Çözüm:** `Parfum_Fiyatlari`'ndaki mükerrerleri temizleyip `UNIQUE (ParfumID, Hacim_ml)` ekle, `ParfumID=8` fiyatlarını gir, `Bir_ml_Maliyeti`'ni gerçekten **maliyet** olarak koru ve `/api/parfumler` ucunun `Parfum_Fiyatlari` ile JOIN'li gerçek satış fiyatlarını dönmesini sağla.

9. **[YÜKSEK | Admin Paneli - Backend/Frontend] Sahte Rastgele Stok, Sabit Kritik Stok ve Yanlış Gelir Filtresi**
   - **Sorun / Eksik:** `/api/admin/stok` stok sütununu çekmiyor, `admin.js:120` `Math.random()` uyduruyor; `KritikStok: 3` sabit; `'İptal Edildi'` siparişler gelire ekleniyor; dashboard tablosunda 5 başlığa 6 sütun basılıyor.
   - **İlgili Kaynak:** `backend/routes/apiRoutes.js:729-757`, `public/admin.js:72-135`, `public/admin.html:96`
   - **Önerilen Somut Çözüm:** `/api/admin/stok` sorgusuna `Kalan_Stok_ml, KategoriID, Ana_Sise_Hacmi_ml` ekle, `admin.js`'teki `Math.random()`'u kaldır; `/api/admin/ozet` içinde `vw_KritikStok` sayısını ve `SiparisDurumu NOT IN ('İptal', 'İptal Edildi')` filtresini kullan; tablo başlıklarını eşitle.

10. **[YÜKSEK | Finansal Model - Excel & SDLC] Vergi, Çift Sayım, Eksik SGK ve Senaryo Çelişkileri**
    - **Sorun / Eksik:** Ambalaj/şişe maliyetinde ~26.440 TL çift sayım+KDV, `D22=0` satırında 2.000 TL hayali KDV, `B35`'te 233.832 TL SGK eksikliği, `D11`/`I18`/`E50`/`J39` formül hataları, negatif kurumlar vergisi, birim fiyata ambalaj/fire/kargo yansıtılmaması ve Excel ↔ SDLC 6 ay NPV çelişkisi (`-339.860 TL` vs `+133.531 TL`).
    - **İlgili Kaynak:** `Maliyet_Hesabı_Karekoku 1-5.xlsx` (tüm ana sayfalar), `KareKoku SDLC.docx` Bölüm 3.3
    - **Önerilen Somut Çözüm:** Tek bir "Parametreler" sayfası (EUR kuru, KDV %20, ÖTV %20, AB VAT %19–20, fire %, PayTR %, kargo) oluştur; tüm formülleri tekil referansa bağla, `E` sütununu `=C*D` yap, SGK ve amortismanı doğru dahil et, `MAX(0, ...)` ile vergi hesapla ve SDLC Bölüm 3.3 tablosunu güncel tek modelle senkronize et.

11. **[YÜKSEK | SQL İş Mantığı] `fn_NetKarHesapla`, `Ambalaj_Stok` ve Eksik Kısıt/İndeksler**
    - **Sorun / Eksik:** `fn_NetKarHesapla` ürün/ambalaj/kargo maliyetini düşmeden kâr üretiyor; 32 kullanıcıda düz metin şifre var; `SiparisID 1..30` detaysız; FK sütunlarında 0 indeks var.
    - **İlgili Kaynak:** `KareKokuTümKodlar (1).sql:8-24, 664-726, 1604-1858, 1964-2062`
    - **Önerilen Somut Çözüm:** `fn_NetKarHesapla`'yı `Siparis_Detay.SatisAnlikMaliyet` + ambalaj + kargo + KDV + POS kesintisi bazlı yeniden yaz; tüm düz metin şifreleri bcrypt'e çevir veya test hesaplarını sıfırla; kritik FK/sorgu sütunlarına non-clustered indeksler ve `CHECK`/`UNIQUE` kısıtları ekle.

12. **[YÜKSEK | Frontend/Backend Hataları] 404 Dönen Uçlar, Bozuk Favoriler JS'i, Çerez Temizlemeyen Logout ve Stoksuz `+` Butonu**
    - **Sorun / Eksik:** `/api/hesap-sil/:id`, `/api/verify-email`, `/api/resend-code` 404 dönüyor; `checkout.js:343` `[object Object]` SyntaxError üretiyor; `cart.js:83` stok aşımına izin veriyor; `cikisYap()` HttpOnly çerezi ve `kareRol`'ü silmiyor; `/api/login` `email`/`mailOnayliMi` dönmüyor.
    - **İlgili Kaynak:** `public/js/{pdp.js:288, auth.js:42-47,271,291, checkout.js:343-346, cart.js:83-89, init.js:131-139}`, `backend/routes/apiRoutes.js:92`
    - **Önerilen Somut Çözüm:** `POST /api/logout` (`res.clearCookie('kareToken')`) ve KVKK uyumlu `DELETE /api/hesap-sil` uçlarını ekle; `auth.js` OTP uçlarını `/api/verify-register-otp` ve `/api/resend-register-otp` ile birleştir; `checkout.js:343` ve `cart.js:83` stok kontrolünü düzelt.

### ORTA (Bakım, Ölçeklenebilirlik, Diyagram ve Taşınabilirlik)

13. **[ORTA | Diyagram & Doküman Tutarlılığı] İki Çelişen Diyagram Seti ve Hatalı UML/ERD Çizimleri**
    - **Sorun / Eksik:** Kök dizindeki 5 diyagram (`1131`, `14141`, `141414`, `2131`, `353532`) ile SDLC içindeki diyagramlar çelişiyor; `KuponEkle` SP checkout'ta yanlış gösteriliyor; ERD'de 2 tablo eksik ve View'lar tablo gibi çizilmiş; `Poster.jpeg`'de `"KAREKKOKU"` yazım hatası var.
    - **İlgili Kaynak:** `KareKoku SDLC.docx` Bölüm 4.2–4.3, `1131.png`, `14141.png`, `141414.png`, `2131.png`, `353532.png`, `Poster.jpeg`
    - **Önerilen Somut Çözüm:** Tek geçerli diyagram setini gerçek SQL şeması ve kod akışıyla (18+ tablo, PayTR callback, QR doğrulama, standart tek sipariş durum listesi) yeniden üret ve eski/çakışan PNG'leri kaldır.

14. **[ORTA | Taşınabilirlik & Konfigürasyon - Backend/Frontend] Linux Dosya Adı Büyük/Küçük Harf Kırılması ve Sabit Bağlantılar**
    - **Sorun / Eksik:** 6 parfüm görseli `shop.js`'te `.PNG`, diskte `.png` (Linux'ta 404); `db.js` `.\SQLEXPRESS` Windows Auth sabit; `server.js` `PORT=3000` sabit ve CORS `origin.includes('ngrok')` gevşek.
    - **İlgili Kaynak:** `public/js/shop.js:23,26,45-48,53`, `backend/config/db.js:4`, `server.js:19-29, 59`
    - **Önerilen Somut Çözüm:** Görsel yollarını ve kategori/cinsiyet alanlarını `Parfumler` tablosuna taşıyip dosya uzantılarını standart `.png` yap; DB bağlantı bilgilerini ve `PORT`/`CORS_ORIGINS` ayarlarını `.env`'den oku.

15. **[ORTA | Mimari Temizlik] Ölü Kod (`apiController.js`) ve Kök Dizindeki 24 Bakım Scripti**
    - **Sorun / Eksik:** `backend/controllers/apiController.js` kullanılmıyor ama eski güvensiz kodu barındırıyor; kök dizinde 24 adet tek seferlik `.js` scripti var; `index.html:679` `state.js`'i iki kez yüklüyor.
    - **İlgili Kaynak:** `backend/controllers/apiController.js`, kök dizin `*.js` (24 dosya), `public/index.html:678-679`
    - **Önerilen Somut Çözüm:** Route–Controller ayrımını gerçekten tamamlayıp tek kaynak oluştur; 24 geçici scripti temizle; `index.html:679`'daki mükerrer `state.js` etiketini kaldır.

16. **[ORTA | Entegrasyonlar] Kargonomi/PTT, Xprinter ve Otomatik Kritik Stok/Gelinince Haber Ver Bildirimleri**
    - **Sorun / Eksik:** `Kargo` tablosu ve `StokBildirimleri` aktif iş akışına bağlı değil; admin stok ekleme/güncelleme arayüzü yok.
    - **İlgili Kaynak:** `backend/routes/apiRoutes.js`, `public/admin.html`, `public/admin.js`
    - **Önerilen Somut Çözüm:** Admin paneline gerçek ml stok güncelleme + `StokBildirimleri` otomatik e-posta tetikleyici ve kargo takip kodu kaydı (`Kargo` tablosu + müşteri bildirim e-postası) ekle; Xprinter için ESC/POS veya PDF etiket şablonu çıktısı oluştur.

### DÜŞÜK (UX, Erişilebilirlik, SEO ve Kod Hijyeni)

17. **[DÜŞÜK | UI/UX & Erişilebilirlik]**
    - **Sorun / Eksik:** 900px altında üst kategori menüsü kayboluyor (mobil menü yok); etkileşimli `<span>`/`<div>` öğelerinde klavye erişilebilirliği yok; `style.css`'te tekrarlı kurallar ve bozuk yorum kodlaması var; `checkout.js:65` toast metninde `KareState.sepet` sızıyor; `checkout.js:586` kart mükerrer kontrolü çalışmıyor; `pdp.js:208` faydalı/değil oyları kalıcı değil ve sıralama dropdown'ı işlevsiz.
    - **İlgili Kaynak:** `public/style.css:1166-1488, 1686-1690`, `public/index.html:27-40, 331-333`, `public/js/checkout.js:65, 586-594`, `public/js/pdp.js:200, 266-279`
    - **Önerilen Somut Çözüm:** Mobil çekmece menüsü ekle, etkileşimli öğeleri semantik `<button>`'a çevir, `style.css` tekrarlarını temizle, toast/kart/sıralama hatalarını düzelt, `"Doğrulanmış Alıcı"` rozetini yalnızca gerçek sipariş geçmişi olan kullanıcılara bağla.

---

## 5. Genel Değerlendirme

| Değerlendirme Perspektifi | Puan | Özet Gerekçe |
| :--- | :---: | :--- |
| **1. Akademik / Sistem Analizi & Dokümantasyon Olgunluğu** | **6.8 / 10** | Problem tanımı, 72 kişilik anket verisi, hukuki/operasyonel risk analizi (First Sale Doctrine, oksidasyon, paralel ithalat), Sweat Equity bilinci, kapsamlı 9 bölümlük SDLC yapısı ve çalışan tam-yığın prototipi ders/bitirme projesi ölçeğinde ortalamanın üzerindedir. Puanı düşüren ana unsurlar: Excel formül/KDV/SGK hataları, Excel–SDLC NPV çelişkisi, birbiriyle çelişen iki ayrı diyagram seti ve dokümanda "entegre edildi" denen sistemlerin (PayTR, QR, Xprinter, Kargo) gerçekte olmamasıdır. |
| **2. Gerçek Canlı E-Ticaret (Production) Hazırlık Seviyesi** | **2.5 / 10** | Mevcut hâliyle **kesinlikle canlıya alınamaz**. Kimliksiz SQL Injection (`/api/siparis`), istemci fiyat manipülasyonu, gerçek ödeme geçidi olmadan ham kart/CVV toplama (PCI-DSS ihlali), git geçmişine sızmış SMTP parolası, Stored XSS, rastgele sahte stok gösteren admin paneli, çift fiyat kaynağı ve tamamen eksik QR orijinallik doğrulama sistemi nedeniyle acil güvenlik ve çekirdek mimari yeniden kurgusu gerekmektedir. |

> **Not:** Bu denetim tamamen salt okunur olarak gerçekleştirilmiş ve yalnızca bu rapor (`KAREKOKU_FULL_AUDIT.md`) oluşturulmuştur. Yukarıdaki eylem listesinden hangilerinin uygulanmasını istediğinizi onayladıktan sonra adım adım uygulamaya geçebilirim.
