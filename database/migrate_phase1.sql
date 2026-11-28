-- ============================================================================
-- KareKoku Faz 1 — Mevcut Veritabanı İçin Güvenli (Idempotent) Migration Scripti
-- Var olan Kare_Koku veritabanını veri kaybı olmadan yeni şema kurallarına yükseltir.
-- ============================================================================

USE [Kare_Koku];
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

-- 1. Kullanicilar: Eksik OTP/Şifre sıfırlama sütunlarını ekle ve Email sütununu genişlet
IF COL_LENGTH('dbo.Kullanicilar', 'Email') IS NOT NULL
BEGIN
    DECLARE @uqEmail NVARCHAR(200);
    SELECT TOP 1 @uqEmail = kc.name
    FROM sys.key_constraints kc
    INNER JOIN sys.index_columns ic ON kc.parent_object_id = ic.object_id AND kc.unique_index_id = ic.index_id
    INNER JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id
    WHERE kc.parent_object_id = OBJECT_ID('dbo.Kullanicilar') AND c.name = 'Email' AND kc.type = 'UQ';

    IF @uqEmail IS NOT NULL
        EXEC('ALTER TABLE dbo.Kullanicilar DROP CONSTRAINT [' + @uqEmail + ']');

    ALTER TABLE [dbo].[Kullanicilar] ALTER COLUMN [Email] NVARCHAR(255) NOT NULL;
    ALTER TABLE [dbo].[Kullanicilar] ADD CONSTRAINT [UQ_Kullanicilar_Email] UNIQUE NONCLUSTERED ([Email]);
END
GO

IF COL_LENGTH('dbo.Kullanicilar', 'OnayKoduSuresi') IS NULL
    ALTER TABLE [dbo].[Kullanicilar] ADD [OnayKoduSuresi] DATETIME2(0) NULL;
IF COL_LENGTH('dbo.Kullanicilar', 'OnayKoduDenemeSayisi') IS NULL
    ALTER TABLE [dbo].[Kullanicilar] ADD [OnayKoduDenemeSayisi] INT NOT NULL CONSTRAINT [DF_Kullanicilar_OnayDeneme] DEFAULT ((0));
IF COL_LENGTH('dbo.Kullanicilar', 'SifreSifirlamaKodu') IS NULL
    ALTER TABLE [dbo].[Kullanicilar] ADD [SifreSifirlamaKodu] NVARCHAR(10) NULL;
IF COL_LENGTH('dbo.Kullanicilar', 'SifreSifirlamaSuresi') IS NULL
    ALTER TABLE [dbo].[Kullanicilar] ADD [SifreSifirlamaSuresi] DATETIME2(0) NULL;
IF COL_LENGTH('dbo.Kullanicilar', 'SifreSifirlamaDenemeSayisi') IS NULL
    ALTER TABLE [dbo].[Kullanicilar] ADD [SifreSifirlamaDenemeSayisi] INT NOT NULL CONSTRAINT [DF_Kullanicilar_SifreDeneme] DEFAULT ((0));
GO

-- 2. Parfum_Fiyatlari: 37 mükerrer (ParfumID, Hacim_ml) kaydını güvenle temizle & UNIQUE ekle
;WITH Ranked AS (
    SELECT
        SatisID,
        ParfumID,
        Hacim_ml,
        MIN(SatisID) OVER (PARTITION BY ParfumID, Hacim_ml) AS KeepSatisID
    FROM [dbo].[Parfum_Fiyatlari]
)
UPDATE sd
SET sd.SatisID = r.KeepSatisID
FROM [dbo].[Siparis_Detay] sd
INNER JOIN Ranked r ON sd.SatisID = r.SatisID
WHERE r.SatisID <> r.KeepSatisID;

;WITH Ranked AS (
    SELECT
        SatisID,
        ROW_NUMBER() OVER (PARTITION BY ParfumID, Hacim_ml ORDER BY SatisID ASC) AS rn
    FROM [dbo].[Parfum_Fiyatlari]
)
DELETE FROM [dbo].[Parfum_Fiyatlari]
WHERE SatisID IN (SELECT SatisID FROM Ranked WHERE rn > 1);
GO

-- Eksik ParfumID=8 (Frederic Malle - Portrait of a Lady) hacim fiyatlarını tamamla
IF EXISTS (SELECT 1 FROM [dbo].[Parfumler] WHERE ParfumID = 8)
BEGIN
    DECLARE @p8 DECIMAL(10, 2);
    SELECT @p8 = Bir_ml_Maliyeti FROM [dbo].[Parfumler] WHERE ParfumID = 8;

    IF NOT EXISTS (SELECT 1 FROM [dbo].[Parfum_Fiyatlari] WHERE ParfumID = 8 AND Hacim_ml = 2)
        INSERT INTO [dbo].[Parfum_Fiyatlari] (ParfumID, Hacim_ml, SatisFiyati) VALUES (8, 2, ROUND(@p8 * 2, 2));
    IF NOT EXISTS (SELECT 1 FROM [dbo].[Parfum_Fiyatlari] WHERE ParfumID = 8 AND Hacim_ml = 3)
        INSERT INTO [dbo].[Parfum_Fiyatlari] (ParfumID, Hacim_ml, SatisFiyati) VALUES (8, 3, ROUND(@p8 * 3, 2));
    IF NOT EXISTS (SELECT 1 FROM [dbo].[Parfum_Fiyatlari] WHERE ParfumID = 8 AND Hacim_ml = 5)
        INSERT INTO [dbo].[Parfum_Fiyatlari] (ParfumID, Hacim_ml, SatisFiyati) VALUES (8, 5, ROUND(@p8 * 5, 2));
    IF NOT EXISTS (SELECT 1 FROM [dbo].[Parfum_Fiyatlari] WHERE ParfumID = 8 AND Hacim_ml = 10)
        INSERT INTO [dbo].[Parfum_Fiyatlari] (ParfumID, Hacim_ml, SatisFiyati) VALUES (8, 10, ROUND(@p8 * 10, 2));
    IF NOT EXISTS (SELECT 1 FROM [dbo].[Parfum_Fiyatlari] WHERE ParfumID = 8 AND Hacim_ml = 15)
        INSERT INTO [dbo].[Parfum_Fiyatlari] (ParfumID, Hacim_ml, SatisFiyati) VALUES (8, 15, ROUND(@p8 * 15, 2));
    IF NOT EXISTS (SELECT 1 FROM [dbo].[Parfum_Fiyatlari] WHERE ParfumID = 8 AND Hacim_ml = 25)
        INSERT INTO [dbo].[Parfum_Fiyatlari] (ParfumID, Hacim_ml, SatisFiyati) VALUES (8, 25, ROUND(@p8 * 25, 2));
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Parfum_Fiyatlari_Parfum_Hacim' AND object_id = OBJECT_ID('dbo.Parfum_Fiyatlari'))
    ALTER TABLE [dbo].[Parfum_Fiyatlari] ADD CONSTRAINT [UQ_Parfum_Fiyatlari_Parfum_Hacim] UNIQUE NONCLUSTERED ([ParfumID], [Hacim_ml]);
GO

-- 3. Eksik FK, UNIQUE ve CHECK kısıtları
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Sifre_Degisim_Log_Kullanicilar')
BEGIN
    DELETE FROM [dbo].[Sifre_Degisim_Log]
    WHERE KullaniciID IS NULL OR KullaniciID NOT IN (SELECT KullaniciID FROM [dbo].[Kullanicilar]);
    ALTER TABLE [dbo].[Sifre_Degisim_Log] WITH CHECK ADD CONSTRAINT [FK_Sifre_Degisim_Log_Kullanicilar]
        FOREIGN KEY ([KullaniciID]) REFERENCES [dbo].[Kullanicilar]([KullaniciID]);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_StokBildirimleri_Kullanicilar')
BEGIN
    UPDATE [dbo].[StokBildirimleri] SET KullaniciID = NULL
    WHERE KullaniciID IS NOT NULL AND KullaniciID NOT IN (SELECT KullaniciID FROM [dbo].[Kullanicilar]);
    ALTER TABLE [dbo].[StokBildirimleri] WITH CHECK ADD CONSTRAINT [FK_StokBildirimleri_Kullanicilar]
        FOREIGN KEY ([KullaniciID]) REFERENCES [dbo].[Kullanicilar]([KullaniciID]);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Favoriler_Kullanici_Parfum' AND object_id = OBJECT_ID('dbo.Favoriler'))
BEGIN
    ;WITH DupFav AS (
        SELECT FavoriID, ROW_NUMBER() OVER (PARTITION BY KullaniciID, ParfumID ORDER BY FavoriID ASC) AS rn
        FROM [dbo].[Favoriler]
    )
    DELETE FROM [dbo].[Favoriler] WHERE FavoriID IN (SELECT FavoriID FROM DupFav WHERE rn > 1);
    ALTER TABLE [dbo].[Favoriler] ADD CONSTRAINT [UQ_Favoriler_Kullanici_Parfum] UNIQUE NONCLUSTERED ([KullaniciID], [ParfumID]);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Kargo_SiparisID' AND object_id = OBJECT_ID('dbo.Kargo'))
    ALTER TABLE [dbo].[Kargo] ADD CONSTRAINT [UQ_Kargo_SiparisID] UNIQUE NONCLUSTERED ([SiparisID]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Odeme_Detay_SiparisID' AND object_id = OBJECT_ID('dbo.Odeme_Detay'))
    ALTER TABLE [dbo].[Odeme_Detay] ADD CONSTRAINT [UQ_Odeme_Detay_SiparisID] UNIQUE NONCLUSTERED ([SiparisID]);
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Yorumlar_Puan')
    ALTER TABLE [dbo].[Yorumlar] WITH CHECK ADD CONSTRAINT [CK_Yorumlar_Puan] CHECK ([Puan] BETWEEN 1 AND 5);
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Siparis_Detay_Adet')
    ALTER TABLE [dbo].[Siparis_Detay] WITH CHECK ADD CONSTRAINT [CK_Siparis_Detay_Adet] CHECK ([Adet] > 0);
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Kuponlar_IndirimTipi')
    ALTER TABLE [dbo].[Kuponlar] WITH CHECK ADD CONSTRAINT [CK_Kuponlar_IndirimTipi] CHECK ([IndirimTipi] IN (N'Yuzde', N'Tutar'));
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Ambalaj_Stok_Limit')
    ALTER TABLE [dbo].[Ambalaj_Stok] WITH CHECK ADD CONSTRAINT [CK_Ambalaj_Stok_Limit] CHECK ([KalanStok] >= 0 AND [BirimMaliyeti] >= 0);
GO

-- 4. Eksik performans indeksleri
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Siparisler_KullaniciID_Tarih' AND object_id = OBJECT_ID('dbo.Siparisler'))
    CREATE NONCLUSTERED INDEX [IX_Siparisler_KullaniciID_Tarih] ON [dbo].[Siparisler] ([KullaniciID], [SiparisTarihi] DESC);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Siparis_Detay_SiparisID' AND object_id = OBJECT_ID('dbo.Siparis_Detay'))
    CREATE NONCLUSTERED INDEX [IX_Siparis_Detay_SiparisID] ON [dbo].[Siparis_Detay] ([SiparisID]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Yorumlar_ParfumID_Tarih' AND object_id = OBJECT_ID('dbo.Yorumlar'))
    CREATE NONCLUSTERED INDEX [IX_Yorumlar_ParfumID_Tarih] ON [dbo].[Yorumlar] ([ParfumID], [Tarih] DESC);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Adres_Tablosu_KullaniciID' AND object_id = OBJECT_ID('dbo.Adres_Tablosu'))
    CREATE NONCLUSTERED INDEX [IX_Adres_Tablosu_KullaniciID] ON [dbo].[Adres_Tablosu] ([KullaniciID]);
GO

-- 5. Siparis_Detay.SatisAnlikMaliyet = 0 olan satırları gerçek maliyetle doldur
UPDATE sd
SET sd.SatisAnlikMaliyet = ROUND(p.Bir_ml_Maliyeti * pf.Hacim_ml, 2)
FROM [dbo].[Siparis_Detay] sd
INNER JOIN [dbo].[Parfum_Fiyatlari] pf ON sd.SatisID = pf.SatisID
INNER JOIN [dbo].[Parfumler] p ON pf.ParfumID = p.ParfumID
WHERE sd.SatisAnlikMaliyet = 0;
GO

-- 6. fn_NetKarHesapla ve trg_Kullanicilar_SifreLog güncellemesi
CREATE OR ALTER FUNCTION [dbo].[fn_NetKarHesapla] (@SiparisID INT)
RETURNS DECIMAL(15, 2)
AS
BEGIN
    DECLARE @ToplamTutar  DECIMAL(15, 2);
    DECLARE @Komisyon     DECIMAL(15, 2);
    DECLARE @UrunMaliyeti DECIMAL(15, 2);
    DECLARE @KargoGideri  DECIMAL(15, 2);

    SELECT @ToplamTutar = ToplamTutar
    FROM [dbo].[Siparisler]
    WHERE SiparisID = @SiparisID
      AND SiparisDurumu NOT IN (N'İptal', N'İptal Edildi');

    IF @ToplamTutar IS NULL
        RETURN 0.00;

    SELECT @Komisyon = ISNULL(SUM(KomisyonKesinti), 0)
    FROM [dbo].[Odeme_Detay]
    WHERE SiparisID = @SiparisID;

    SELECT @UrunMaliyeti = ISNULL(SUM(SatisAnlikMaliyet * Adet), 0)
    FROM [dbo].[Siparis_Detay]
    WHERE SiparisID = @SiparisID;

    SET @KargoGideri = CASE WHEN @ToplamTutar > 0 THEN 45.83 ELSE 0.00 END;
    RETURN ROUND((@ToplamTutar / 1.20) - @UrunMaliyeti - @KargoGideri - @Komisyon, 2);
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
