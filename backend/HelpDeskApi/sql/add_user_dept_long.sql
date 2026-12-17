-- เพิ่มคอลัมน์ชื่อแผนก (DEPT_Long) ใน dbo.ithd_users
-- ใช้แสดงชื่อแผนกแทนรหัส Cost Center ในหน้า Report
-- รันซ้ำได้ (ตรวจว่ามีคอลัมน์แล้วหรือยัง)
IF COL_LENGTH('dbo.ithd_users', 'dept_long') IS NULL
    ALTER TABLE dbo.ithd_users ADD dept_long NVARCHAR(200) NULL;
