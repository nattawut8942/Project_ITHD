-- ระบบจัดการสิทธิ์แบบแยกฟังก์ชัน (phase 1): ตารางสิทธิ์ (catalog) และสิทธิ์ของแต่ละบทบาท
-- บทบาทยังคงเป็น 3 ค่าเดิม (admin, it_staff, user) ที่กำหนดใน AccessRules
-- รันซ้ำได้ปลอดภัย (idempotent) ต้องรันบนฐานข้อมูลก่อนใช้หน้า "จัดการสิทธิ์"
-- ค่าเริ่มต้นที่ seed ให้ตรงกับ AccessRules.DefaultPermissionsFor ในโค้ด

-- 1) ตารางสิทธิ์ทั้งหมดในระบบ (catalog)
IF OBJECT_ID(N'dbo.ithd_permissions', N'U') IS NULL
CREATE TABLE dbo.ithd_permissions (
    code        NVARCHAR(100) NOT NULL PRIMARY KEY,   -- เช่น 'master.create'
    module      NVARCHAR(50)  NOT NULL,               -- กลุ่มหน้า เช่น 'master', 'users'
    action_name NVARCHAR(50)  NOT NULL,               -- การกระทำ เช่น 'create', 'edit'
    name_th     NVARCHAR(200) NOT NULL,               -- คำอธิบายภาษาไทยที่แสดงบนหน้าเว็บ
    sort_order  INT           NOT NULL DEFAULT 0
);

-- 2) สิทธิ์ที่ให้กับแต่ละบทบาท
IF OBJECT_ID(N'dbo.ithd_role_permissions', N'U') IS NULL
CREATE TABLE dbo.ithd_role_permissions (
    role_code  NVARCHAR(20)  NOT NULL,                -- 'admin' | 'it_staff' | 'user'
    perm_code  NVARCHAR(100) NOT NULL REFERENCES dbo.ithd_permissions(code),
    granted_by NVARCHAR(20)  NULL,                    -- รหัสพนักงานของผู้ที่ให้สิทธิ์ล่าสุด
    granted_at DATETIME2     NOT NULL DEFAULT SYSDATETIME(),
    PRIMARY KEY (role_code, perm_code)
);

-- 3) catalog ของสิทธิ์ (MERGE เพื่อให้รันซ้ำได้และอัปเดตชื่อได้)
MERGE dbo.ithd_permissions AS t
USING (VALUES
    ('master.view',    'master', 'view',   N'ดูหน้า Master Data',                                   10),
    ('master.create',  'master', 'create', N'เพิ่มรายการใน Master Data',                            11),
    ('master.edit',    'master', 'edit',   N'แก้ไขรายการ / เรียงลำดับ / เปิด-ปิดใช้งาน',             12),
    ('master.delete',  'master', 'delete', N'ลบรายการใน Master Data',                               13),
    ('users.view',     'users',  'view',   N'ดูหน้าจัดการผู้ใช้',                                   20),
    ('users.role',     'users',  'role',   N'เปลี่ยนบทบาทของผู้ใช้',                                21),
    ('roles.manage',   'roles',  'manage', N'จัดการสิทธิ์ของแต่ละบทบาท (หน้านี้)',                   30),
    ('logs.view',      'logs',   'view',   N'ดูประวัติการเข้าสู่ระบบและประวัติการดำเนินการ',         40),
    ('tickets.manage', 'tickets','manage', N'รับเคส มอบหมาย และปิดเคส',                             50),
    ('tickets.correct','tickets','correct',N'แก้ไขประเภทปัญหาของเคสที่ปิดแล้ว',                      51)
) AS s (code, module, action_name, name_th, sort_order)
ON t.code = s.code
WHEN MATCHED THEN
    UPDATE SET module = s.module, action_name = s.action_name, name_th = s.name_th, sort_order = s.sort_order
WHEN NOT MATCHED THEN
    INSERT (code, module, action_name, name_th, sort_order)
    VALUES (s.code, s.module, s.action_name, s.name_th, s.sort_order);

-- 4) ย้ายรหัสเดิมไปเป็นรหัสแยกฟังก์ชัน (ทำเฉพาะถ้ายังมีรหัสเดิมค้างอยู่)
--    master.edit เดิม = ทำได้ทุกอย่างใน Master Data -> ให้ครบ view/create/edit/delete
IF EXISTS (SELECT 1 FROM dbo.ithd_role_permissions WHERE perm_code = 'master.edit')
BEGIN
    INSERT INTO dbo.ithd_role_permissions (role_code, perm_code)
    SELECT DISTINCT r.role_code, p.code
    FROM dbo.ithd_role_permissions r
    CROSS JOIN (VALUES ('master.view'), ('master.create'), ('master.delete')) AS p(code)
    WHERE r.perm_code = 'master.edit'
      AND NOT EXISTS (SELECT 1 FROM dbo.ithd_role_permissions x WHERE x.role_code = r.role_code AND x.perm_code = p.code);
END

--    users.manage เดิม = ดูและเปลี่ยนบทบาทได้ และจัดการสิทธิ์ได้ -> แตกเป็น 3 รหัส
IF EXISTS (SELECT 1 FROM dbo.ithd_role_permissions WHERE perm_code = 'users.manage')
BEGIN
    INSERT INTO dbo.ithd_role_permissions (role_code, perm_code)
    SELECT DISTINCT r.role_code, p.code
    FROM dbo.ithd_role_permissions r
    CROSS JOIN (VALUES ('users.view'), ('users.role'), ('roles.manage')) AS p(code)
    WHERE r.perm_code = 'users.manage'
      AND NOT EXISTS (SELECT 1 FROM dbo.ithd_role_permissions x WHERE x.role_code = r.role_code AND x.perm_code = p.code);
END

-- ลบรหัส users.manage ออกจากสิทธิ์ของบทบาทก่อน (master.edit ยังเป็นรหัสที่ใช้อยู่ จึงไม่ลบ)
DELETE FROM dbo.ithd_role_permissions WHERE perm_code = 'users.manage';

-- 5) ค่าเริ่มต้นของบทบาท (ใส่เฉพาะถ้าบทบาทนั้นยังไม่มีสิทธิ์ในตาราง ไม่ทับค่าที่แก้จากหน้าเว็บ)
IF NOT EXISTS (SELECT 1 FROM dbo.ithd_role_permissions WHERE role_code = 'admin')
    INSERT INTO dbo.ithd_role_permissions (role_code, perm_code, granted_by)
    SELECT 'admin', code, 'SYSTEM' FROM dbo.ithd_permissions;

IF NOT EXISTS (SELECT 1 FROM dbo.ithd_role_permissions WHERE role_code = 'it_staff')
    INSERT INTO dbo.ithd_role_permissions (role_code, perm_code, granted_by)
    VALUES ('it_staff', 'tickets.manage', 'SYSTEM');

-- 6) ลบรหัส users.manage ออกจาก catalog (แทนที่ด้วย users.view / users.role / roles.manage แล้ว)
DELETE FROM dbo.ithd_permissions WHERE code = 'users.manage';
