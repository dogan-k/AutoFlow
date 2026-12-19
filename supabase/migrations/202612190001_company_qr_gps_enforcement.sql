-- Company QR attendance: expose QR credentials only to location managers and enforce geofencing.
CREATE OR REPLACE FUNCTION public.hr_get_manageable_company_qrs()
RETURNS TABLE(company_id BIGINT, company_name TEXT, qr_token TEXT, is_active BOOLEAN, latitude DOUBLE PRECISION, longitude DOUBLE PRECISION, allowed_radius_m INTEGER)
LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  SELECT c.id, c.company_name::TEXT, q.qr_token, COALESCE(q.is_active,FALSE),
         q.latitude, q.longitude, COALESCE(q.allowed_radius_m,100)
  FROM public.companies c
  LEFT JOIN public.hr_company_attendance_qr q ON q.company_id=c.id
  WHERE EXISTS (SELECT 1 FROM public.user_profiles up WHERE up.id=auth.uid() AND up.role='admin')
     OR EXISTS (SELECT 1 FROM public.hr_company_location_editors e WHERE e.company_id=c.id AND e.user_id=auth.uid() AND e.is_active=TRUE)
  ORDER BY c.company_name;
$$;

-- Device location and accuracy are mandatory; action is derived on the server.
CREATE OR REPLACE FUNCTION public.hr_register_company_qr_punch(
  p_qr_token TEXT,
  p_latitude DOUBLE PRECISION,
  p_longitude DOUBLE PRECISION,
  p_accuracy_m DOUBLE PRECISION
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  v_qr public.hr_company_attendance_qr%ROWTYPE;
  v_person public.personnel%ROWTYPE;
  v_last public.hr_attendance_punches%ROWTYPE;
  v_distance DOUBLE PRECISION;
  v_action TEXT;
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Giriş yapmanız gerekiyor.'; END IF;
  IF p_qr_token IS NULL OR LENGTH(TRIM(p_qr_token)) < 32 THEN
    RAISE EXCEPTION 'Geçersiz şirket QR kodu.';
  END IF;
  IF p_latitude IS NULL OR p_latitude NOT BETWEEN -90 AND 90
     OR p_longitude IS NULL OR p_longitude NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'GPS konumu alınamadı. Konum iznini açıp tekrar deneyin.';
  END IF;
  IF p_accuracy_m IS NULL OR p_accuracy_m < 0 OR p_accuracy_m > 100 THEN
    RAISE EXCEPTION 'GPS doğruluğu yetersiz (en fazla 100 metre). Daha açık bir alanda tekrar deneyin.';
  END IF;

  SELECT * INTO v_person FROM public.personnel WHERE user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kullanıcı hesabınız personel kaydıyla eşleştirilmemiş.'; END IF;
  IF LOWER(COALESCE(v_person.status,'')) IN ('pasif','inactive') THEN
    RAISE EXCEPTION 'Personel kaydınız aktif değil.';
  END IF;

  SELECT * INTO v_qr FROM public.hr_company_attendance_qr
  WHERE qr_token=TRIM(p_qr_token) AND is_active=TRUE;
  IF NOT FOUND OR v_qr.company_id IS DISTINCT FROM v_person.company_id THEN
    RAISE EXCEPTION 'Bu QR kod personel kaydınızın bağlı olduğu şirkete ait değil.';
  END IF;
  IF v_qr.latitude IS NULL OR v_qr.longitude IS NULL THEN
    RAISE EXCEPTION 'Şirket GPS konumu tanımlanmamış. Puantaj kaydedilemez.';
  END IF;

  v_distance := 6371000 * 2 * ASIN(SQRT(
    POWER(SIN(RADIANS(p_latitude-v_qr.latitude)/2),2) +
    COS(RADIANS(v_qr.latitude))*COS(RADIANS(p_latitude))*
    POWER(SIN(RADIANS(p_longitude-v_qr.longitude)/2),2)
  ));
  IF v_distance > COALESCE(v_qr.allowed_radius_m,100) THEN
    RAISE EXCEPTION 'Şirket alanı dışındasınız. Mesafe: % m; izin verilen: % m.',
      ROUND(v_distance)::INTEGER, COALESCE(v_qr.allowed_radius_m,100);
  END IF;

  SELECT * INTO v_last FROM public.hr_attendance_punches
  WHERE personnel_id=v_person.id ORDER BY scanned_at DESC,id DESC LIMIT 1;
  v_action := CASE WHEN FOUND AND v_last.event_type='IN' THEN 'OUT' ELSE 'IN' END;

  v_result := public.hr_register_company_qr_punch(
    TRIM(p_qr_token),v_action,p_latitude,p_longitude,p_accuracy_m
  );
  RETURN v_result || jsonb_build_object('action',v_action,'distance_m',ROUND(v_distance)::INTEGER);
END;
$$;

REVOKE ALL ON FUNCTION public.hr_get_manageable_company_qrs() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hr_get_manageable_company_qrs() TO authenticated;
REVOKE ALL ON FUNCTION public.hr_register_company_qr_punch(TEXT,TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hr_register_company_qr_punch(TEXT,DOUBLE PRECISION,DOUBLE PRECISION) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hr_register_company_qr_punch(TEXT,DOUBLE PRECISION,DOUBLE PRECISION,DOUBLE PRECISION) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hr_register_company_qr_punch(TEXT,DOUBLE PRECISION,DOUBLE PRECISION,DOUBLE PRECISION) TO authenticated;
