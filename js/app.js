import * as store from './store.js';
import { DIAS_AVISO_VENCIMIENTO } from './config.js';

const IMG_W = 884;
const IMG_H = 1280;
const SVG_NS = 'http://www.w3.org/2000/svg';

const state = {
  potreros: [],
  contratos: [],
  pagos: [],
  selectedId: null,
  filtro: 'todos',
  editando: null,      // { id, puntos: [[x,y],...] } mientras se editan límites
  formContrato: null,  // contrato en edición (objeto) o null
  renombrando: false,
};

const $ = (sel) => document.querySelector(sel);
const svg = $('#map');

// ================= Utilidades =================

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtNum = (n, d = 0) => Number(n).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });

function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
// Fechas 'YYYY-MM-DD' -> Date local (evita corrimientos por zona horaria)
const toDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtFecha = (iso) => (iso ? toDate(iso).toLocaleDateString('es-AR') : '—');
const diasEntre = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);

function sumarMeses(iso, meses) {
  const d = toDate(iso);
  const dia = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + meses);
  const ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(dia, ultimo));
  d.setDate(d.getDate() - 1); // un contrato de 12 meses desde el 1/1 termina el 31/12
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function sumarDias(iso, n) {
  const d = toDate(iso);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// "1 año, 3 meses y 12 días"
function duracionTexto(desdeISO, hastaISO) {
  let a = toDate(desdeISO), b = toDate(hastaISO);
  if (b < a) return '0 días';
  let meses = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  let tmp = new Date(a.getFullYear(), a.getMonth() + meses, a.getDate());
  if (tmp > b) { meses--; tmp = new Date(a.getFullYear(), a.getMonth() + meses, a.getDate()); }
  const dias = Math.round((b - tmp) / 86400000);
  const anios = Math.floor(meses / 12);
  meses %= 12;
  const partes = [];
  if (anios) partes.push(`${anios} ${anios === 1 ? 'año' : 'años'}`);
  if (meses) partes.push(`${meses} ${meses === 1 ? 'mes' : 'meses'}`);
  if (dias || !partes.length) partes.push(`${dias} ${dias === 1 ? 'día' : 'días'}`);
  return partes.length > 1 ? partes.slice(0, -1).join(', ') + ' y ' + partes.at(-1) : partes[0];
}

function toast(msg, tipo = 'ok') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast show ${tipo}`;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.className = 'toast'), 3000);
}

// ================= Lógica de negocio =================

const contratosDe = (id) => state.contratos.filter((c) => c.potrero_id === id);

function vigentes(id) {
  const hoy = hoyISO();
  return contratosDe(id).filter((c) => c.fecha_inicio <= hoy && c.fecha_fin >= hoy);
}

// Estado del potrero: libre | alquilado | vence
function estadoPotrero(id) {
  const v = vigentes(id);
  if (!v.length) return 'libre';
  const minRestante = Math.min(...v.map((c) => diasEntre(hoyISO(), c.fecha_fin)));
  return minRestante <= DIAS_AVISO_VENCIMIENTO ? 'vence' : 'alquilado';
}

const ESTADO_LABEL = { libre: 'Libre', alquilado: 'Alquilado', vence: 'Por vencer' };

// ----- Pagos -----

const pagosDe = (contratoId) => state.pagos
  .filter((g) => g.contrato_id === contratoId)
  .sort((a, b) => b.cubre_hasta.localeCompare(a.cubre_hasta));

// Situación de pago de un contrato:
//   pagadoHasta: último día cubierto (o null), proximo: { desde, hasta } del siguiente mes a pagar (o null si está todo pago),
//   debe: true si hay días ya transcurridos sin pagar, diasDeuda: cuántos.
function estadoPago(c) {
  const pagos = pagosDe(c.id);
  const pagadoHasta = pagos.length ? pagos[0].cubre_hasta : null;
  const desde = pagadoHasta ? sumarDias(pagadoHasta, 1) : c.fecha_inicio;
  const proximo = desde > c.fecha_fin ? null : { desde, hasta: [sumarMeses(desde, 1), c.fecha_fin].sort()[0] };
  const hoy = hoyISO();
  const debe = !!proximo && desde <= hoy;
  const diasDeuda = debe ? diasEntre(desde, [hoy, c.fecha_fin].sort()[0]) : 0;
  return { pagos, pagadoHasta, proximo, debe, diasDeuda };
}

const potreroDebe = (id) => contratosDe(id).some((c) => estadoPago(c).debe);

function centroide(pts) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    const f = x1 * y2 - x2 * y1;
    a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f;
  }
  a /= 2;
  return a ? [cx / (6 * a), cy / (6 * a)] : pts[0];
}

// ================= Mapa: zoom y paneo =================

const vb = { x: 0, y: 0, w: IMG_W, h: IMG_H };
let K = 1; // unidades del mapa por píxel de pantalla (para que etiquetas y vértices no cambien de tamaño con el zoom)

function aplicarViewBox() {
  svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  const k = vb.w / (svg.clientWidth || 1);
  if (Math.abs(k - K) / K > 0.01) { K = k; renderMapa(); }
}

function encuadrar() {
  const r = svg.getBoundingClientRect();
  const ratio = r.width / r.height;
  if (ratio > IMG_W / IMG_H) { vb.h = IMG_H; vb.w = IMG_H * ratio; }
  else { vb.w = IMG_W; vb.h = IMG_W / ratio; }
  vb.x = (IMG_W - vb.w) / 2;
  vb.y = (IMG_H - vb.h) / 2;
  aplicarViewBox();
}

function zoomEn(factor, cx, cy) {
  const nw = Math.min(Math.max(vb.w * factor, 60), IMG_W * 4);
  const f = nw / vb.w;
  vb.x = cx - (cx - vb.x) * f;
  vb.y = cy - (cy - vb.y) * f;
  vb.h *= f;
  vb.w = nw;
  aplicarViewBox();
}

function aCoordMapa(clientX, clientY) {
  const p = svg.createSVGPoint();
  p.x = clientX; p.y = clientY;
  const m = svg.getScreenCTM().inverse();
  const r = p.matrixTransform(m);
  return [r.x, r.y];
}

function zoomCentro(factor) {
  zoomEn(factor, vb.x + vb.w / 2, vb.y + vb.h / 2);
}

function initMapaInteraccion() {
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [x, y] = aCoordMapa(e.clientX, e.clientY);
    zoomEn(e.deltaY > 0 ? 1.15 : 1 / 1.15, x, y);
  }, { passive: false });

  const punteros = new Map();
  let arrastre = null; // { tipo: 'pan'|'vertice', ... }
  let pinchDist = 0;
  let movido = false;
  let ultimoToque = { idx: -1, t: 0 };

  svg.addEventListener('pointerdown', (e) => {
    punteros.set(e.pointerId, [e.clientX, e.clientY]);
    svg.setPointerCapture(e.pointerId);
    movido = false;
    if (punteros.size === 2) {
      const [a, b] = [...punteros.values()];
      pinchDist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      arrastre = null;
      return;
    }
    const h = e.target.closest('[data-vertice],[data-medio]');
    if (h && state.editando) {
      const pts = state.editando.puntos;
      let idx;
      if (h.dataset.medio !== undefined) {
        idx = Number(h.dataset.medio) + 1;
        pts.splice(idx, 0, aCoordMapa(e.clientX, e.clientY).map(Math.round));
      } else {
        idx = Number(h.dataset.vertice);
        // doble toque / doble clic sobre un vértice: se elimina
        const ahora = Date.now();
        if (ultimoToque.idx === idx && ahora - ultimoToque.t < 350 && pts.length > 3) {
          pts.splice(idx, 1);
          ultimoToque = { idx: -1, t: 0 };
          renderMapa();
          return;
        }
        ultimoToque = { idx, t: ahora };
      }
      arrastre = { tipo: 'vertice', idx };
      renderMapa();
    } else {
      arrastre = { tipo: 'pan', sx: e.clientX, sy: e.clientY, vx: vb.x, vy: vb.y, target: e.target };
    }
  });

  svg.addEventListener('pointermove', (e) => {
    if (!punteros.has(e.pointerId)) return;
    const prev = punteros.get(e.pointerId);
    punteros.set(e.pointerId, [e.clientX, e.clientY]);
    if (punteros.size > 1 && (e.clientX !== prev[0] || e.clientY !== prev[1])) movido = true;

    if (punteros.size === 2) {
      const [a, b] = [...punteros.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const [cx, cy] = aCoordMapa((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      if (pinchDist) zoomEn(pinchDist / d, cx, cy);
      pinchDist = d;
      return;
    }
    if (!arrastre) return;
    if (arrastre.tipo === 'vertice') {
      const [x, y] = aCoordMapa(e.clientX, e.clientY);
      state.editando.puntos[arrastre.idx] = [Math.round(x), Math.round(y)];
      movido = true;
      ultimoToque = { idx: -1, t: 0 };
      renderMapa();
    } else {
      const dx = e.clientX - arrastre.sx, dy = e.clientY - arrastre.sy;
      if (Math.hypot(dx, dy) > 4) movido = true;
      if (movido) {
        const k = vb.w / svg.clientWidth;
        vb.x = arrastre.vx - dx * k;
        vb.y = arrastre.vy - dy * k;
        aplicarViewBox();
      }
    }
  });

  const fin = (e) => {
    punteros.delete(e.pointerId);
    if (punteros.size < 2) pinchDist = 0;
    if (arrastre?.tipo === 'pan' && !movido) {
      const poly = arrastre.target.closest?.('[data-id]');
      if (!state.editando) seleccionar(poly ? Number(poly.dataset.id) : null);
    }
    arrastre = null;
  };
  svg.addEventListener('pointerup', fin);
  svg.addEventListener('pointercancel', fin);

  $('#zoom-in').onclick = () => zoomCentro(1 / 1.4);
  $('#zoom-out').onclick = () => zoomCentro(1.4);
  $('#zoom-reset').onclick = encuadrar;

  // Al cambiar el tamaño (barra del navegador del celular, panel que se abre) se mantiene el zoom y el centro
  let tam = null;
  new ResizeObserver(() => {
    const w = svg.clientWidth, h = svg.clientHeight;
    if (!w || !h) return;
    if (!tam) { tam = { w, h }; return encuadrar(); }
    const cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2;
    const k = vb.w / tam.w;
    vb.w = w * k; vb.h = h * k;
    vb.x = cx - vb.w / 2; vb.y = cy - vb.h / 2;
    tam = { w, h };
    aplicarViewBox();
  }).observe(svg);

  // Safari en iPhone: evitar que el pellizco haga zoom a toda la página en lugar del mapa
  for (const ev of ['gesturestart', 'gesturechange']) svg.addEventListener(ev, (e) => e.preventDefault());
  svg.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
}

// ================= Render del mapa =================

function el(tag, attrs = {}, text) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
}

function renderMapa() {
  const gP = $('#g-polys'), gL = $('#g-labels'), gH = $('#g-handles');
  gP.replaceChildren(); gL.replaceChildren(); gH.replaceChildren();

  for (const p of state.potreros) {
    const editando = state.editando?.id === p.id;
    const pts = editando ? state.editando.puntos : p.poligono;
    const est = estadoPotrero(p.id);
    const cls = ['poly', est];
    if (p.id === state.selectedId) cls.push('sel');
    if (editando) cls.push('editando');
    if (state.filtro !== 'todos' && est !== state.filtro) cls.push('atenuado');

    const poly = el('polygon', { points: pts.map((v) => v.join(',')).join(' '), class: cls.join(' '), 'data-id': p.id });
    poly.appendChild(el('title', {}, `${p.nombre} · ${ESTADO_LABEL[est]}${potreroDebe(p.id) ? ' · Pago pendiente' : ''}`));
    gP.appendChild(poly);

    const [cx, cy] = centroide(pts);
    const g = el('g', { class: 'label', transform: `translate(${cx},${cy}) scale(${Math.min(K, 1.8)})` });
    g.appendChild(el('circle', { r: 11, class: `label-bg ${est}${potreroDebe(p.id) ? ' debe' : ''}` }));
    g.appendChild(el('text', { 'text-anchor': 'middle', dy: '0.35em' }, p.id));
    gL.appendChild(g);
  }

  if (state.editando) {
    const pts = state.editando.puntos;
    pts.forEach((v, i) => {
      const w = pts[(i + 1) % pts.length];
      gH.appendChild(el('circle', { cx: (v[0] + w[0]) / 2, cy: (v[1] + w[1]) / 2, r: 4.5 * K, class: 'handle medio', 'data-medio': i }));
    });
    pts.forEach((v, i) => gH.appendChild(el('circle', { cx: v[0], cy: v[1], r: 7 * K, class: 'handle', 'data-vertice': i })));
  }
}

// ================= Encabezado con totales =================

function renderStats() {
  const totalHa = state.potreros.reduce((s, p) => s + Number(p.superficie_ha), 0);
  let haAlq = 0, cabezas = 0, porVencer = 0;
  const deudores = state.contratos.filter((c) => estadoPago(c).debe).length;
  for (const p of state.potreros) {
    const v = vigentes(p.id);
    if (v.length) haAlq += Number(p.superficie_ha);
    cabezas += v.reduce((s, c) => s + Number(c.cabezas || 0), 0);
    if (estadoPotrero(p.id) === 'vence') porVencer++;
  }
  const pct = totalHa ? (haAlq / totalHa) * 100 : 0;
  $('#stats').innerHTML = `
    <div class="stat"><span>Superficie</span><b>${fmtNum(totalHa, 1)} ha</b></div>
    <div class="stat"><span>Alquilado</span><b>${fmtNum(haAlq, 1)} ha <small>(${fmtNum(pct)}%)</small></b></div>
    <div class="stat"><span>Vacunos</span><b>${fmtNum(cabezas)}</b></div>
    <div class="stat ${porVencer ? 'alerta' : ''}"><span>Por vencer</span><b>${porVencer}</b></div>
    <div class="stat ${deudores ? 'deuda' : ''}"><span>Pagos pendientes</span><b>${deudores}</b></div>`;
}

// ================= Panel lateral =================

function renderPanel() {
  const panel = $('#panel');
  const p = state.potreros.find((x) => x.id === state.selectedId);
  panel.innerHTML = p ? panelDetalle(p) : panelLista();
  panel.scrollTop = 0;
}

function panelLista() {
  const hoy = hoyISO();
  const filtros = ['todos', 'libre', 'alquilado', 'vence'];
  const filas = state.potreros
    .filter((p) => state.filtro === 'todos' || estadoPotrero(p.id) === state.filtro)
    .map((p) => {
      const est = estadoPotrero(p.id);
      const v = vigentes(p.id);
      const inq = v.map((c) => c.inquilino).join(', ');
      const cab = v.reduce((s, c) => s + Number(c.cabezas || 0), 0);
      const resta = v.length ? Math.min(...v.map((c) => diasEntre(hoy, c.fecha_fin))) : null;
      return `<tr data-sel="${p.id}">
        <td><b>${esc(p.nombre)}</b><div class="muted small">${fmtNum(p.superficie_ha, 2)} ha</div></td>
        <td><span class="chip ${est}">${ESTADO_LABEL[est]}</span>${potreroDebe(p.id) ? ' <span class="chip debe">Debe</span>' : ''}${inq ? `<div class="small">${esc(inq)}</div>` : ''}</td>
        <td class="num">${v.length ? fmtNum(cab) : '—'}</td>
        <td class="num">${resta != null ? `${fmtNum(resta)} d` : '—'}</td>
      </tr>`;
    }).join('');

  return `
    <div class="panel-head">
      <h2>Potreros</h2>
      <p class="muted small">Tocá un potrero en el mapa o en la lista para ver y cargar su alquiler.</p>
      <div class="filtros">
        ${filtros.map((f) => `<button class="chip-btn ${state.filtro === f ? 'on' : ''}" data-filtro="${f}">${f === 'todos' ? 'Todos' : ESTADO_LABEL[f]}</button>`).join('')}
      </div>
    </div>
    <table class="tabla">
      <thead><tr><th>Potrero</th><th>Estado</th><th class="num">Vacunos</th><th class="num">Resta</th></tr></thead>
      <tbody>${filas || '<tr><td colspan="4" class="muted">Sin potreros en este estado.</td></tr>'}</tbody>
    </table>`;
}

function tarjetaContrato(c) {
  const hoy = hoyISO();
  let estado, detalle;
  if (c.fecha_fin < hoy) { estado = 'finalizado'; detalle = `Finalizó hace ${duracionTexto(c.fecha_fin, hoy)}`; }
  else if (c.fecha_inicio > hoy) { estado = 'futuro'; detalle = `Comienza en ${duracionTexto(hoy, c.fecha_inicio)}`; }
  else {
    const d = diasEntre(hoy, c.fecha_fin);
    estado = d <= DIAS_AVISO_VENCIMIENTO ? 'vence' : 'alquilado';
    detalle = `Restan <b>${duracionTexto(hoy, c.fecha_fin)}</b> (${fmtNum(d)} días)`;
  }
  const total = diasEntre(c.fecha_inicio, c.fecha_fin) || 1;
  const avance = Math.min(Math.max(diasEntre(c.fecha_inicio, hoy) / total, 0), 1) * 100;
  return `
    <div class="contrato ${estado}">
      <div class="contrato-top">
        <div><b>${esc(c.inquilino)}</b>${c.telefono ? `<div class="small muted">${esc(c.telefono)}</div>` : ''}</div>
        <div class="contrato-acc">
          <button class="btn ghost small" data-editar-contrato="${c.id}">Editar</button>
        </div>
      </div>
      <div class="grid2">
        <div><span class="muted small">Vacunos</span><div><b>${fmtNum(c.cabezas || 0)}</b></div></div>
        <div><span class="muted small">Contrato</span><div>${duracionTexto(c.fecha_inicio, c.fecha_fin)}</div></div>
        <div><span class="muted small">Desde</span><div>${fmtFecha(c.fecha_inicio)}</div></div>
        <div><span class="muted small">Hasta</span><div>${fmtFecha(c.fecha_fin)}</div></div>
        ${c.precio ? `<div class="col2"><span class="muted small">Precio</span><div>${esc(c.precio)}</div></div>` : ''}
        ${c.notas ? `<div class="col2"><span class="muted small">Notas</span><div>${esc(c.notas)}</div></div>` : ''}
      </div>
      ${estado === 'finalizado' ? '' : `<div class="barra"><i style="width:${avance}%"></i></div>`}
      <div class="small">${detalle}</div>
      ${bloquePagos(c)}
    </div>`;
}

function bloquePagos(c) {
  const ep = estadoPago(c);
  let situacion;
  if (!ep.proximo) situacion = '<span class="pago-ok">✓ Contrato pagado completo</span>';
  else if (ep.debe) situacion = `<span class="pago-debe">Pago pendiente desde ${ep.diasDeuda ? `el ${fmtFecha(ep.proximo.desde)} (${fmtNum(ep.diasDeuda)} ${ep.diasDeuda === 1 ? 'día' : 'días'})` : 'hoy'}</span>`;
  else if (ep.pagadoHasta) situacion = `<span class="pago-ok">✓ Pagado hasta el ${fmtFecha(ep.pagadoHasta)}</span>`;
  else situacion = `<span class="muted">Primer pago a partir del ${fmtFecha(ep.proximo.desde)}</span>`;

  const historial = ep.pagos.map((g, i) => `
    <li>
      <span>${fmtFecha(g.cubre_desde)} → ${fmtFecha(g.cubre_hasta)}</span>
      <span class="muted small">pagado el ${fmtFecha(g.fecha_pago)}</span>
      ${i === 0 ? `<button class="btn ghost small" data-borrar-pago="${g.id}" title="Deshacer este pago">Deshacer</button>` : ''}
    </li>`).join('');

  return `
    <div class="pagos ${ep.debe ? 'debe' : ''}">
      <div class="pagos-top">
        <div class="small">${situacion}</div>
        ${ep.proximo ? `<button class="btn small ${ep.debe ? 'primary' : ''}" data-pagar="${c.id}">✓ Marcar pagado hasta ${fmtFecha(ep.proximo.hasta)}</button>` : ''}
      </div>
      ${ep.pagos.length ? `<details><summary class="small">Historial de pagos (${ep.pagos.length})</summary><ul class="lista-pagos">${historial}</ul></details>` : ''}
    </div>`;
}

function formularioContrato(c) {
  const nuevo = !c.id;
  return `
    <form id="form-contrato" class="form">
      <h3>${nuevo ? 'Nuevo alquiler' : 'Editar alquiler'}</h3>
      <label>Arrendatario *<input name="inquilino" required value="${esc(c.inquilino)}" /></label>
      <label>Teléfono / contacto<input name="telefono" value="${esc(c.telefono)}" /></label>
      <label>Cantidad de vacunos<input name="cabezas" type="number" min="0" step="1" value="${esc(c.cabezas ?? 0)}" /></label>
      <div class="grid2">
        <label>Inicio *<input name="fecha_inicio" type="date" required value="${esc(c.fecha_inicio)}" /></label>
        <label>Duración (meses)<input name="meses" type="number" min="1" step="1" placeholder="ej. 12" /></label>
      </div>
      <label>Fin *<input name="fecha_fin" type="date" required value="${esc(c.fecha_fin)}" /></label>
      <label>Precio / condiciones<input name="precio" value="${esc(c.precio)}" placeholder="ej. 60 kg/ha/año" /></label>
      <label>Notas<textarea name="notas" rows="2">${esc(c.notas)}</textarea></label>
      <div class="form-acc">
        ${nuevo ? '' : '<button type="button" class="btn danger small" id="btn-borrar-contrato">Borrar</button>'}
        <span class="spacer"></span>
        <button type="button" class="btn small" id="btn-cancelar-contrato">Cancelar</button>
        <button type="submit" class="btn primary small">Guardar</button>
      </div>
    </form>`;
}

function panelDetalle(p) {
  const est = estadoPotrero(p.id);
  const hoy = hoyISO();
  const lista = contratosDe(p.id);
  const actuales = lista.filter((c) => c.fecha_fin >= hoy).sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio));
  const historial = lista.filter((c) => c.fecha_fin < hoy).sort((a, b) => b.fecha_fin.localeCompare(a.fecha_fin));
  const cab = vigentes(p.id).reduce((s, c) => s + Number(c.cabezas || 0), 0);
  const carga = p.superficie_ha ? cab / p.superficie_ha : 0;

  return `
    <div class="panel-head">
      <button class="btn ghost small" id="btn-volver">← Todos los potreros</button>
      <div class="titulo">
        ${state.renombrando
          ? `<form id="form-nombre" class="form-nombre"><input name="nombre" value="${esc(p.nombre)}" maxlength="60" required /><button class="btn primary small">Guardar</button><button type="button" class="btn small" id="btn-cancelar-nombre">✕</button></form>`
          : `<h2>${esc(p.nombre)}</h2><button class="btn ghost small" id="btn-renombrar" title="Cambiar nombre">✎</button>`}
        <span class="chip ${est}">${ESTADO_LABEL[est]}</span>
      </div>
      <div class="grid2 resumen">
        <div><span class="muted small">Superficie</span><div><b>${fmtNum(p.superficie_ha, 2)} ha</b></div><div class="small muted">${esc(p.superficie_texto)}</div></div>
        <div><span class="muted small">Carga actual</span><div><b>${fmtNum(cab)} vacunos</b></div><div class="small muted">${fmtNum(carga, 2)} cab/ha</div></div>
      </div>
    </div>

    ${state.formContrato ? formularioContrato(state.formContrato) : `
      <section>
        <div class="sec-head"><h3>Alquiler</h3><button class="btn primary small" id="btn-nuevo-contrato">+ Nuevo alquiler</button></div>
        ${actuales.length ? actuales.map(tarjetaContrato).join('') : '<p class="muted">El potrero está libre. Cargá un alquiler para marcarlo como alquilado.</p>'}
      </section>
      ${historial.length ? `<section><h3>Historial</h3>${historial.map(tarjetaContrato).join('')}</section>` : ''}
      <section>
        <h3>Notas del potrero</h3>
        <textarea id="notas-potrero" rows="3" placeholder="Aguadas, alambrados, estado de pasturas…">${esc(p.notas)}</textarea>
        <div class="form-acc"><span class="spacer"></span><button class="btn small" id="btn-guardar-notas">Guardar notas</button></div>
      </section>
      <section>
        <h3>Límites en el mapa</h3>
        <p class="muted small">Si el contorno no coincide exactamente con el plano, podés ajustarlo.</p>
        <button class="btn small" id="btn-editar-limites">Ajustar límites</button>
      </section>`}
  `;
}

// ================= Acciones =================

function seleccionar(id) {
  state.selectedId = id;
  state.formContrato = null;
  state.renombrando = false;
  renderMapa();
  renderPanel();
  document.body.classList.toggle('panel-abierto', id != null);
  history.replaceState(null, '', id != null ? `#p${id}` : location.pathname + location.search);
}

function renderTodo() {
  renderStats();
  renderMapa();
  renderPanel();
}

function initPanelEventos() {
  const panel = $('#panel');

  panel.addEventListener('click', async (e) => {
    const t = e.target;
    const fila = t.closest('[data-sel]');
    if (fila) return seleccionar(Number(fila.dataset.sel));
    const f = t.closest('[data-filtro]');
    if (f) { state.filtro = f.dataset.filtro; renderMapa(); renderPanel(); return; }
    const pg = t.closest('[data-pagar]');
    if (pg) {
      const c = state.contratos.find((x) => x.id === Number(pg.dataset.pagar));
      const { proximo } = estadoPago(c);
      if (!proximo) return;
      pg.disabled = true;
      try {
        const nuevo = await store.savePago({ contrato_id: c.id, fecha_pago: hoyISO(), cubre_desde: proximo.desde, cubre_hasta: proximo.hasta });
        state.pagos.unshift(nuevo);
        renderTodo();
        toast(`Pago registrado hasta el ${fmtFecha(proximo.hasta)}`);
      } catch (err) { pg.disabled = false; toast(err.message, 'err'); }
      return;
    }
    const bp = t.closest('[data-borrar-pago]');
    if (bp) {
      const id = Number(bp.dataset.borrarPago);
      if (!confirm('¿Deshacer este pago?')) return;
      try {
        await store.deletePago(id);
        state.pagos = state.pagos.filter((g) => g.id !== id);
        renderTodo();
        toast('Pago deshecho');
      } catch (err) { toast(err.message, 'err'); }
      return;
    }
    const ed = t.closest('[data-editar-contrato]');
    if (ed) {
      state.formContrato = { ...state.contratos.find((c) => c.id === Number(ed.dataset.editarContrato)) };
      return renderPanel();
    }

    switch (t.id) {
      case 'btn-volver': return seleccionar(null);
      case 'btn-nuevo-contrato': {
        const inicio = hoyISO();
        state.formContrato = { potrero_id: state.selectedId, inquilino: '', telefono: '', cabezas: 0, fecha_inicio: inicio, fecha_fin: sumarMeses(inicio, 12), precio: '', notas: '' };
        return renderPanel();
      }
      case 'btn-cancelar-contrato': state.formContrato = null; return renderPanel();
      case 'btn-borrar-contrato': {
        if (!confirm('¿Borrar este alquiler? No se puede deshacer.')) return;
        try {
          await store.deleteContrato(state.formContrato.id);
          state.contratos = state.contratos.filter((c) => c.id !== state.formContrato.id);
          state.pagos = state.pagos.filter((g) => g.contrato_id !== state.formContrato.id);
          state.formContrato = null;
          renderTodo();
          toast('Alquiler borrado');
        } catch (err) { toast(err.message, 'err'); }
        return;
      }
      case 'btn-guardar-notas': {
        try {
          const upd = await store.updatePotrero(state.selectedId, { notas: $('#notas-potrero').value });
          Object.assign(state.potreros.find((p) => p.id === state.selectedId), upd);
          toast('Notas guardadas');
        } catch (err) { toast(err.message, 'err'); }
        return;
      }
      case 'btn-editar-limites': return iniciarEdicion();
      case 'btn-renombrar': {
        state.renombrando = true;
        renderPanel();
        const inp = $('#form-nombre input');
        inp.focus(); inp.select();
        return;
      }
      case 'btn-cancelar-nombre': state.renombrando = false; return renderPanel();
    }
  });

  // Duración en meses -> calcula la fecha de fin
  panel.addEventListener('input', (e) => {
    const form = e.target.form;
    if (!form || form.id !== 'form-contrato') return;
    if (e.target.name === 'meses' || e.target.name === 'fecha_inicio') {
      const m = Number(form.meses.value);
      if (m > 0 && form.fecha_inicio.value) form.fecha_fin.value = sumarMeses(form.fecha_inicio.value, m);
    }
  });

  panel.addEventListener('submit', async (e) => {
    if (e.target.id === 'form-nombre') {
      e.preventDefault();
      const nombre = e.target.nombre.value.trim();
      if (!nombre) return;
      try {
        const upd = await store.updatePotrero(state.selectedId, { nombre });
        Object.assign(state.potreros.find((p) => p.id === state.selectedId), upd);
        state.renombrando = false;
        renderMapa();
        renderPanel();
        toast('Nombre actualizado');
      } catch (err) { toast(err.message, 'err'); }
      return;
    }
    if (e.target.id !== 'form-contrato') return;
    e.preventDefault();
    const fd = new FormData(e.target);
    const c = {
      ...(state.formContrato.id ? { id: state.formContrato.id } : {}),
      potrero_id: state.selectedId,
      inquilino: fd.get('inquilino').trim(),
      telefono: fd.get('telefono').trim() || null,
      cabezas: Number(fd.get('cabezas') || 0),
      fecha_inicio: fd.get('fecha_inicio'),
      fecha_fin: fd.get('fecha_fin'),
      precio: fd.get('precio').trim() || null,
      notas: fd.get('notas').trim() || null,
    };
    if (c.fecha_fin < c.fecha_inicio) return toast('La fecha de fin es anterior al inicio', 'err');
    try {
      const guardado = await store.saveContrato(c);
      const i = state.contratos.findIndex((x) => x.id === guardado.id);
      if (i >= 0) state.contratos[i] = guardado; else state.contratos.unshift(guardado);
      state.formContrato = null;
      renderTodo();
      toast('Alquiler guardado');
    } catch (err) { toast(err.message, 'err'); }
  });
}

// ----- Edición de límites -----

function iniciarEdicion() {
  const p = state.potreros.find((x) => x.id === state.selectedId);
  state.editando = { id: p.id, puntos: p.poligono.map((v) => [...v]) };
  $('#edit-bar').classList.remove('hidden');
  document.body.classList.add('editando');
  renderMapa();
}

function terminarEdicion() {
  state.editando = null;
  $('#edit-bar').classList.add('hidden');
  document.body.classList.remove('editando');
  renderMapa();
}

function initEdicion() {
  $('#edit-cancel').onclick = terminarEdicion;
  $('#edit-save').onclick = async () => {
    const { id, puntos } = state.editando;
    try {
      const upd = await store.updatePotrero(id, { poligono: puntos.map(([x, y]) => [Math.round(x), Math.round(y)]) });
      Object.assign(state.potreros.find((p) => p.id === id), upd);
      terminarEdicion();
      toast('Límites guardados');
    } catch (err) { toast(err.message, 'err'); }
  };
}

// ================= Arranque =================

async function arrancarApp() {
  $('#login').classList.add('hidden');
  $('#app').classList.remove('hidden');
  try {
    const data = await store.loadAll();
    state.potreros = data.potreros.map((p) => ({ ...p, superficie_ha: Number(p.superficie_ha) }));
    state.contratos = data.contratos;
    state.pagos = data.pagos || [];
    if (data.errorPagos) toast('Falta crear la tabla de pagos en Supabase (supabase/002_pagos.sql)', 'err');
  } catch (err) {
    toast('Error cargando datos: ' + err.message, 'err');
  }
  encuadrar();
  renderTodo();
  const m = location.hash.match(/^#p(\d+)$/);
  if (m && state.potreros.some((p) => p.id === Number(m[1]))) seleccionar(Number(m[1]));
}

async function main() {
  await store.init();
  initMapaInteraccion();
  initPanelEventos();
  initEdicion();

  if (store.mode === 'demo') {
    $('#mode-badge').classList.remove('hidden');
    $('#mode-badge').title = 'Los datos se guardan solo en este navegador. Configurá Supabase en js/config.js.';
  } else {
    $('#btn-logout').classList.remove('hidden');
    $('#btn-logout').onclick = async () => { await store.signOut(); location.reload(); };
  }

  const session = await store.getSession();
  if (session) return arrancarApp();

  $('#login').classList.remove('hidden');
  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    $('#login-error').textContent = '';
    try {
      await store.signIn(fd.get('email'), fd.get('password'));
      arrancarApp();
    } catch (err) {
      $('#login-error').textContent = 'No se pudo ingresar: ' + err.message;
    }
  });
}

main();
