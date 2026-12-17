-- เพิ่มคอลัมน์รหัสแผนก (DVCD) ใน dbo.ithd_users จาก Daikin AD API
-- เก็บไว้ก่อน ยังไม่ได้ใช้ในการแสดงผล
-- รันซ้ำได้ (ตรวจว่ามีคอลัมน์แล้วหรือยัง)
IF COL_LENGTH('dbo.ithd_users', 'dvcd') IS NULL
    ALTER TABLE dbo.ithd_users ADD dvcd NVARCHAR(20) NULL;
