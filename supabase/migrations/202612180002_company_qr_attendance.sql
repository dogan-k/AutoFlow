-- DUFFY ERP: company QR attendance for authenticated personnel.
-- Additive only: preserves all existing tables and records.

ALTER TABLE public.personnel
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS personnel_user_id_unique
  ON public.personnel(user_id)
  WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.hr_company_attendance_qr (
  id BIGSERIAL PRIMARY KEY,
  company_id BIGINT NOT NULL UNIQUE REFERENCES public.companies(id) ON DELETE RESTRICT,
  qr_token TEXT NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(32), 'hex'),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

ALTER TABLE public.hr_company_attendance_qr ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='hr_company_attendance_qr'
      AND policyname='hr_company_attendance_qr_admin_all'
  ) THEN
    CREATE POLICY hr_company_attendance_qr_admin_all
      ON public.hr_company_attendance_qr FOR ALL TO authenticated
      USING (EXISTS (
        SELECT 1 FROM public.user_profiles up
        WHERE up.id=auth.uid() AND up.role='admin'
      ))
      WITH CHECK (EXISTS (
        SELECT 1 FROM public.user_profiles up
        WHERE up.id=auth.uid() AND up.role='admin'
      ));
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE ON public.hr_company_attendance_qr TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.hr_company_attendance_qr_id_seq TO authenticated;

CREATE OR REPLACE FUNCTION public.hr_register_company_qr_punch(
  p_qr_token TEXT,
  p_action TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_person public.personnel%ROWTYPE;
  v_qr public.hr_company_attendance_qr%ROWTYPE;
  v_last public.hr_attendance_punches%ROWTYPE;
  v_assignment public.hr_shift_assignments%ROWTYPE;
  v_shift public.hr_shifts%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
  v_date DATE := (NOW() AT TIME ZONE 'Europe/Istanbul')::DATE;
  v_work_date DATE;
  v_action TEXT := UPPER(TRIM(COALESCE(p_action,'')));
  v_start TIMESTAMPTZ;
  v_end TIMESTAMPTZ;
  v_late_minutes INTEGER := 0;
  v_overtime_start TIMESTAMPTZ;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Giriş yapmanız gerekiyor.';
  END IF;
  IF v_action NOT IN ('IN','OUT') THEN
    RAISE EXCEPTION 'İşlem GİRİŞ veya ÇIKIŞ olmalıdır.';
  END IF;
  IF p_qr_token IS NULL OR LENGTH(TRIM(p_qr_token)) < 32 THEN
    RAISE EXCEPTION 'Geçersiz şirket QR kodu.';
  END IF;

  SELECT * INTO v_person
  FROM public.personnel
  WHERE user_id=auth.uid()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kullanıcı hesabınız henüz bir personel kaydıyla eşleştirilmemiş.';
  END IF;
  IF LOWER(COALESCE(v_person.status,'')) IN ('pasif','inactive') THEN
    RAISE EXCEPTION 'Personel kaydınız aktif değil.';
  END IF;

  SELECT * INTO v_qr
  FROM public.hr_company_attendance_qr
  WHERE qr_token=TRIM(p_qr_token) AND is_active=TRUE;
  IF NOT FOUND OR v_qr.company_id IS DISTINCT FROM v_person.company_id THEN
    RAISE EXCEPTION 'Bu QR kod personel kaydınızın bağlı olduğu şirkete ait değil.';
  END IF;

  SELECT * INTO v_last
  FROM public.hr_attendance_punches
  WHERE personnel_id=v_person.id
  ORDER BY scanned_at DESC,id DESC
  LIMIT 1;

  IF FOUND AND v_last.scanned_at > v_now - INTERVAL '5 seconds' THEN
    RAISE EXCEPTION 'İşleminiz az önce kaydedildi. Lütfen tekrar okutmayın.';
  END IF;

  IF v_action='IN' THEN
    IF FOUND AND v_last.event_type='IN' THEN
      RAISE EXCEPTION 'Henüz çıkış yapmadınız. Önce ÇIKIŞ işlemini tamamlayın.';
    END IF;
    v_work_date := v_date;
  ELSE
    IF NOT FOUND OR v_last.event_type <> 'IN' THEN
      RAISE EXCEPTION 'Açık bir giriş kaydınız bulunmuyor. Önce GİRİŞ yapmalısınız.';
    END IF;
    v_work_date := (v_last.scanned_at AT TIME ZONE 'Europe/Istanbul')::DATE;
  END IF;

  SELECT * INTO v_assignment
  FROM public.hr_shift_assignments a
  WHERE a.personnel_id=v_person.id
    AND a.start_date<=v_work_date
    AND (a.end_date IS NULL OR a.end_date>=v_work_date)
    AND EXTRACT(ISODOW FROM v_work_date)::INTEGER=ANY(a.weekdays)
  ORDER BY a.start_date DESC LIMIT 1;

  IF FOUND THEN
    SELECT * INTO v_shift FROM public.hr_shifts WHERE id=v_assignment.shift_id;
  END IF;

  IF v_shift.id IS NOT NULL THEN
    v_start := (v_work_date + v_shift.start_time) AT TIME ZONE 'Europe/Istanbul';
    v_end := (v_work_date + v_shift.end_time
      + CASE WHEN v_shift.is_overnight THEN INTERVAL '1 day' ELSE INTERVAL '0 day' END
    ) AT TIME ZONE 'Europe/Istanbul';
  END IF;

  IF v_action='IN' THEN
    IF v_start IS NOT NULL AND v_now > v_start + INTERVAL '15 minutes' THEN
      v_late_minutes := CEIL(EXTRACT(EPOCH FROM (v_now-v_start-INTERVAL '15 minutes'))/60.0)::INTEGER;
    END IF;

    INSERT INTO public.hr_attendance_punches(personnel_id,barcode_value,event_type,scanned_at,source,created_by)
    VALUES(v_person.id,v_qr.qr_token,'IN',v_now,'camera',auth.uid());

    INSERT INTO public.hr_attendance_records(personnel_id,work_date,shift_id,check_in,break_minutes,status,created_by,note)
    VALUES(v_person.id,v_work_date,v_shift.id,v_now,COALESCE(v_shift.break_minutes,0),
      CASE WHEN v_late_minutes>0 THEN 'late' ELSE 'present' END,auth.uid(),
      CASE WHEN v_late_minutes>0 THEN '15 dakika tolerans sonrası '||v_late_minutes||' dakika geç geldi.' ELSE NULL END)
    ON CONFLICT(personnel_id,work_date) DO UPDATE SET
      check_in=EXCLUDED.check_in,
      shift_id=COALESCE(EXCLUDED.shift_id,hr_attendance_records.shift_id),
      break_minutes=EXCLUDED.break_minutes,
      status=EXCLUDED.status,
      note=EXCLUDED.note,
      created_by=auth.uid(),
      updated_at=v_now;
  ELSE
    INSERT INTO public.hr_attendance_punches(personnel_id,barcode_value,event_type,scanned_at,source,created_by)
    VALUES(v_person.id,v_qr.qr_token,'OUT',v_now,'camera',auth.uid());

    UPDATE public.hr_attendance_records
    SET check_out=v_now,updated_at=v_now
    WHERE personnel_id=v_person.id AND work_date=v_work_date;

    IF v_end IS NOT NULL AND v_now>v_end THEN
      v_overtime_start := v_end;
      INSERT INTO public.hr_overtime_requests(personnel_id,work_date,start_time,end_time,reason,status)
      VALUES(v_person.id,v_work_date,v_overtime_start,v_now,'QR giriş/çıkış kaydından otomatik hesaplandı','pending');
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success',true,'personnel',v_person.full_name,'action',v_action,
    'scanned_at',v_now,'work_date',v_work_date,
    'late_minutes',v_late_minutes,
    'overtime_minutes',CASE WHEN v_action='OUT' AND v_end IS NOT NULL AND v_now>v_end
      THEN CEIL(EXTRACT(EPOCH FROM (v_now-v_end))/60.0)::INTEGER ELSE 0 END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.hr_register_company_qr_punch(TEXT,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hr_register_company_qr_punch(TEXT,TEXT) TO authenticated;
