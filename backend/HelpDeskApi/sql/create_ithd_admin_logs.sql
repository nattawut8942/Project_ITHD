-- ============================================================
-- ตารางบันทึกการกระทำของ admin (เปลี่ยนบทบาทผู้ใช้ และแก้ master data)
-- ต้องให้ DBA รันก่อนใช้งานหน้าประวัติ แท็บ "การกระทำของ admin"
-- รันซ้ำได้ (ตรวจว่ามีตารางแล้วก่อนสร้าง)
-- ============================================================
IF OBJECT_ID(N'dbo.ithd_admin_logs', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ithd_admin_logs (
        id              BIGINT IDENTITY(1,1) PRIMARY KEY,
        actor_empCode   NVARCHAR(20)   NULL,      -- ผู้ที่ทำการกระทำ
        actor_name      NVARCHAR(200)  NULL,
        action_type     NVARCHAR(50)   NOT NULL,  -- Role Changed, Master Created, Master Updated, Master Deleted, Master Reordered
        target          NVARCHAR(100)  NULL,      -- เป้าหมาย เช่น empCode หรือ ชื่อตาราง #id
        details         NVARCHAR(1000) NULL,
        created_at      DATETIME2      NOT NULL DEFAULT SYSDATETIME()
    );
    CREATE INDEX IX_ithd_admin_logs_created ON dbo.ithd_admin_logs (created_at DESC);
END
GO
