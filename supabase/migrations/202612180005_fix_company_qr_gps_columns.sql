-- DUFFY ERP hotfix: add missing company QR GPS columns.
-- Safe additive patch; preserves all existing records.
ALTER TABLE public.hr_company_attendance_qr
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS allowed_radius_m INTEGER NOT NULL DEFAULT 100;
