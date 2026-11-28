-- ============================================================================
-- KareKoku E-Ticaret Platformu — Temiz ve Tek Kaynaklı Veritabanı Şeması (MSSQL)
-- Sıfırdan hatasız kurulum için önce bu dosyayı, ardından database/seed.sql
-- dosyasını çalıştırın.
-- ============================================================================

IF DB_ID(N'Kare_Koku') IS NULL
BEGIN
    CREATE DATABASE [Kare_Koku];
END
GO

USE [Kare_Koku];
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- 1. TEMEL REFERANS VE ANA TABLOLAR
-- ============================================================================

CREATE TABLE [dbo].[Kategoriler] (
    [KategoriID] INT IDENTITY(1,1) NOT NULL,
    [Ad]         NVARCHAR(50)      NOT NULL,
    CONSTRAINT [PK_Kategoriler] PRIMARY KEY CLUSTERED ([KategoriID] ASC),
    CONSTRAINT [UQ_Kategoriler_Ad] UNIQUE NONCLUSTERED ([Ad] ASC)
);
GO

CREATE TABLE [dbo].[Kullanicilar] (
    [KullaniciID]                INT IDENTITY(1,1) NOT NULL,
    [AdSoyad]                    NVARCHAR(100)     NOT NULL,
    [Email]                      NVARCHAR(255)     NOT NULL,
    [Sifre]                      NVARCHAR(255)     NOT NULL,
    [Telefon]                    NVARCHAR(18)      NULL,
    [KayitTarihi]                DATETIME2(0)      NOT NULL CONSTRAINT [DF_Kullanicilar_KayitTarihi] DEFAULT (GETDATE()),
    [MailOnayliMi]               BIT               NOT NULL CONSTRAINT [DF_Kullanicilar_MailOnayliMi] DEFAULT ((0)),
    [OnayKodu]                   NVARCHAR(10)      NULL,
    [OnayKoduSuresi]             DATETIME2(0)      NULL,
    [OnayKoduDenemeSayisi]       INT               NOT NULL CONSTRAINT [DF_Kullanicilar_OnayDeneme] DEFAULT ((0)),
    [SifreSifirlamaKodu]         NVARCHAR(10)      NULL,
    [SifreSifirlamaSuresi]       DATETIME2(0)      NULL,
    [SifreSifirlamaDenemeSayisi] INT               NOT NULL CONSTRAINT [DF_Kullanicilar_SifreDeneme] DEFAULT ((0)),
    [Yetki]                      NVARCHAR(50)      NOT NULL CONSTRAINT [DF_Kullanicilar_Yetki] DEFAULT (N'User'),
    CONSTRAINT [PK_Kullanicilar] PRIMARY KEY CLUSTERED ([KullaniciID] ASC),
    CONSTRAINT [UQ_Kullanicilar_Email] UNIQUE NONCLUSTERED ([Email] ASC),
    CONSTRAINT [CK_Kullanicilar_Yetki] CHECK ([Yetki] IN (N'User', N'Admin')),
    CONSTRAINT [CK_Kullanicilar_DenemeSayilari] CHECK ([OnayKoduDenemeSayisi] >= 0 AND [SifreSifirlamaDenemeSayisi] >= 0)
);
GO

CREATE TABLE [dbo].[Personeller] (
    [PersonelID]     INT IDENTITY(1,1) NOT NULL,
    [Ad]             NVARCHAR(50)      NOT NULL,
    [Soyad]          NVARCHAR(50)      NOT NULL,
    [Gorev]          NVARCHAR(50)      NOT NULL,
    [Maas]           DECIMAL(10, 2)    NOT NULL,
    [IseGirisTarihi] DATE              NOT NULL,
    [Durum]          NVARCHAR(20)      NOT NULL CONSTRAINT [DF_Personeller_Durum] DEFAULT (N'Aktif'),
    CONSTRAINT [PK_Personeller] PRIMARY KEY CLUSTERED ([PersonelID] ASC),
    CONSTRAINT [CK_Personeller_Maas] CHECK ([Maas] >= 0)
);
GO

CREATE TABLE [dbo].[Tedarikciler] (
    [TedarikciID]   INT IDENTITY(1,1) NOT NULL,
    [FirmaAdi]      NVARCHAR(100)     NOT NULL,
    [VergiNo]       NVARCHAR(50)      NULL,
    [Iletisim_Kisi] NVARCHAR(50)      NULL,
    [Telefon]       NVARCHAR(18)      NULL,
    [GuncelBakiye]  DECIMAL(15, 2)    NOT NULL CONSTRAINT [DF_Tedarikciler_Bakiye] DEFAULT ((0)),
    CONSTRAINT [PK_Tedarikciler] PRIMARY KEY CLUSTERED ([TedarikciID] ASC)
);
GO

CREATE TABLE [dbo].[Parfumler] (
    [ParfumID]          INT IDENTITY(1,1) NOT NULL,
    [KategoriID]        INT               NOT NULL,
    [Marka]             NVARCHAR(50)      NOT NULL,
    [Ad]                NVARCHAR(100)     NOT NULL,
    [Tedarik_Link]      NVARCHAR(255)     NULL,
    [Bir_ml_Maliyeti]   DECIMAL(10, 2)    NOT NULL,
    [Ana_Sise_Hacmi_ml] INT               NOT NULL,
    [Kalan_Stok_ml]     INT               NOT NULL,
    [Notalar]           NVARCHAR(255)     NULL,
    CONSTRAINT [PK_Parfumler] PRIMARY KEY CLUSTERED ([ParfumID] ASC),
    CONSTRAINT [FK_Parfumler_Kategoriler] FOREIGN KEY ([KategoriID]) REFERENCES [dbo].[Kategoriler]([KategoriID]),
    CONSTRAINT [CK_Parfumler_Stok_Limit] CHECK ([Kalan_Stok_ml] >= 0),
    CONSTRAINT [CK_Parfumler_Hacim_Maliyet] CHECK ([Ana_Sise_Hacmi_ml] > 0 AND [Bir_ml_Maliyeti] >= 0)
);
GO

CREATE TABLE [dbo].[Parfum_Fiyatlari] (
    [SatisID]     INT IDENTITY(1,1) NOT NULL,
    [ParfumID]    INT               NOT NULL,
    [Hacim_ml]    INT               NOT NULL,
    [SatisFiyati] DECIMAL(10, 2)    NOT NULL,
    CONSTRAINT [PK_Parfum_Fiyatlari] PRIMARY KEY CLUSTERED ([SatisID] ASC),
    CONSTRAINT [FK_Parfum_Fiyatlari_Parfumler] FOREIGN KEY ([ParfumID]) REFERENCES [dbo].[Parfumler]([ParfumID]),
    CONSTRAINT [UQ_Parfum_Fiyatlari_Parfum_Hacim] UNIQUE NONCLUSTERED ([ParfumID] ASC, [Hacim_ml] ASC),
    CONSTRAINT [CK_Parfum_Fiyatlari_Pozitif] CHECK ([Hacim_ml] > 0 AND [SatisFiyati] > 0)
);
GO

CREATE TABLE [dbo].[Adres_Tablosu] (
    [AdresID]      INT IDENTITY(1,1) NOT NULL,
    [KullaniciID]  INT               NOT NULL,
    [Sehir]        NVARCHAR(50)      NOT NULL,
    [Ilce]         NVARCHAR(50)      NOT NULL,
    [Mahalle]      NVARCHAR(50)      NOT NULL,
    [AcikAdres]    NVARCHAR(255)     NOT NULL,
    [Telefon]      NVARCHAR(20)      NULL,
    [AdresBasligi] NVARCHAR(50)      NULL,
    CONSTRAINT [PK_Adres_Tablosu] PRIMARY KEY CLUSTERED ([AdresID] ASC),
    CONSTRAINT [FK_Adres_Tablosu_Kullanicilar] FOREIGN KEY ([KullaniciID]) REFERENCES [dbo].[Kullanicilar]([KullaniciID])
);
GO

CREATE TABLE [dbo].[Kuponlar] (
    [KuponID]          INT IDENTITY(1,1) NOT NULL,
    [Kod]              NVARCHAR(50)      NOT NULL,
    [IndirimTipi]      NVARCHAR(10)      NOT NULL,
    [IndirimDegeri]    DECIMAL(10, 2)    NOT NULL,
    [Durum]            NVARCHAR(20)      NOT NULL CONSTRAINT [DF_Kuponlar_Durum] DEFAULT (N'Aktif'),
    [KullanimSiniri]   INT               NOT NULL CONSTRAINT [DF_Kuponlar_Sinir] DEFAULT ((99999)),
    [KullanilanMiktar] INT               NOT NULL CONSTRAINT [DF_Kuponlar_Kullanilan] DEFAULT ((0)),
    [BitisTarihi]      DATETIME2(0)      NOT NULL,
    CONSTRAINT [PK_Kuponlar] PRIMARY KEY CLUSTERED ([KuponID] ASC),
    CONSTRAINT [UQ_Kuponlar_Kod] UNIQUE NONCLUSTERED ([Kod] ASC),
    CONSTRAINT [CK_Kuponlar_IndirimTipi] CHECK ([IndirimTipi] IN (N'Yuzde', N'Tutar')),
    CONSTRAINT [CK_Kuponlar_Deger] CHECK ([IndirimDegeri] > 0 AND [KullanimSiniri] >= 0 AND [KullanilanMiktar] >= 0)
);
GO

-- ============================================================================
-- 2. SİPARİŞ, ÖDEME VE LOJİSTİK TABLOLARI
-- ============================================================================

CREATE TABLE [dbo].[Siparisler] (
    [SiparisID]     INT IDENTITY(1,1) NOT NULL,
    [KullaniciID]   INT               NOT NULL,
    [AdresID]       INT               NOT NULL,
    [PersonelID]    INT               NOT NULL,
    [ToplamTutar]   DECIMAL(15, 2)    NOT NULL,
    [KuponKodu]     NVARCHAR(50)      NULL,
    [SiparisDurumu] NVARCHAR(50)      NOT NULL CONSTRAINT [DF_Siparisler_Durum] DEFAULT (N'Yeni'),
    [SiparisTarihi] DATETIME2(0)      NOT NULL CONSTRAINT [DF_Siparisler_Tarih] DEFAULT (GETDATE()),
    CONSTRAINT [PK_Siparisler] PRIMARY KEY CLUSTERED ([SiparisID] ASC),
    CONSTRAINT [FK_Siparisler_Kullanicilar] FOREIGN KEY ([KullaniciID]) REFERENCES [dbo].[Kullanicilar]([KullaniciID]),
    CONSTRAINT [FK_Siparisler_Adres_Tablosu] FOREIGN KEY ([AdresID]) REFERENCES [dbo].[Adres_Tablosu]([AdresID]),
    CONSTRAINT [FK_Siparisler_Personeller] FOREIGN KEY ([PersonelID]) REFERENCES [dbo].[Personeller]([PersonelID]),
    CONSTRAINT [CK_Siparisler_ToplamTutar] CHECK ([ToplamTutar] >= 0),
    CONSTRAINT [CK_Siparisler_Durum] CHECK ([SiparisDurumu] IN (N'Ödeme Bekliyor', N'Yeni', N'Hazırlanıyor', N'Kargolandı', N'Teslim Edildi', N'İptal'))
);
GO

CREATE TABLE [dbo].[Siparis_Detay] (
    [SiparisDetayID]   INT IDENTITY(1,1) NOT NULL,
    [SiparisID]        INT               NOT NULL,
    [SatisID]          INT               NOT NULL,
    [Adet]             INT               NOT NULL,
    [SatisFiyati]      DECIMAL(10, 2)    NOT NULL,
    [SatisAnlikMaliyet] DECIMAL(10, 2)   NOT NULL,
    CONSTRAINT [PK_Siparis_Detay] PRIMARY KEY CLUSTERED ([SiparisDetayID] ASC),
    CONSTRAINT [FK_Siparis_Detay_Siparisler] FOREIGN KEY ([SiparisID]) REFERENCES [dbo].[Siparisler]([SiparisID]),
    CONSTRAINT [FK_Siparis_Detay_Parfum_Fiyatlari] FOREIGN KEY ([SatisID]) REFERENCES [dbo].[Parfum_Fiyatlari]([SatisID]),
    CONSTRAINT [CK_Siparis_Detay_Adet] CHECK ([Adet] > 0),
    CONSTRAINT [CK_Siparis_Detay_Tutar] CHECK ([SatisFiyati] >= 0 AND [SatisAnlikMaliyet] >= 0)
);
GO

CREATE TABLE [dbo].[Odeme_Detay] (
    [OdemeDetayID]    INT IDENTITY(1,1) NOT NULL,
    [SiparisID]       INT               NOT NULL,
    [PayTR_IslemNo]   NVARCHAR(50)      NOT NULL,
    [KomisyonKesinti] DECIMAL(10, 2)    NOT NULL,
    [Durum]           NVARCHAR(20)      NOT NULL,
    CONSTRAINT [PK_Odeme_Detay] PRIMARY KEY CLUSTERED ([OdemeDetayID] ASC),
    CONSTRAINT [FK_Odeme_Detay_Siparisler] FOREIGN KEY ([SiparisID]) REFERENCES [dbo].[Siparisler]([SiparisID]),
    CONSTRAINT [UQ_Odeme_Detay_SiparisID] UNIQUE NONCLUSTERED ([SiparisID] ASC),
    CONSTRAINT [UQ_Odeme_Detay_PayTR_IslemNo] UNIQUE NONCLUSTERED ([PayTR_IslemNo] ASC),
    CONSTRAINT [CK_Odeme_Detay_Komisyon] CHECK ([KomisyonKesinti] >= 0)
);
GO

CREATE TABLE [dbo].[Kargo] (
    [KargoID]              INT IDENTITY(1,1) NOT NULL,
    [SiparisID]            INT               NOT NULL,
    [KargoFirmasi]         NVARCHAR(50)      NOT NULL,
    [TakipKodu]            NVARCHAR(50)      NOT NULL,
    [KargoyaVerilisTarihi] DATETIME2(0)      NOT NULL,
    CONSTRAINT [PK_Kargo] PRIMARY KEY CLUSTERED ([KargoID] ASC),
    CONSTRAINT [FK_Kargo_Siparisler] FOREIGN KEY ([SiparisID]) REFERENCES [dbo].[Siparisler]([SiparisID]),
    CONSTRAINT [UQ_Kargo_SiparisID] UNIQUE NONCLUSTERED ([SiparisID] ASC)
);
GO

-- ============================================================================
-- 3. TEDARİK, AMBALAJ, ETKİLEŞİM VE LOG TABLOLARI
-- ============================================================================

CREATE TABLE [dbo].[Ambalaj_Stok] (
    [AmbalajID]     INT IDENTITY(1,1) NOT NULL,
    [TedarikciID]   INT               NOT NULL,
    [AmbalajTuru]   NVARCHAR(100)     NOT NULL,
    [BirimMaliyeti] DECIMAL(10, 2)    NOT NULL,
    [KalanStok]     INT               NOT NULL CONSTRAINT [DF_Ambalaj_Stok_Kalan] DEFAULT ((0)),
    CONSTRAINT [PK_Ambalaj_Stok] PRIMARY KEY CLUSTERED ([AmbalajID] ASC),
    CONSTRAINT [FK_Ambalaj_Stok_Tedarikciler] FOREIGN KEY ([TedarikciID]) REFERENCES [dbo].[Tedarikciler]([TedarikciID]),
    CONSTRAINT [CK_Ambalaj_Stok_Limit] CHECK ([KalanStok] >= 0 AND [BirimMaliyeti] >= 0)
);
GO

CREATE TABLE [dbo].[Tedarik_Islemleri] (
    [IslemID]     INT IDENTITY(1,1) NOT NULL,
    [TedarikciID] INT               NOT NULL,
    [IslemTuru]   NVARCHAR(100)     NOT NULL,
    [ToplamTutar] DECIMAL(18, 2)    NOT NULL,
    [IslemTarihi] DATE              NOT NULL,
    [OdemeDurumu] NVARCHAR(50)      NOT NULL,
    CONSTRAINT [PK_Tedarik_Islemleri] PRIMARY KEY CLUSTERED ([IslemID] ASC),
    CONSTRAINT [FK_Tedarik_Islemleri_Tedarikciler] FOREIGN KEY ([TedarikciID]) REFERENCES [dbo].[Tedarikciler]([TedarikciID]),
    CONSTRAINT [CK_Tedarik_Islemleri_Tutar] CHECK ([ToplamTutar] >= 0)
);
GO

CREATE TABLE [dbo].[Favoriler] (
    [FavoriID]      INT IDENTITY(1,1) NOT NULL,
    [KullaniciID]   INT               NOT NULL,
    [ParfumID]      INT               NOT NULL,
    [EklenmeTarihi] DATETIME2(0)      NOT NULL CONSTRAINT [DF_Favoriler_Tarih] DEFAULT (GETDATE()),
    CONSTRAINT [PK_Favoriler] PRIMARY KEY CLUSTERED ([FavoriID] ASC),
    CONSTRAINT [FK_Favoriler_Kullanicilar] FOREIGN KEY ([KullaniciID]) REFERENCES [dbo].[Kullanicilar]([KullaniciID]),
    CONSTRAINT [FK_Favoriler_Parfumler] FOREIGN KEY ([ParfumID]) REFERENCES [dbo].[Parfumler]([ParfumID]),
    CONSTRAINT [UQ_Favoriler_Kullanici_Parfum] UNIQUE NONCLUSTERED ([KullaniciID] ASC, [ParfumID] ASC)
);
GO

CREATE TABLE [dbo].[StokBildirimleri] (
    [BildirimID]   INT IDENTITY(1,1) NOT NULL,
    [KullaniciID]  INT               NULL,
    [Email]        NVARCHAR(255)     NOT NULL,
    [ParfumID]     INT               NOT NULL,
    [TalepTarihi]  DATETIME2(0)      NOT NULL CONSTRAINT [DF_StokBildirimleri_Tarih] DEFAULT (GETDATE()),
    [BildirildiMi] BIT               NOT NULL CONSTRAINT [DF_StokBildirimleri_Durum] DEFAULT ((0)),
    CONSTRAINT [PK_StokBildirimleri] PRIMARY KEY CLUSTERED ([BildirimID] ASC),
    CONSTRAINT [FK_StokBildirimleri_Kullanicilar] FOREIGN KEY ([KullaniciID]) REFERENCES [dbo].[Kullanicilar]([KullaniciID]),
    CONSTRAINT [FK_StokBildirimleri_Parfumler] FOREIGN KEY ([ParfumID]) REFERENCES [dbo].[Parfumler]([ParfumID])
);
GO

CREATE TABLE [dbo].[Yorumlar] (
    [YorumID]     INT IDENTITY(1,1) NOT NULL,
    [ParfumID]    INT               NOT NULL,
    [KullaniciID] INT               NOT NULL,
    [YorumMetni]  NVARCHAR(MAX)     NOT NULL,
    [Tarih]       DATETIME2(0)      NOT NULL CONSTRAINT [DF_Yorumlar_Tarih] DEFAULT (GETDATE()),
    [Puan]        INT               NOT NULL CONSTRAINT [DF_Yorumlar_Puan] DEFAULT ((5)),
    CONSTRAINT [PK_Yorumlar] PRIMARY KEY CLUSTERED ([YorumID] ASC),
    CONSTRAINT [FK_Yorumlar_Parfumler] FOREIGN KEY ([ParfumID]) REFERENCES [dbo].[Parfumler]([ParfumID]),
    CONSTRAINT [FK_Yorumlar_Kullanicilar] FOREIGN KEY ([KullaniciID]) REFERENCES [dbo].[Kullanicilar]([KullaniciID]),
    CONSTRAINT [CK_Yorumlar_Puan] CHECK ([Puan] BETWEEN 1 AND 5)
);
GO

CREATE TABLE [dbo].[Sifre_Degisim_Log] (
    [LogID]         INT IDENTITY(1,1) NOT NULL,
    [KullaniciID]   INT               NOT NULL,
    [EskiSifreHash] NVARCHAR(255)     NOT NULL,
    [DegisimTarihi] DATETIME2(0)      NOT NULL CONSTRAINT [DF_Sifre_Degisim_Log_Tarih] DEFAULT (GETDATE()),
    CONSTRAINT [PK_Sifre_Degisim_Log] PRIMARY KEY CLUSTERED ([LogID] ASC),
    CONSTRAINT [FK_Sifre_Degisim_Log_Kullanicilar] FOREIGN KEY ([KullaniciID]) REFERENCES [dbo].[Kullanicilar]([KullaniciID])
);
GO

CREATE TABLE [dbo].[Flakon_Batch] (
    [BatchID]         INT IDENTITY(1,1) NOT NULL,
    [ParfumID]        INT               NOT NULL,
    [BatchKodu]       NVARCHAR(50)      NOT NULL,
    [TedarikciID]     INT               NULL,
    [TedarikTarihi]   DATE              NOT NULL CONSTRAINT [DF_Flakon_Batch_Tarih] DEFAULT (CAST(GETDATE() AS DATE)),
    [OrijinallikNotu] NVARCHAR(255)     NULL,
    [AktifMi]         BIT               NOT NULL CONSTRAINT [DF_Flakon_Batch_Aktif] DEFAULT ((1)),
    CONSTRAINT [PK_Flakon_Batch] PRIMARY KEY CLUSTERED ([BatchID] ASC),
    CONSTRAINT [UQ_Flakon_Batch_Kod] UNIQUE NONCLUSTERED ([BatchKodu] ASC),
    CONSTRAINT [FK_Flakon_Batch_Parfumler] FOREIGN KEY ([ParfumID]) REFERENCES [dbo].[Parfumler]([ParfumID]),
    CONSTRAINT [FK_Flakon_Batch_Tedarikciler] FOREIGN KEY ([TedarikciID]) REFERENCES [dbo].[Tedarikciler]([TedarikciID])
);
GO

CREATE TABLE [dbo].[QR_Orijinallik] (
    [QRID]            INT IDENTITY(1,1) NOT NULL,
    [Token]           NVARCHAR(64)      NOT NULL,
    [SiparisDetayID]  INT               NOT NULL,
    [BatchID]         INT               NOT NULL,
    [DolumTarihi]     DATETIME2(0)      NOT NULL CONSTRAINT [DF_QR_Orijinallik_Dolum] DEFAULT (GETDATE()),
    [TaramaSayisi]    INT               NOT NULL CONSTRAINT [DF_QR_Orijinallik_Tarama] DEFAULT ((0)),
    [IlkTaramaTarihi] DATETIME2(0)      NULL,
    [SonTaramaTarihi] DATETIME2(0)      NULL,
    CONSTRAINT [PK_QR_Orijinallik] PRIMARY KEY CLUSTERED ([QRID] ASC),
    CONSTRAINT [UQ_QR_Orijinallik_Token] UNIQUE NONCLUSTERED ([Token] ASC),
    CONSTRAINT [FK_QR_Orijinallik_SiparisDetay] FOREIGN KEY ([SiparisDetayID]) REFERENCES [dbo].[Siparis_Detay]([SiparisDetayID]),
    CONSTRAINT [FK_QR_Orijinallik_FlakonBatch] FOREIGN KEY ([BatchID]) REFERENCES [dbo].[Flakon_Batch]([BatchID]),
    CONSTRAINT [CK_QR_Orijinallik_Tarama] CHECK ([TaramaSayisi] >= 0)
);
GO

-- ============================================================================
-- 4. PERFORMANS İNDEKSLERİ (FOREIGN KEY & SIK SORGULANAN ALANLAR)
-- ============================================================================

CREATE NONCLUSTERED INDEX [IX_Parfumler_KategoriID]            ON [dbo].[Parfumler] ([KategoriID]);
CREATE NONCLUSTERED INDEX [IX_Parfumler_KalanStok]             ON [dbo].[Parfumler] ([Kalan_Stok_ml]);
CREATE NONCLUSTERED INDEX [IX_Adres_Tablosu_KullaniciID]       ON [dbo].[Adres_Tablosu] ([KullaniciID]);
CREATE NONCLUSTERED INDEX [IX_Siparisler_KullaniciID_Tarih]    ON [dbo].[Siparisler] ([KullaniciID], [SiparisTarihi] DESC);
CREATE NONCLUSTERED INDEX [IX_Siparisler_Durum_Tarih]          ON [dbo].[Siparisler] ([SiparisDurumu], [SiparisTarihi] DESC);
CREATE NONCLUSTERED INDEX [IX_Siparis_Detay_SiparisID]         ON [dbo].[Siparis_Detay] ([SiparisID]);
CREATE NONCLUSTERED INDEX [IX_Siparis_Detay_SatisID]           ON [dbo].[Siparis_Detay] ([SatisID]);
CREATE NONCLUSTERED INDEX [IX_Yorumlar_ParfumID_Tarih]         ON [dbo].[Yorumlar] ([ParfumID], [Tarih] DESC);
CREATE NONCLUSTERED INDEX [IX_StokBildirimleri_Parfum_Durum]   ON [dbo].[StokBildirimleri] ([ParfumID], [BildirildiMi]);
CREATE NONCLUSTERED INDEX [IX_Ambalaj_Stok_TedarikciID]        ON [dbo].[Ambalaj_Stok] ([TedarikciID]);
CREATE NONCLUSTERED INDEX [IX_Tedarik_Islemleri_TedarikciID]   ON [dbo].[Tedarik_Islemleri] ([TedarikciID]);
CREATE NONCLUSTERED INDEX [IX_Sifre_Degisim_Log_KullaniciID]   ON [dbo].[Sifre_Degisim_Log] ([KullaniciID]);
CREATE NONCLUSTERED INDEX [IX_Flakon_Batch_ParfumID_Aktif]     ON [dbo].[Flakon_Batch] ([ParfumID], [AktifMi]);
CREATE NONCLUSTERED INDEX [IX_QR_Orijinallik_SiparisDetayID]   ON [dbo].[QR_Orijinallik] ([SiparisDetayID]);
CREATE NONCLUSTERED INDEX [IX_QR_Orijinallik_BatchID]          ON [dbo].[QR_Orijinallik] ([BatchID]);
GO

-- ============================================================================
-- 5. VIEW, FUNCTION, STORED PROCEDURE VE TRIGGER NESNELERİ
-- ============================================================================

CREATE OR ALTER VIEW [dbo].[vw_SiparisOzetleri] AS
SELECT
    s.SiparisID,
    s.SiparisTarihi,
    k.AdSoyad AS MusteriAdi,
    s.ToplamTutar,
    s.SiparisDurumu,
    (
        SELECT STRING_AGG(p.Ad + N' (' + CAST(pf.Hacim_ml AS NVARCHAR(10)) + N'ml)', N', ')
        FROM [dbo].[Siparis_Detay] sd
        INNER JOIN [dbo].[Parfum_Fiyatlari] pf ON sd.SatisID = pf.SatisID
        INNER JOIN [dbo].[Parfumler] p ON pf.ParfumID = p.ParfumID
        WHERE sd.SiparisID = s.SiparisID
    ) AS SatilanUrunler
FROM [dbo].[Siparisler] s
INNER JOIN [dbo].[Kullanicilar] k ON s.KullaniciID = k.KullaniciID;
GO

CREATE OR ALTER VIEW [dbo].[vw_KritikStok] AS
SELECT
    ParfumID,
    Marka,
    Ad,
    Kalan_Stok_ml
FROM [dbo].[Parfumler]
WHERE Kalan_Stok_ml < 50;
GO

CREATE OR ALTER FUNCTION [dbo].[fn_NetKarHesapla] (@SiparisID INT)
RETURNS DECIMAL(15, 2)
AS
BEGIN
    DECLARE @ToplamTutar  DECIMAL(15, 2);
    DECLARE @Komisyon     DECIMAL(15, 2);
    DECLARE @UrunMaliyeti DECIMAL(15, 2);
    DECLARE @KargoGideri  DECIMAL(15, 2);
    DECLARE @NetKar       DECIMAL(15, 2);

    SELECT @ToplamTutar = ToplamTutar
    FROM [dbo].[Siparisler]
    WHERE SiparisID = @SiparisID
      AND SiparisDurumu NOT IN (N'Ödeme Bekliyor', N'İptal', N'İptal Edildi');

    IF @ToplamTutar IS NULL
        RETURN 0.00;

    SELECT @Komisyon = ISNULL(SUM(KomisyonKesinti), 0)
    FROM [dbo].[Odeme_Detay]
    WHERE SiparisID = @SiparisID;

    SELECT @UrunMaliyeti = ISNULL(SUM(SatisAnlikMaliyet * Adet), 0)
    FROM [dbo].[Siparis_Detay]
    WHERE SiparisID = @SiparisID;

    -- Anlaşmalı kargo birim maliyeti (KDV hariç ~45.83 TL; KDV dahil 55 TL)
    SET @KargoGideri = CASE WHEN @ToplamTutar > 0 THEN 45.83 ELSE 0.00 END;

    -- KDV hariç satış geliri - Ürün COGS - Kargo gideri - Sanal POS komisyonu
    SET @NetKar = (@ToplamTutar / 1.20) - @UrunMaliyeti - @KargoGideri - @Komisyon;

    RETURN ROUND(@NetKar, 2);
END;
GO

CREATE OR ALTER FUNCTION [dbo].[fn_MusteriSiparisGecmisi] (@MusteriID INT)
RETURNS TABLE
AS
RETURN
(
    SELECT
        s.SiparisID,
        s.SiparisTarihi,
        s.SiparisDurumu,
        s.ToplamTutar,
        p.Marka + N' ' + p.Ad + N' (' + CAST(pf.Hacim_ml AS NVARCHAR(10)) + N'ml)' AS Urunler
    FROM [dbo].[Siparisler] s
    INNER JOIN [dbo].[Siparis_Detay] sd ON s.SiparisID = sd.SiparisID
    INNER JOIN [dbo].[Parfum_Fiyatlari] pf ON sd.SatisID = pf.SatisID
    INNER JOIN [dbo].[Parfumler] p ON pf.ParfumID = p.ParfumID
    WHERE s.KullaniciID = @MusteriID
);
GO

CREATE OR ALTER PROCEDURE [dbo].[KuponEkle]
    @Kod            NVARCHAR(50),
    @Tip            NVARCHAR(10), -- 'Yuzde' veya 'Tutar'
    @Deger          DECIMAL(10, 2),
    @BitisTarihi    DATETIME2(0),
    @KullanimSiniri INT = 100
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRY
        IF @Tip NOT IN (N'Yuzde', N'Tutar')
            THROW 50001, N'Geçersiz indirim tipi! Yalnızca Yuzde veya Tutar kabul edilir.', 1;

        IF @Deger <= 0 OR (@Tip = N'Yuzde' AND @Deger > 100)
            THROW 50002, N'Geçersiz indirim değeri!', 1;

        INSERT INTO [dbo].[Kuponlar] (Kod, IndirimTipi, IndirimDegeri, BitisTarihi, Durum, KullanilanMiktar, KullanimSiniri)
        VALUES (UPPER(LTRIM(RTRIM(@Kod))), @Tip, @Deger, @BitisTarihi, N'Aktif', 0, @KullanimSiniri);
    END TRY
    BEGIN CATCH
        THROW;
    END CATCH
END;
GO

CREATE OR ALTER TRIGGER [dbo].[trg_Kullanicilar_SifreLog]
ON [dbo].[Kullanicilar]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF UPDATE(Sifre)
    BEGIN
        INSERT INTO [dbo].[Sifre_Degisim_Log] (KullaniciID, EskiSifreHash, DegisimTarihi)
        SELECT d.KullaniciID, d.Sifre, GETDATE()
        FROM deleted d
        INNER JOIN inserted i ON d.KullaniciID = i.KullaniciID
        WHERE d.Sifre <> i.Sifre;
    END
END;
GO
