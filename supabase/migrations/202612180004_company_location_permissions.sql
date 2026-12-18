-- DUFFY ERP: company GPS location management and delegated permissions.
-- Additive only; no existing records or tables are deleted.

CREATE TABLE IF NOT EXISTS public.hr_company_location_editors (
  id BIGSERIAL PRIMARY KEY,
  company_id BIGINT NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  granted_by UUID REFERENCES auth.users(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, user_id)
);

ALTER TABLE public.hr_company_location_editors ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='hr_company_location_editors'
      AND policyname='hr_company_location_editors_admin_all'
  ) THEN
    CREATE POLICY hr_company_location_editors_admin_all
    ON public.hr_company_location_editors FOR ALL TO authenticated
    USING (EXISTS (
      SELECT 1 FROM public.user_profiles up WHERE up.id=auth.uid() AND up.role='admin'
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM public.user_profiles up WHERE up.id=auth.uid() AND up.role='admin'
    ));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='hr_company_location_editors'
      AND policyname='hr_company_location_editors_read_own'
  ) THEN
    CREATE POLICY hr_company_location_editors_read_own
    ON public.hr_company_location_editors FOR SELECT TO authenticated
    USING (user_id=auth.uid() AND is_active=TRUE);
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE ON public.hr_company_location_editors TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.hr_company_location_editors_id_seq TO authenticated;

-- Ensure GPS columns exist even if the earlier geofence migration was not applied.
ALTER TABLE public.hr_company_attendance_qr
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS allowed_radius_m INTEGER NOT NULL DEFAULT 100;

CREATE OR REPLACE FUNCTION public.hr_get_manageable_company_locations()
RETURNS TABLE(company_id BIGINT, company_name TEXT, latitude DOUBLE PRECISION, longitude DOUBLE PRECISION, allowed_radius_m INTEGER)
LANGUAGE sql
SECURITY DEFINER
SET search_path=public
AS $$
  SELECT c.id, c.company_name::TEXT, q.latitude, q.longitude, COALESCE(q.allowed_radius_m,100)
  FROM public.companies c
  LEFT JOIN public.hr_company_attendance_qr q ON q.company_id=c.id
  WHERE EXISTS (SELECT 1 FROM public.user_profiles up WHERE up.id=auth.uid() AND up.role='admin')
     OR EXISTS (SELECT 1 FROM public.hr_company_location_editors e WHERE e.company_id=c.id AND e.user_id=auth.uid() AND e.is_active=TRUE)
  ORDER BY c.company_name;
$$;

CREATE OR REPLACE FUNCTION public.hr_set_company_location(
  p_company_id BIGINT,
  p_latitude DOUBLE PRECISION,
  p_longitude DOUBLE PRECISION,
  p_allowed_radius_m INTEGER DEFAULT 100
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE
  v_is_admin BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Giriş yapmanız gerekiyor.'; END IF;
  SELECT EXISTS(SELECT 1 FROM public.user_profiles WHERE id=auth.uid() AND role='admin') INTO v_is_admin;
  IF NOT v_is_admin AND NOT EXISTS (
    SELECT 1 FROM public.hr_company_location_editors
    WHERE company_id=p_company_id AND user_id=auth.uid() AND is_active=TRUE
  ) THEN
    RAISE EXCEPTION 'Bu şirketin konumunu düzenleme yetkiniz bulunmuyor.';
  END IF;
  IF p_latitude IS NULL OR p_latitude NOT BETWEEN -90 AND 90
     OR p_longitude IS NULL OR p_longitude NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'Geçerli enlem ve boylam girin.';
  END IF;
  IF p_allowed_radius_m IS NULL OR p_allowed_radius_m NOT BETWEEN 20 AND 1000 THEN
    RAISE EXCEPTION 'İzin verilen mesafe 20 ile 1000 metre arasında olmalıdır.';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.companies WHERE id=p_company_id) THEN
    RAISE EXCEPTION 'Şirket bulunamadı.';
  END IF;

  INSERT INTO public.hr_company_attendance_qr(company_id, latitude, longitude, allowed_radius_m, created_by)
  VALUES(p_company_id,p_latitude,p_longitude,p_allowed_radius_m,auth.uid())
  ON CONFLICT(company_id) DO UPDATE SET
    latitude=EXCLUDED.latitude,
    longitude=EXCLUDED.longitude,
    allowed_radius_m=EXCLUDED.allowed_radius_m;

  RETURN jsonb_build_object('success',true,'company_id',p_company_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.hr_grant_company_location_editor(
  p_company_id BIGINT,
  p_user_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_profiles WHERE id=auth.uid() AND role='admin') THEN
    RAISE EXCEPTION 'Bu işlem yalnızca admin tarafından yapılabilir.';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.companies WHERE id=p_company_id) THEN
    RAISE EXCEPTION 'Şirket bulunamadı.';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.user_profiles WHERE id=p_user_id) THEN
    RAISE EXCEPTION 'Kullanıcı bulunamadı.';
  END IF;
  INSERT INTO public.hr_company_location_editors(company_id,user_id,granted_by,is_active)
  VALUES(p_company_id,p_user_id,auth.uid(),TRUE)
  ON CONFLICT(company_id,user_id) DO UPDATE SET
    is_active=TRUE, granted_by=auth.uid();
END;
$$;

CREATE OR REPLACE FUNCTION public.hr_revoke_company_location_editor(
  p_company_id BIGINT,
  p_user_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.user_profiles WHERE id=auth.uid() AND role='admin') THEN
    RAISE EXCEPTION 'Bu işlem yalnızca admin tarafından yapılabilir.';
  END IF;
  UPDATE public.hr_company_location_editors
  SET is_active=FALSE
  WHERE company_id=p_company_id AND user_id=p_user_id AND is_active=TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.hr_get_manageable_company_locations() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.hr_set_company_location(BIGINT,DOUBLE PRECISION,DOUBLE PRECISION,INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.hr_grant_company_location_editor(BIGINT,UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.hr_revoke_company_location_editor(BIGINT,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hr_get_manageable_company_locations() TO authenticated;
GRANT EXECUTE ON FUNCTION public.hr_set_company_location(BIGINT,DOUBLE PRECISION,DOUBLE PRECISION,INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hr_grant_company_location_editor(BIGINT,UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hr_revoke_company_location_editor(BIGINT,UUID) TO authenticated;
