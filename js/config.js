// Datos del proyecto de Supabase (Project Settings → API).
// La "anon key" es pública por diseño: la seguridad la dan las políticas RLS de supabase/schema.sql.
// Si se dejan vacíos, la app funciona en "modo demo" guardando los datos en este navegador.
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';

// Días antes del vencimiento en que un contrato se marca como "por vencer".
export const DIAS_AVISO_VENCIMIENTO = 30;
