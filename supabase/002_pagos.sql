-- Migración: registro de pagos de alquiler.
-- Ejecutar una sola vez en Supabase → SQL Editor (para bases creadas antes de esta función).

create table if not exists public.pagos (
  id           bigint generated always as identity primary key,
  contrato_id  bigint not null references public.contratos(id) on delete cascade,
  fecha_pago   date not null default current_date,
  cubre_desde  date not null,
  cubre_hasta  date not null,
  monto        text,
  notas        text,
  created_at   timestamptz not null default now(),
  constraint periodo_valido check (cubre_hasta >= cubre_desde)
);

create index if not exists pagos_contrato_idx on public.pagos (contrato_id, cubre_hasta);

grant select, insert, update, delete on public.pagos to authenticated;

alter table public.pagos enable row level security;

drop policy if exists "pagos_todo" on public.pagos;
create policy "pagos_todo" on public.pagos for all to authenticated using (true) with check (true);
