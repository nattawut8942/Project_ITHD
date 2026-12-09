-- สิทธิ์รายบุคคล (phase 2): เพิ่มหรือถอนสิทธิ์จากบทบาทของผู้ใช้แต่ละคน
-- mode = 'grant' (เพิ่มให้) หรือ 'revoke' (ถอนออก) ถ้าไม่มีแถวในตารางนี้ = ใช้สิทธิ์ตามบทบาท
-- รันซ้ำได้ปลอดภัย (idempotent) ต้องรัน create_permission_matrix.sql ก่อน

IF OBJECT_ID(N'dbo.ithd_user_permissions', N'U') IS NULL
CREATE TABLE dbo.ithd_user_permissions (
    empCode     NVARCHAR(20)  NOT NULL,
    perm_code   NVARCHAR(100) NOT NULL REFERENCES dbo.ithd_permissions(code),
    mode        NVARCHAR(10)  NOT NULL CONSTRAINT CK_ithd_user_permissions_mode CHECK (mode IN (N'grant', N'revoke')),
    granted_by  NVARCHAR(20)  NULL,
    granted_at  DATETIME2     NOT NULL DEFAULT SYSDATETIME(),
    PRIMARY KEY (empCode, perm_code)
);
