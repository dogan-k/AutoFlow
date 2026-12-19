-- Company QR attendance: enforce GPS server-side and expose QR credentials only to location managers.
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

-- The public-facing punch endpoint accepts only token + device location.
-- Action is inferred from the last server-side punch, never from the browser.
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
  v_action TEXT;
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Giriş yapmanız gerekiyor.'; END IF;
  IF p_latitude IS NULL OR p_latitude NOT BETWEEN -90 AND 90
     OR p_longitude IS NULL OR p_longitude NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'GPS konumu alınamadı. Konum iznini açıp tekrar deneyin.';
  END IF;
  IF p_accuracy_m IS NULL OR p_accuracy_m < 0 OR p_accuracy_m > 100 THEN
    RAISE EXCEPTION 'GPS doğruluğu yeterli değil (en fazla 100 metre). Daha açık bir alanda tekrar deneyin.';
  END IF;

  SELECT * INTO v_last FROM public.hr_attendance_punches
  WHERE personnel_id=v_person.id ORDER BY scanned_at DESC,id DESC LIMIT 1;
  v_action := CASE WHEN FOUND AND v_last.event_type='IN' THEN 'OUT' ELSE 'IN' END;

  v_result := public.hr_register_company_qr_punch(TRIM(p_qr_token),v_action,p_latitude,p_longitude,p_accuracy_m);
  RETURN v_result || jsonb_build_object('action',v_action);
END;
$$;

REVOKE ALL ON FUNCTION public.hr_get_manageable_company_qrs() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hr_get_manageable_company_qrs() TO authenticated;
REVOKE ALL ON FUNCTION public.hr_register_company_qr_punch(TEXT,TEXT) FROM PUBLIC, authenticated;
REVOKE ALL ON FUNCTION public.hr_register_company_qr_punch(TEXT,DOUBLE PRECISION,DOUBLE PRECISION,DOUBLE PRECISION) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hr_register_company_qr_punch(TEXT,DOUBLE PRECISION,DOUBLE PRECISION,DOUBLE PRECISION) TO authenticated;
