// Gráficos em SVG puro, desenhados na largura real do contêiner. Dica (tooltip) ao passar o mouse ou tocar.
import { brl, brlCurto, esc, mesCurto, nomeMes, pct } from './util.js';

const NS = 'http://www.w3.org/2000/svg';
const r1 = v => Math.round(v * 10) / 10;

/** Escala "bonita" para o eixo: devolve [min, max, passo]. */
function escala(min, max, marcas = 4) {
  if (min === max) max = min + 1;
  const bruto = (max - min) / marcas;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map(m => m * mag).find(p => p >= bruto);
  return [Math.floor(min / passo) * passo, Math.ceil(max / passo) * passo, passo];
}

/**
 * Evolução: barras de entradas e saídas por mês + linha do saldo, num único eixo (tudo em R$).
 * serie: [{mes, entradas, saidas, saldo}]
 */
export function evolucao(el, serie, mesSelecionado) {
  const W = Math.max(280, el.clientWidth), H = W < 480 ? 220 : W < 700 ? 260 : 300;
  const m = { t: 12, r: 8, b: 26, l: 62 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const vals = serie.flatMap(s => [s.entradas, s.saidas, s.saldo]);
  const [lo, hi, passo] = escala(Math.min(0, ...vals), Math.max(0, ...vals));
  const y = v => m.t + ih - ((v - lo) / (hi - lo)) * ih;
  const col = iw / serie.length;
  const bw = Math.max(4, Math.min(22, (col - 10) / 2 - 1));
  let s = '';
  for (let v = lo; v <= hi + passo / 2; v += passo) {
    s += `<line x1="${m.l}" x2="${W - m.r}" y1="${r1(y(v))}" y2="${r1(y(v))}" class="g-grade${v === 0 ? ' g-zero' : ''}"/>`;
    s += `<text x="${m.l - 6}" y="${r1(y(v)) + 4}" text-anchor="end" class="g-eixo">${esc(brlCurto(v))}</text>`;
  }
  const barra = (x, v, cls) => {
    const y0 = y(0), y1 = y(v), h = Math.abs(y0 - y1);
    if (h < 0.5) return '';
    const rr = Math.min(4, h, bw / 2);
    // canto arredondado só na ponta (o lado do zero fica reto)
    return `<path class="${cls}" d="M${r1(x)},${r1(y0)} V${r1(y1 + rr)} Q${r1(x)},${r1(y1)} ${r1(x + rr)},${r1(y1)} H${r1(x + bw - rr)} Q${r1(x + bw)},${r1(y1)} ${r1(x + bw)},${r1(y1 + rr)} V${r1(y0)} Z"/>`;
  };
  const pts = [];
  serie.forEach((p, i) => {
    const cx = m.l + col * i + col / 2;
    s += barra(cx - bw - 1, p.entradas, 'g-s1') + barra(cx + 1, p.saidas, 'g-s2');
    pts.push([cx, y(p.saldo)]);
    const sel = p.mes === mesSelecionado;
    s += `<text x="${r1(cx)}" y="${H - 8}" text-anchor="middle" class="g-eixo${sel ? ' g-sel' : ''}">${esc(mesCurto(p.mes))}</text>`;
  });
  s += `<polyline class="g-linha" points="${pts.map(([a, b]) => `${r1(a)},${r1(b)}`).join(' ')}"/>`;
  pts.forEach(([a, b]) => { s += `<circle class="g-ponto" cx="${r1(a)}" cy="${r1(b)}" r="4"/>`; });
  // alvos de toque (coluna inteira) com a dica do mês
  serie.forEach((p, i) => {
    const tip = `<b>${esc(nomeMes(p.mes))}</b><span class="t-l"><i class="t-s1"></i>Entradas</span><span>${brl(p.entradas)}</span><span class="t-l"><i class="t-s2"></i>Saídas</span><span>${brl(p.saidas)}</span><span class="t-l"><i class="t-s3"></i>Saldo</span><span>${brl(p.saldo)}</span>`;
    s += `<rect class="g-alvo" x="${r1(m.l + col * i)}" y="${m.t}" width="${r1(col)}" height="${ih}" data-tip="${esc(tip)}" data-mes="${p.mes}"/>`;
  });
  el.innerHTML = `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Entradas, saídas e saldo por mês">${s}</svg>`;
}

/** Rosca da distribuição. fatias: [{nome, valor, cor}] (já ordenadas). */
export function rosca(el, fatias, { centro = '', subCentro = '', tamanho = 200, base = 0, rotulo = 'dos gastos', centroNeg = false, vazio = 'Sem gastos neste mês.' } = {}) {
  const total = fatias.reduce((t, f) => t + f.valor, 0);
  const T = Math.min(tamanho, Math.max(150, el.clientWidth));
  const R = T / 2, ri = R * 0.64, c = R;
  if (!total) { el.innerHTML = `<div class="nota" style="text-align:center">${esc(vazio)}</div>`; return; }
  let a0 = -Math.PI / 2, s = '';
  const ponto = (r, a) => `${r1(c + r * Math.cos(a))},${r1(c + r * Math.sin(a))}`;
  for (const f of fatias) {
    const ang = (f.valor / total) * Math.PI * 2;
    const a1 = a0 + ang;
    const grande = ang > Math.PI ? 1 : 0;
    const d = fatias.length === 1
      ? `M${ponto(R, 0)} A${R},${R} 0 1 1 ${ponto(R, Math.PI)} A${R},${R} 0 1 1 ${ponto(R, 0)} M${ponto(ri, 0)} A${ri},${ri} 0 1 0 ${ponto(ri, Math.PI)} A${ri},${ri} 0 1 0 ${ponto(ri, 0)} Z`
      : `M${ponto(R, a0)} A${R},${R} 0 ${grande} 1 ${ponto(R, a1)} L${ponto(ri, a1)} A${ri},${ri} 0 ${grande} 0 ${ponto(ri, a0)} Z`;
    const tip = `<b>${esc(f.nome)}</b><span>${brl(f.valor)}</span><span>${pct(f.valor / (base || total))} ${esc(rotulo)}</span>`;
    s += `<path class="g-fatia" d="${d}" fill="${f.cor}" fill-rule="evenodd" data-tip="${esc(tip)}"/>`;
    a0 = a1;
  }
  s += `<text x="${c}" y="${c - 2}" text-anchor="middle" class="g-centro${centroNeg ? ' g-neg' : ''}">${esc(centro)}</text>`;
  s += `<text x="${c}" y="${c + 16}" text-anchor="middle" class="g-eixo">${esc(subCentro)}</text>`;
  el.innerHTML = `<svg xmlns="${NS}" width="${T}" height="${T}" viewBox="0 0 ${T} ${T}" role="img" aria-label="${esc(subCentro || 'Gráfico')}">${s}</svg>`;
}

/** Minigráfico de tendência (sem eixos) para os cartões de indicador. */
export function sparkline(el, pontos, classe = 'g-s1') {
  const W = Math.max(60, el.clientWidth), H = 34, p = 4;
  const vals = pontos.map(x => x.v);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const x = i => p + (i / Math.max(1, pontos.length - 1)) * (W - 2 * p);
  const y = v => (hi === lo ? H / 2 : p + (1 - (v - lo) / (hi - lo)) * (H - 2 * p));
  const xy = pontos.map((q, i) => [x(i), y(q.v)]);
  let s = `<polyline class="g-spark ${classe}" points="${xy.map(([a, b]) => `${r1(a)},${r1(b)}`).join(' ')}"/>`;
  const [ux, uy] = xy[xy.length - 1];
  s += `<circle class="g-spark-ponto ${classe}" cx="${r1(ux)}" cy="${r1(uy)}" r="3"/>`;
  const larg = (W - 2 * p) / Math.max(1, pontos.length - 1);
  pontos.forEach((q, i) => {
    s += `<rect class="g-alvo" x="${r1(x(i) - larg / 2)}" y="0" width="${r1(larg)}" height="${H}" data-tip="${esc(`<b>${esc(nomeMes(q.mes))}</b><span>${brl(q.v)}</span>`)}"/>`;
  });
  el.innerHTML = `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${s}</svg>`;
}

// ---------- dica flutuante ----------
let dica = null;
function mostrarDica(alvo, x, yy) {
  if (!dica) { dica = document.createElement('div'); dica.className = 'dica'; document.body.appendChild(dica); }
  dica.innerHTML = alvo.dataset.tip;
  dica.hidden = false;
  const r = dica.getBoundingClientRect();
  let left = x + 14, top = yy - r.height - 12;
  if (left + r.width > innerWidth - 8) left = x - r.width - 14;
  if (left < 8) left = 8;
  if (top < 8) top = yy + 18;
  dica.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  document.querySelectorAll('.g-ativo').forEach(e => e.classList.remove('g-ativo'));
  alvo.classList.add('g-ativo');
}
export function esconderDica() {
  if (dica) dica.hidden = true;
  document.querySelectorAll('.g-ativo').forEach(e => e.classList.remove('g-ativo'));
}
document.addEventListener('pointermove', e => {
  const alvo = e.target.closest?.('[data-tip]');
  if (alvo) mostrarDica(alvo, e.clientX, e.clientY); else if (e.pointerType === 'mouse') esconderDica();
});
document.addEventListener('pointerdown', e => {
  const alvo = e.target.closest?.('[data-tip]');
  if (alvo) mostrarDica(alvo, e.clientX, e.clientY); else esconderDica();
});
addEventListener('scroll', esconderDica, { passive: true });
