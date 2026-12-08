-- Safety checklist: each item now takes one of 3 answers instead of ticked/unticked.
--   'ok'     = OK
--   'not_ok' = ไม่ OK
--   'na'     = ไม่เกี่ยวข้อง
--   NULL     = not recorded (tickets closed before the checklist existed)
--
-- Converts the 3 BIT columns to NVARCHAR(10). Existing values are mapped:
--   1 -> 'ok', 0 -> 'not_ok'.
-- Safe to run more than once: each step only runs while the column is still BIT.
-- Run this AFTER migration_add_safety_check_columns.sql. backfill_safety_checks.sql
-- and rollback_backfill_safety_checks.sql assume BIT, so do not run them after this.

IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ithd_tickets') AND name = 'safety_plug_ok' AND system_type_id = TYPE_ID('bit'))
    ALTER TABLE dbo.ithd_tickets ALTER COLUMN safety_plug_ok NVARCHAR(10) NULL;
GO

IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ithd_tickets') AND name = 'safety_cable_ok' AND system_type_id = TYPE_ID('bit'))
    ALTER TABLE dbo.ithd_tickets ALTER COLUMN safety_cable_ok NVARCHAR(10) NULL;
GO

IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.ithd_tickets') AND name = 'safety_area_ok' AND system_type_id = TYPE_ID('bit'))
    ALTER TABLE dbo.ithd_tickets ALTER COLUMN safety_area_ok NVARCHAR(10) NULL;
GO

-- BIT -> NVARCHAR turns 1/0 into '1'/'0'; map them to the new answer values.
UPDATE dbo.ithd_tickets
SET safety_plug_ok  = CASE safety_plug_ok  WHEN '1' THEN 'ok' WHEN '0' THEN 'not_ok' ELSE safety_plug_ok  END,
    safety_cable_ok = CASE safety_cable_ok WHEN '1' THEN 'ok' WHEN '0' THEN 'not_ok' ELSE safety_cable_ok END,
    safety_area_ok  = CASE safety_area_ok  WHEN '1' THEN 'ok' WHEN '0' THEN 'not_ok' ELSE safety_area_ok  END
WHERE safety_plug_ok IN ('0', '1') OR safety_cable_ok IN ('0', '1') OR safety_area_ok IN ('0', '1');
GO
