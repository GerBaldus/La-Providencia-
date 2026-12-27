// Capa de datos: Supabase si está configurado, si no localStorage (modo demo).
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const DEMO_KEY = 'la-providencia-demo-v1';

export const mode = SUPABASE_URL && SUPABASE_ANON_KEY ? 'supabase' : 'demo';

let sb = null;

export async function init() {
  if (mode === 'supabase') {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm');
    sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
}

// ---------- Auth ----------
export async function getSession() {
  if (mode === 'demo') return { demo: true };
  const { data } = await sb.auth.getSession();
  return data.session;
}

export async function signIn(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signOut() {
  if (sb) await sb.auth.signOut();
}

// ---------- Lectura ----------
export async function loadAll() {
  if (mode === 'demo') {
    const db = await demoDb();
    return { potreros: db.potreros, contratos: db.contratos, pagos: (db.pagos ||= []) };
  }
  const [p, c, g] = await Promise.all([
    sb.from('potreros').select('*').order('id'),
    sb.from('contratos').select('*').order('fecha_inicio', { ascending: false }),
    sb.from('pagos').select('*').order('cubre_hasta', { ascending: false }),
  ]);
  if (p.error) throw p.error;
  if (c.error) throw c.error;
  // Si la tabla de pagos todavía no se creó, el resto de la app sigue funcionando
  return { potreros: p.data, contratos: c.data, pagos: g.error ? [] : g.data, errorPagos: g.error };
}

// ---------- Escritura ----------
export async function updatePotrero(id, patch) {
  if (mode === 'demo') {
    const db = await demoDb();
    const p = db.potreros.find((x) => x.id === id);
    Object.assign(p, patch);
    demoSave(db);
    return { ...p };
  }
  const { data, error } = await sb.from('potreros').update(patch).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function saveContrato(c) {
  const row = { ...c };
  if (mode === 'demo') {
    const db = await demoDb();
    if (row.id) {
      const i = db.contratos.findIndex((x) => x.id === row.id);
      db.contratos[i] = { ...db.contratos[i], ...row };
    } else {
      row.id = db.nextId++;
      db.contratos.unshift(row);
    }
    demoSave(db);
    return { ...row };
  }
  const id = row.id;
  delete row.id;
  const q = id
    ? sb.from('contratos').update(row).eq('id', id)
    : sb.from('contratos').insert(row);
  const { data, error } = await q.select().single();
  if (error) throw error;
  return data;
}

export async function deleteContrato(id) {
  if (mode === 'demo') {
    const db = await demoDb();
    db.contratos = db.contratos.filter((x) => x.id !== id);
    db.pagos = (db.pagos || []).filter((x) => x.contrato_id !== id);
    demoSave(db);
    return;
  }
  const { error } = await sb.from('contratos').delete().eq('id', id);
  if (error) throw error;
}

export async function savePago(pago) {
  if (mode === 'demo') {
    const db = await demoDb();
    const row = { ...pago, id: db.nextId++, created_at: new Date().toISOString() };
    (db.pagos ||= []).unshift(row);
    demoSave(db);
    return { ...row };
  }
  const { data, error } = await sb.from('pagos').insert(pago).select().single();
  if (error) throw error;
  return data;
}

export async function deletePago(id) {
  if (mode === 'demo') {
    const db = await demoDb();
    db.pagos = (db.pagos || []).filter((x) => x.id !== id);
    demoSave(db);
    return;
  }
  const { error } = await sb.from('pagos').delete().eq('id', id);
  if (error) throw error;
}

// ---------- Modo demo ----------
let demoCache = null;

async function demoDb() {
  if (demoCache) return demoCache;
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    if (raw) return (demoCache = JSON.parse(raw));
  } catch { /* storage no disponible: se usa solo en memoria */ }
  const seed = await fetch('data/potreros.json').then((r) => r.json());
  demoCache = {
    potreros: seed.map((s) => ({
      id: s.id,
      nombre: s.nombre,
      superficie_texto: s.superficie,
      superficie_ha: parseSuperficie(s.superficie),
      poligono: s.poligono,
      notas: '',
    })),
    contratos: [],
    pagos: [],
    nextId: 1,
  };
  demoSave(demoCache);
  return demoCache;
}

function demoSave(db) {
  try { localStorage.setItem(DEMO_KEY, JSON.stringify(db)); } catch { /* ignorar */ }
}

// "262 ha 69 a 88 ca" -> 262.6988
export function parseSuperficie(txt) {
  const n = (re) => Number((txt.match(re) || [, 0])[1]);
  return n(/(\d+)\s*ha/) + n(/(\d+)\s*a(?![a-z])/) / 100 + n(/(\d+)\s*ca/) / 10000;
}
