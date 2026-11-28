-- ============================================================================
-- KareKoku Faz 2 — Güvenli (Idempotent) Veritabanı Migration Scripti
-- Flakon_Batch, QR_Orijinallik, Odeme_Detay Idempotency, KuponKodu ve
-- SiparisDurumu standardizasyonunu mevcut veritabanına uygular.
-- ============================================================================

USE [Kare_Koku];
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

-- 1. Siparisler: KuponKodu sütunu ve standart SiparisDurumu normalizasyonu
IF COL_LENGTH('dbo.Siparisler', 'KuponKodu') IS NULL
    ALTER TABLE [dbo].[Siparisler] ADD [KuponKodu] NVARCHAR(50) NULL;
GO

UPDATE [dbo].[Siparisler] SET SiparisDurumu = N'Hazırlanıyor' WHERE SiparisDurumu = N'Onaylandı';
UPDATE [dbo].[Siparisler] SET SiparisDurumu = N'Kargolandı'   WHERE SiparisDurumu IN (N'Kargoda', N'Kargoya_Verildi');
UPDATE [dbo].[Siparisler] SET SiparisDurumu = N'İptal'        WHERE SiparisDurumu IN (N'İptal Edildi', N'Iptal');
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Siparisler_Durum')
    ALTER TABLE [dbo].[Siparisler] WITH CHECK ADD CONSTRAINT [CK_Siparisler_Durum]
        CHECK ([SiparisDurumu] IN (N'Ödeme Bekliyor', N'Yeni', N'Hazırlanıyor', N'Kargolandı', N'Teslim Edildi', N'İptal'));
GO

-- 2. Odeme_Detay: PayTR_IslemNo üzerinde UNIQUE (Idempotency) kısıtı
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Odeme_Detay_PayTR_IslemNo' AND object_id = OBJECT_ID('dbo.Odeme_Detay'))
BEGIN
    ;WITH DupPay AS (
        SELECT OdemeDetayID, PayTR_IslemNo, ROW_NUMBER() OVER (PARTITION BY PayTR_IslemNo ORDER BY OdemeDetayID ASC) AS rn
        FROM [dbo].[Odeme_Detay]
    )
    UPDATE od
    SET od.PayTR_IslemNo = od.PayTR_IslemNo + N'-' + CAST(od.OdemeDetayID AS NVARCHAR(10))
    FROM [dbo].[Odeme_Detay] od
    INNER JOIN DupPay d ON od.OdemeDetayID = d.OdemeDetayID
    WHERE d.rn > 1;

    ALTER TABLE [dbo].[Odeme_Detay] ADD CONSTRAINT [UQ_Odeme_Detay_PayTR_IslemNo] UNIQUE NONCLUSTERED ([PayTR_IslemNo] ASC);
END
GO

-- 3. Flakon_Batch tablosu
IF OBJECT_ID('dbo.Flakon_Batch', 'U') IS NULL
BEGIN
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

    CREATE NONCLUSTERED INDEX [IX_Flakon_Batch_ParfumID_Aktif] ON [dbo].[Flakon_Batch] ([ParfumID], [AktifMi]);
END
GO

-- 4. QR_Orijinallik tablosu
IF OBJECT_ID('dbo.QR_Orijinallik', 'U') IS NULL
BEGIN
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

    CREATE NONCLUSTERED INDEX [IX_QR_Orijinallik_SiparisDetayID] ON [dbo].[QR_Orijinallik] ([SiparisDetayID]);
    CREATE NONCLUSTERED INDEX [IX_QR_Orijinallik_BatchID]        ON [dbo].[QR_Orijinallik] ([BatchID]);
END
GO

-- 5. Her parfüm için başlangıç Flakon_Batch kaydı (eksik olanlara)
INSERT INTO [dbo].[Flakon_Batch] (ParfumID, BatchKodu, TedarikciID, TedarikTarihi, OrijinallikNotu, AktifMi)
SELECT
    p.ParfumID,
    N'KK-2026-B' + RIGHT(N'000' + CAST(p.ParfumID AS NVARCHAR(10)), 3),
    CASE WHEN p.KategoriID = 1 THEN 15 ELSE 14 END,
    CAST('2026-04-15' AS DATE),
    CASE
        WHEN p.KategoriID = 1 THEN N'Avrupa B2B Tax-Free Faturalı Orijinal Niş Flakon — Steril Peristaltik Dolum'
        ELSE N'Avrupa Yetkili Distribütör Faturalı Orijinal Flakon — Steril Peristaltik Dolum'
    END,
    1
FROM [dbo].[Parfumler] p
WHERE NOT EXISTS (
    SELECT 1 FROM [dbo].[Flakon_Batch] fb WHERE fb.ParfumID = p.ParfumID AND fb.AktifMi = 1
);
GO

-- 6. Mevcut son 15 sipariş detayı için örnek QR_Orijinallik kayıtları (tablo boşsa başlangıç verisi olarak)
IF NOT EXISTS (SELECT 1 FROM [dbo].[QR_Orijinallik])
BEGIN
    INSERT INTO [dbo].[QR_Orijinallik] (Token, SiparisDetayID, BatchID, DolumTarihi, TaramaSayisi)
    SELECT TOP 15
        LOWER(CONVERT(NVARCHAR(32), HASHBYTES('MD5', CONCAT('KAREKOKU-PHASE2-', sd.SiparisDetayID, '-', pf.ParfumID)), 2)),
        sd.SiparisDetayID,
        fb.BatchID,
        s.SiparisTarihi,
        0
    FROM [dbo].[Siparis_Detay] sd
    INNER JOIN [dbo].[Siparisler] s ON sd.SiparisID = s.SiparisID
    INNER JOIN [dbo].[Parfum_Fiyatlari] pf ON sd.SatisID = pf.SatisID
    INNER JOIN [dbo].[Flakon_Batch] fb ON fb.ParfumID = pf.ParfumID AND fb.AktifMi = 1
    WHERE s.SiparisDurumu NOT IN (N'İptal', N'Ödeme Bekliyor')
    ORDER BY sd.SiparisDetayID DESC;
END
GO

-- 7. fn_NetKarHesapla güncellemesi ('Ödeme Bekliyor' hariç)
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
      AND SiparisDurumu NOT IN (N'Ödeme Bekliyor', N'İptal', N'İptal Edildi');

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


-- 8. Eski Siparis_Detay stok düşme triggerlarını temizle (çift stok düşümü ve ödeme öncesi stok kaybını önler)
DECLARE @trgName SYSNAME;
DECLARE trg_cur CURSOR LOCAL FAST_FORWARD FOR
    SELECT name FROM sys.triggers WHERE parent_id = OBJECT_ID('dbo.Siparis_Detay');
OPEN trg_cur;
FETCH NEXT FROM trg_cur INTO @trgName;
WHILE @@FETCH_STATUS = 0
BEGIN
    EXEC('DROP TRIGGER [dbo].[' + @trgName + ']');
    FETCH NEXT FROM trg_cur INTO @trgName;
END
CLOSE trg_cur;
DEALLOCATE trg_cur;
GO

-- 9. vw_KritikStok görünümünü güncel şema ile hizala
CREATE OR ALTER VIEW [dbo].[vw_KritikStok] AS
SELECT
    ParfumID,
    Marka,
    Ad,
    Kalan_Stok_ml
FROM [dbo].[Parfumler]
WHERE Kalan_Stok_ml < 50;
GO
