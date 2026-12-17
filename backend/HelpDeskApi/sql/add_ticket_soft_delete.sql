-- เพิ่มการลบแบบ soft delete ให้ตารางเคส (ไม่ลบแถวจริง แค่ตั้ง deleted_at)
-- ปลอดภัยรันซ้ำได้: ตรวจก่อนเพิ่มคอลัมน์
-- ต้องรันก่อน deploy backend ที่มีโค้ด deleted_at (ไม่งั้นทุก query ของเคสจะ error)

IF COL_LENGTH('dbo.ithd_tickets', 'deleted_at') IS NULL
    ALTER TABLE dbo.ithd_tickets ADD deleted_at DATETIME2 NULL;

IF COL_LENGTH('dbo.ithd_tickets', 'deleted_by') IS NULL
    ALTER TABLE dbo.ithd_tickets ADD deleted_by NVARCHAR(20) NULL;

-- ช่วยให้การค้นหาเคสที่ยังไม่ถูกลบเร็วขึ้น
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_ithd_tickets_deleted_at' AND object_id = OBJECT_ID('dbo.ithd_tickets'))
    CREATE INDEX IX_ithd_tickets_deleted_at ON dbo.ithd_tickets (deleted_at) WHERE deleted_at IS NOT NULL;

-- ตรวจผล: ควรได้ 2 แถว
SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE
FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_NAME = 'ithd_tickets' AND COLUMN_NAME IN ('deleted_at', 'deleted_by');
