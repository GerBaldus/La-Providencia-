-- La Providencia: esquema de base de datos
-- Ejecutar completo en Supabase → SQL Editor → New query → Run.

-- ============ Tablas ============

create table if not exists public.potreros (
  id               int primary key,
  nombre           text not null,
  superficie_ha    numeric(10,4) not null,
  superficie_texto text,
  poligono         jsonb not null,          -- [[x,y],...] en píxeles sobre mapa.jpg (884x1280)
  notas            text default '',
  updated_at       timestamptz not null default now()
);

create table if not exists public.contratos (
  id            bigint generated always as identity primary key,
  potrero_id    int not null references public.potreros(id) on delete cascade,
  inquilino     text not null,
  telefono      text,
  cabezas       int not null default 0 check (cabezas >= 0),
  fecha_inicio  date not null,
  fecha_fin     date not null,
  precio        text,
  notas         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint fechas_validas check (fecha_fin >= fecha_inicio)
);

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

create index if not exists contratos_potrero_idx on public.contratos (potrero_id, fecha_fin);

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

drop trigger if exists potreros_updated on public.potreros;
create trigger potreros_updated before update on public.potreros
  for each row execute function public.set_updated_at();
drop trigger if exists contratos_updated on public.contratos;
create trigger contratos_updated before update on public.contratos
  for each row execute function public.set_updated_at();

-- ============ Seguridad (RLS) ============
-- Solo usuarios logueados pueden ver y modificar datos.
-- Los usuarios se crean a mano en Authentication → Users (y conviene desactivar el registro público).

-- Permisos de tabla para usuarios logueados (los proyectos nuevos de Supabase no los dan automáticamente)
grant select, update on public.potreros to authenticated;
grant select, insert, update, delete on public.contratos to authenticated;
grant select, insert, update, delete on public.pagos to authenticated;

alter table public.potreros  enable row level security;
alter table public.contratos enable row level security;
alter table public.pagos     enable row level security;

drop policy if exists "potreros_leer" on public.potreros;
create policy "potreros_leer" on public.potreros for select to authenticated using (true);
drop policy if exists "potreros_editar" on public.potreros;
create policy "potreros_editar" on public.potreros for update to authenticated using (true) with check (true);

drop policy if exists "contratos_todo" on public.contratos;
create policy "contratos_todo" on public.contratos for all to authenticated using (true) with check (true);

drop policy if exists "pagos_todo" on public.pagos;
create policy "pagos_todo" on public.pagos for all to authenticated using (true) with check (true);

-- ============ Datos iniciales: 21 potreros ============

insert into public.potreros (id, nombre, superficie_ha, superficie_texto, poligono) values
  (1, 'Potrero 1', 262.6988, '262 ha 69 a 88 ca', '[[160,89],[267,140],[289,169],[297,265],[235,395],[85,293]]'),
  (2, 'Potrero 2', 187.4897, '187 ha 48 a 97 ca', '[[289,169],[310,200],[330,225],[350,242],[367,255],[452,310],[457,410],[255,415],[235,395],[297,265]]'),
  (3, 'Potrero 3', 81.4182, '81 ha 41 a 82 ca', '[[452,310],[489,331],[570,316],[580,330],[602,408],[457,410]]'),
  (4, 'Potrero 4', 263.5780, '263 ha 57 a 80 ca', '[[85,293],[235,395],[255,415],[250,545],[270,625],[275,657],[190,655],[142,507],[142,434],[12,434]]'),
  (5, 'Potrero 5', 321.9185, '321 ha 91 a 85 ca', '[[255,415],[397,412],[400,495],[430,507],[507,632],[480,642],[430,655],[365,720],[310,727],[287,680],[275,657],[270,625],[250,545]]'),
  (6, 'Potrero 6', 203.9534, '203 ha 95 a 34 ca', '[[397,412],[602,408],[615,442],[625,475],[580,550],[562,617],[507,632],[430,507],[410,502],[400,495]]'),
  (7, 'Potrero 7', 186.6844, '186 ha 68 a 44 ca', '[[615,442],[695,395],[750,622],[585,659],[562,617],[580,550],[625,475]]'),
  (8, 'Potrero 8', 181.6585, '181 ha 65 a 85 ca', '[[190,655],[275,657],[287,680],[310,727],[320,745],[352,830],[247,901],[162,752]]'),
  (9, 'Potrero 9', 206.0564, '206 ha 05 a 64 ca', '[[310,727],[365,720],[430,655],[480,642],[510,905],[503,950],[427,899],[352,830],[320,745]]'),
  (10, 'Potrero 10', 263.3943, '263 ha 39 a 43 ca', '[[480,642],[507,632],[562,617],[585,659],[710,895],[575,910],[510,905]]'),
  (11, 'Potrero 11', 205.1647, '205 ha 16 a 47 ca', '[[585,659],[750,622],[800,842],[710,895]]'),
  (12, 'Potrero 12', 81.4571, '81 ha 45 a 71 ca', '[[247,901],[352,830],[427,899],[347,977]]'),
  (13, 'Potrero 13', 72.1350, '72 ha 13 a 50 ca', '[[347,977],[427,899],[503,950],[495,980],[475,1027]]'),
  (14, 'Potrero 14', 19.0604, '19 ha 06 a 04 ca', '[[510,902],[550,903],[532,986],[495,980],[503,950]]'),
  (15, 'Potrero 15', 16.7555, '16 ha 75 a 55 ca', '[[550,903],[572,910],[565,997],[532,986]]'),
  (16, 'Potrero 16', 19.6769, '19 ha 67 a 69 ca', '[[495,980],[532,986],[517,1060],[475,1047],[475,1027]]'),
  (17, 'Potrero 17', 20.6885, '20 ha 68 a 85 ca', '[[532,986],[565,997],[562,1073],[517,1060]]'),
  (18, 'Potrero 18', 6.6369, '6 ha 63 a 69 ca', '[[475,1047],[517,1060],[508,1122],[450,1102]]'),
  (19, 'Potrero 19', 19.8824, '19 ha 88 a 24 ca', '[[517,1060],[562,1073],[555,1138],[508,1122]]'),
  (20, 'Potrero 20', 31.5815, '31 ha 58 a 15 ca', '[[465,1105],[508,1122],[555,1138],[510,1200],[462,1195]]'),
  (21, 'Potrero 21', 49.1179, '49 ha 11 a 79 ca', '[[365,1155],[465,1107],[462,1195],[460,1237]]')
on conflict (id) do nothing;
