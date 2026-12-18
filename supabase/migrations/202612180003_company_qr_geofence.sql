-- DUFFY ERP: GPS geofence validation for company QR attendance.
-- Additive migration only. Existing personnel and attendance data are preserved.

ALTER TABLE public.hr_company_attendance_qr
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS allowed_radius_m INTEGER NOT NULL DEFAULT 100;

ALTER TABLE public.hr_company_attendance_qr
  DROP CONSTRAINT IF EXISTS hr_company_attendance_qr_latitude_range,
  ADD CONSTRAINT hr_company_attendance_qr_latitude_range
    CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  DROP CONSTRAINT IF EXISTS hr_company_attendance_qr_longitude_range,
  ADD CONSTRAINT hr_company_attendance_qr_longitude_range
    CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  DROP CONSTRAINT IF EXISTS hr_company_attendance_qr_radius_range,
  ADD CONSTRAINT hr_company_attendance_qr_radius_range
    CHECK (allowed_radius_m BETWEEN 20 AND 1000);

ALTER TABLE public.hr_attendance_punches
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS location_accuracy_m DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS distance_from_company_m DOUBLE PRECISION;

-- Disable the earlier location-free RPC so clients cannot bypass geofence validation.
REVOKE ALL ON FUNCTION public.hr_register_company_qr_punch(TEXT,TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.hr_register_company_qr_punch(TEXT,TEXT) FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.hr_register_company_qr_punch(
  p_qr_token TEXT,
  p_action TEXT,
  p_latitude DOUBLE PRECISION,
  p_longitude DOUBLE PRECISION,
  p_accuracy_m DOUBLE PRECISION
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_qr public.hr_company_attendance_qr%ROWTYPE;
  v_distance DOUBLE PRECISION;
  v_result JSONB;
  v_punch_id BIGINT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Giriş yapmanız gerekiyor.';
  END IF;

  IF p_latitude IS NULL OR p_longitude IS NULL
     OR p_latitude NOT BETWEEN -90 AND 90
     OR p_longitude NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'Telefon konumu alınamadı. Konum iznini açıp tekrar deneyin.';
  END IF;

  IF p_accuracy_m IS NULL OR p_accuracy_m < 0 OR p_accuracy_m > 100 THEN
    RAISE EXCEPTION 'Konum doğruluğu yeterli değil. Daha açık bir alanda tekrar deneyin.';
  END IF;

  SELECT * INTO v_qr
  FROM public.hr_company_attendance_qr
  WHERE qr_token = TRIM(p_qr_token) AND is_active = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Geçersiz veya pasif şirket QR kodu.';
  END IF;

  IF v_qr.latitude IS NULL OR v_qr.longitude IS NULL THEN
    RAISE EXCEPTION 'Bu şirket için konum henüz tanımlanmamış. İnsan Kaynakları ile görüşün.';
  END IF;

  -- Haversine distance in meters.
  v_distance := 6371000 * 2 * ASIN(SQRT(
    POWER(SIN(RADIANS(p_latitude - v_qr.latitude) / 2), 2) +
    COS(RADIANS(v_qr.latitude)) * COS(RADIANS(p_latitude)) *
    POWER(SIN(RADIANS(p_longitude - v_qr.longitude) / 2), 2)
  ));

  IF v_distance > v_qr.allowed_radius_m THEN
    RAISE EXCEPTION 'Şirket alanı dışındasınız. Şirket QR kodu yalnızca belirlenen konum içinde okutulabilir. Mesafe: yaklaşık % metre.',
      ROUND(v_distance)::INTEGER;
  END IF;

  -- Execute the existing, server-side identity/company/IN-OUT/late/overtime logic.
  v_result := public.hr_register_company_qr_punch(p_qr_token, p_action);

  SELECT id INTO v_punch_id
  FROM public.hr_attendance_punches
  WHERE created_by = auth.uid()
  ORDER BY scanned_at DESC, id DESC
  LIMIT 1;

  IF v_punch_id IS NOT NULL THEN
    UPDATE public.hr_attendance_punches
    SET latitude = p_latitude,
        longitude = p_longitude,
        location_accuracy_m = p_accuracy_m,
        distance_from_company_m = ROUND(v_distance)::INTEGER
    WHERE id = v_punch_id;
  END IF;

  RETURN v_result || jsonb_build_object(
    'distance_from_company_m', ROUND(v_distance)::INTEGER,
    'allowed_radius_m', v_qr.allowed_radius_m,
    'location_verified', TRUE
  );
END;
$$;

REVOKE ALL ON FUNCTION public.hr_register_company_qr_punch(TEXT,TEXT,DOUBLE PRECISION,DOUBLE PRECISION,DOUBLE PRECISION) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hr_register_company_qr_punch(TEXT,TEXT,DOUBLE PRECISION,DOUBLE PRECISION,DOUBLE PRECISION) TO authenticated;
