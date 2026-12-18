-- DUFFY ERP: barcode attendance extension
-- Safe additive migration: existing personnel and attendance rows are preserved.
create table if not exists public.hr_personnel_barcodes (
  id bigserial primary key,
  personnel_id bigint not null unique references public.personnel(id) on delete cascade,
  barcode_value text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create table if not exists public.hr_attendance_punches (
  id bigserial primary key,
  personnel_id bigint not null references public.personnel(id) on delete restrict,
  barcode_value text not null,
  event_type text not null check (event_type in ('IN','OUT')),
  scanned_at timestamptz not null default now(),
  source text not null default 'usb' check (source in ('usb','camera')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists hr_attendance_punches_person_time_idx
  on public.hr_attendance_punches(personnel_id, scanned_at desc);

alter table public.hr_personnel_barcodes enable row level security;
alter table public.hr_attendance_punches enable row level security;

drop policy if exists hr_personnel_barcodes_admin_access on public.hr_personnel_barcodes;
create policy hr_personnel_barcodes_admin_access on public.hr_personnel_barcodes
for all to authenticated
using (exists (select 1 from public.user_profiles up where up.id=auth.uid() and up.role='admin'))
with check (exists (select 1 from public.user_profiles up where up.id=auth.uid() and up.role='admin'));

drop policy if exists hr_attendance_punches_admin_read on public.hr_attendance_punches;
create policy hr_attendance_punches_admin_read on public.hr_attendance_punches
for select to authenticated
using (exists (select 1 from public.user_profiles up where up.id=auth.uid() and up.role='admin'));

create or replace function public.hr_register_barcode_punch(p_barcode text, p_source text default 'usb')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_person public.personnel%rowtype;
  v_barcode public.hr_personnel_barcodes%rowtype;
  v_last public.hr_attendance_punches%rowtype;
  v_assignment public.hr_shift_assignments%rowtype;
  v_shift public.hr_shifts%rowtype;
  v_now timestamptz := now();
  v_local_date date := (now() at time zone 'Europe/Istanbul')::date;
  v_work_date date;
  v_type text;
  v_start timestamptz;
  v_end timestamptz;
  v_scheduled_end timestamptz;
  v_break integer := 0;
  v_late boolean := false;
  v_hours numeric(8,2);
begin
  if auth.uid() is null or not exists (
    select 1 from public.user_profiles up where up.id=auth.uid() and up.role='admin'
  ) then
    raise exception 'Bu işlem için yönetici yetkisi gereklidir.';
  end if;
  if p_source not in ('usb','camera') then raise exception 'Geçersiz okuyucu türü.'; end if;
  select * into v_barcode from public.hr_personnel_barcodes
    where barcode_value=upper(trim(p_barcode)) and is_active=true;
  if not found then raise exception 'Barkod bulunamadı veya pasif.'; end if;
  select * into v_person from public.personnel where id=v_barcode.personnel_id for update;
  if not found or lower(coalesce(v_person.status,'')) in ('pasif','inactive') then
    raise exception 'Personel aktif değil.';
  end if;

  select * into v_last from public.hr_attendance_punches
    where personnel_id=v_person.id order by scanned_at desc, id desc limit 1;
  if found and v_last.scanned_at > v_now - interval '5 seconds' then
    return jsonb_build_object('duplicate',true,'personnel',v_person.full_name,'event_type',v_last.event_type);
  end if;

  if found and v_last.event_type='IN' and v_last.scanned_at > v_now - interval '24 hours' then
    v_type := 'OUT';
    v_work_date := (v_last.scanned_at at time zone 'Europe/Istanbul')::date;
  else
    v_type := 'IN';
    v_work_date := v_local_date;
  end if;

  select * into v_assignment from public.hr_shift_assignments a
   where a.personnel_id=v_person.id and a.start_date<=v_work_date
     and (a.end_date is null or a.end_date>=v_work_date)
     and extract(isodow from v_work_date)::integer = any(a.weekdays)
   order by a.start_date desc limit 1;
  if found then
    select * into v_shift from public.hr_shifts where id=v_assignment.shift_id;
    if found then
      v_start := (v_work_date + v_shift.start_time) at time zone 'Europe/Istanbul';
      v_scheduled_end := (v_work_date + v_shift.end_time
        + case when v_shift.is_overnight then interval '1 day' else interval '0 day' end)
        at time zone 'Europe/Istanbul';
      v_break := coalesce(v_shift.break_minutes,0);
    end if;
  end if;

  if v_type='IN' then
    insert into public.hr_attendance_punches(personnel_id,barcode_value,event_type,scanned_at,source,created_by)
      values(v_person.id,v_barcode.barcode_value,'IN',v_now,p_source,auth.uid());
    insert into public.hr_attendance_records(personnel_id,work_date,shift_id,check_in,break_minutes,status,created_by)
      values(v_person.id,v_work_date,v_shift.id,v_now,v_break,
        case when v_start is not null and v_now > v_start + interval '5 minutes' then 'late' else 'present' end,auth.uid())
    on conflict(personnel_id,work_date) do update set
      check_in=excluded.check_in, shift_id=coalesce(excluded.shift_id,hr_attendance_records.shift_id),
      break_minutes=case when excluded.break_minutes>0 then excluded.break_minutes else hr_attendance_records.break_minutes end,
      status=case when excluded.status='late' then 'late' else hr_attendance_records.status end,
      created_by=excluded.created_by;
  else
    insert into public.hr_attendance_punches(personnel_id,barcode_value,event_type,scanned_at,source,created_by)
      values(v_person.id,v_barcode.barcode_value,'OUT',v_now,p_source,auth.uid());
    update public.hr_attendance_records set check_out=v_now, updated_at=v_now
      where personnel_id=v_person.id and work_date=v_work_date;
    if v_scheduled_end is not null and v_now > v_scheduled_end + interval '5 minutes' then
      v_hours := round(extract(epoch from (v_now-greatest(v_scheduled_end,v_last.scanned_at)))/3600.0,2);
      if v_hours > 0 then
        insert into public.hr_overtime_requests(personnel_id,work_date,start_time,end_time,reason)
        values(v_person.id,v_work_date,greatest(v_scheduled_end,v_last.scanned_at),v_now,'Barkod puantajından otomatik hesaplandı');
      end if;
    end if;
  end if;
  return jsonb_build_object('duplicate',false,'personnel',v_person.full_name,'event_type',v_type,
    'scanned_at',v_now,'work_date',v_work_date,'shift',v_shift.name);
end;
$$;
revoke all on function public.hr_register_barcode_punch(text,text) from public;
grant execute on function public.hr_register_barcode_punch(text,text) to authenticated;
