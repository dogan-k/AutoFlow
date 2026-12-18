-- DUFFY ERP - Barcode attendance extension
-- Additive and non-destructive: does not drop tables or existing data.
-- Safe to keep as the canonical migration after the SQL was applied manually.

CREATE TABLE IF NOT EXISTS public.hr_personnel_barcodes (
    id BIGSERIAL PRIMARY KEY,
    personnel_id BIGINT NOT NULL UNIQUE
        REFERENCES public.personnel(id) ON DELETE RESTRICT,
    barcode_value TEXT NOT NULL UNIQUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id)
);

CREATE TABLE IF NOT EXISTS public.hr_attendance_punches (
    id BIGSERIAL PRIMARY KEY,
    personnel_id BIGINT NOT NULL
        REFERENCES public.personnel(id) ON DELETE RESTRICT,
    barcode_value TEXT NOT NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('IN', 'OUT')),
    scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    source TEXT NOT NULL DEFAULT 'usb'
        CHECK (source IN ('usb', 'camera')),
    created_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS hr_attendance_punches_person_time_idx
    ON public.hr_attendance_punches(personnel_id, scanned_at DESC);

ALTER TABLE public.hr_personnel_barcodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_attendance_punches ENABLE ROW LEVEL SECURITY;

-- Create policies only when absent; never drop existing policies.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'hr_personnel_barcodes'
          AND policyname = 'hr_personnel_barcodes_admin_access'
    ) THEN
        CREATE POLICY hr_personnel_barcodes_admin_access
        ON public.hr_personnel_barcodes
        FOR ALL TO authenticated
        USING (
            EXISTS (
                SELECT 1 FROM public.user_profiles up
                WHERE up.id = auth.uid() AND up.role = 'admin'
            )
        )
        WITH CHECK (
            EXISTS (
                SELECT 1 FROM public.user_profiles up
                WHERE up.id = auth.uid() AND up.role = 'admin'
            )
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'hr_attendance_punches'
          AND policyname = 'hr_attendance_punches_admin_read'
    ) THEN
        CREATE POLICY hr_attendance_punches_admin_read
        ON public.hr_attendance_punches
        FOR SELECT TO authenticated
        USING (
            EXISTS (
                SELECT 1 FROM public.user_profiles up
                WHERE up.id = auth.uid() AND up.role = 'admin'
            )
        );
    END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE
    ON public.hr_personnel_barcodes TO authenticated;
GRANT SELECT
    ON public.hr_attendance_punches TO authenticated;
GRANT USAGE, SELECT
    ON SEQUENCE public.hr_personnel_barcodes_id_seq TO authenticated;

CREATE OR REPLACE FUNCTION public.hr_register_barcode_punch(
    p_barcode TEXT,
    p_source TEXT DEFAULT 'usb'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_person public.personnel%ROWTYPE;
    v_barcode public.hr_personnel_barcodes%ROWTYPE;
    v_last public.hr_attendance_punches%ROWTYPE;
    v_assignment public.hr_shift_assignments%ROWTYPE;
    v_shift public.hr_shifts%ROWTYPE;
    v_now TIMESTAMPTZ := NOW();
    v_local_date DATE := (NOW() AT TIME ZONE 'Europe/Istanbul')::DATE;
    v_work_date DATE;
    v_type TEXT;
    v_source TEXT;
    v_start TIMESTAMPTZ;
    v_scheduled_end TIMESTAMPTZ;
    v_break INTEGER := 0;
BEGIN
    IF auth.uid() IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.user_profiles up
        WHERE up.id = auth.uid() AND up.role = 'admin'
    ) THEN
        RAISE EXCEPTION 'Bu işlem için yönetici yetkisi gereklidir.';
    END IF;

    v_source := COALESCE(p_source, 'usb');
    IF v_source NOT IN ('usb', 'camera') THEN
        RAISE EXCEPTION 'Geçersiz okuyucu türü.';
    END IF;

    IF p_barcode IS NULL OR LENGTH(TRIM(p_barcode)) = 0 THEN
        RAISE EXCEPTION 'Barkod boş olamaz.';
    END IF;

    SELECT * INTO v_barcode
    FROM public.hr_personnel_barcodes
    WHERE barcode_value = UPPER(TRIM(p_barcode))
      AND is_active = TRUE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Barkod bulunamadı veya pasif.';
    END IF;

    -- Serialize concurrent scans for this personnel record.
    SELECT * INTO v_person
    FROM public.personnel
    WHERE id = v_barcode.personnel_id
    FOR UPDATE;

    IF NOT FOUND OR LOWER(COALESCE(v_person.status, '')) IN ('pasif', 'inactive') THEN
        RAISE EXCEPTION 'Personel aktif değil.';
    END IF;

    SELECT * INTO v_last
    FROM public.hr_attendance_punches
    WHERE personnel_id = v_person.id
    ORDER BY scanned_at DESC, id DESC
    LIMIT 1;

    IF FOUND AND v_last.scanned_at > v_now - INTERVAL '5 seconds' THEN
        RETURN JSONB_BUILD_OBJECT(
            'duplicate', TRUE,
            'personnel', v_person.full_name,
            'event_type', v_last.event_type
        );
    END IF;

    IF FOUND
       AND v_last.event_type = 'IN'
       AND v_last.scanned_at > v_now - INTERVAL '24 hours' THEN
        v_type := 'OUT';
        v_work_date := (v_last.scanned_at AT TIME ZONE 'Europe/Istanbul')::DATE;
    ELSE
        v_type := 'IN';
        v_work_date := v_local_date;
    END IF;

    SELECT * INTO v_assignment
    FROM public.hr_shift_assignments a
    WHERE a.personnel_id = v_person.id
      AND a.start_date <= v_work_date
      AND (a.end_date IS NULL OR a.end_date >= v_work_date)
      AND EXTRACT(ISODOW FROM v_work_date)::INTEGER = ANY(a.weekdays)
    ORDER BY a.start_date DESC
    LIMIT 1;

    IF FOUND THEN
        SELECT * INTO v_shift
        FROM public.hr_shifts
        WHERE id = v_assignment.shift_id;

        IF FOUND THEN
            v_start :=
                (v_work_date + v_shift.start_time)
                AT TIME ZONE 'Europe/Istanbul';

            v_scheduled_end :=
                (
                    v_work_date
                    + v_shift.end_time
                    + CASE
                        WHEN v_shift.is_overnight THEN INTERVAL '1 day'
                        ELSE INTERVAL '0 day'
                      END
                ) AT TIME ZONE 'Europe/Istanbul';

            v_break := COALESCE(v_shift.break_minutes, 0);
        END IF;
    END IF;

    IF v_type = 'IN' THEN
        INSERT INTO public.hr_attendance_punches (
            personnel_id, barcode_value, event_type,
            scanned_at, source, created_by
        )
        VALUES (
            v_person.id, v_barcode.barcode_value, 'IN',
            v_now, v_source, auth.uid()
        );

        INSERT INTO public.hr_attendance_records (
            personnel_id, work_date, shift_id, check_in,
            break_minutes, status, created_by
        )
        VALUES (
            v_person.id, v_work_date, v_shift.id, v_now,
            v_break,
            CASE
                WHEN v_start IS NOT NULL
                 AND v_now > v_start + INTERVAL '5 minutes'
                THEN 'late'
                ELSE 'present'
            END,
            auth.uid()
        )
        ON CONFLICT (personnel_id, work_date)
        DO UPDATE SET
            check_in = EXCLUDED.check_in,
            shift_id = COALESCE(
                EXCLUDED.shift_id,
                hr_attendance_records.shift_id
            ),
            break_minutes = CASE
                WHEN EXCLUDED.break_minutes > 0
                THEN EXCLUDED.break_minutes
                ELSE hr_attendance_records.break_minutes
            END,
            status = CASE
                WHEN EXCLUDED.status = 'late' THEN 'late'
                ELSE hr_attendance_records.status
            END,
            created_by = EXCLUDED.created_by,
            updated_at = v_now;
    ELSE
        INSERT INTO public.hr_attendance_punches (
            personnel_id, barcode_value, event_type,
            scanned_at, source, created_by
        )
        VALUES (
            v_person.id, v_barcode.barcode_value, 'OUT',
            v_now, v_source, auth.uid()
        );

        UPDATE public.hr_attendance_records
        SET check_out = v_now,
            updated_at = v_now
        WHERE personnel_id = v_person.id
          AND work_date = v_work_date;
    END IF;

    RETURN JSONB_BUILD_OBJECT(
        'duplicate', FALSE,
        'personnel', v_person.full_name,
        'event_type', v_type,
        'scanned_at', v_now,
        'work_date', v_work_date,
        'shift', v_shift.name
    );
END;
$$;

REVOKE ALL
    ON FUNCTION public.hr_register_barcode_punch(TEXT, TEXT)
    FROM PUBLIC;
GRANT EXECUTE
    ON FUNCTION public.hr_register_barcode_punch(TEXT, TEXT)
    TO authenticated;
