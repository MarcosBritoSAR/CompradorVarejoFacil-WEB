// Gráficos em SVG, sem bibliotecas externas.
import { esc, num } from './util.js';

const COR = { barra: '#0f766e', oferta: '#f0b54a', falta: '#e5e9ee', media: '#1d2733' };

/**
 * Barras verticais.
 * itens: [{ rotulo, valor, destaque?:valor parcial (ex.: oferta), titulo, apagado?:bool }]
 * linha: valor de referência (desenha linha tracejada), rotuloLinha
 */
export function barras(itens, { altura = 220, casas = 1, linha = null, rotuloLinha = '' } = {}) {
  const L = 640;
  const m = { t: 14, r: 8, b: 28, l: 40 };
  const w = L - m.l - m.r;
  const h = altura - m.t - m.b;
  const max = Math.max(1e-9, linha || 0, ...itens.map((i) => i.valor || 0));
  const escala = niceMax(max);
  const bw = w / Math.max(itens.length, 1);
  const y = (v) => m.t + h - (v / escala) * h;
  const marcas = [0, escala / 2, escala];
  const passoRotulo = Math.ceil(itens.length / 12);

  let svg = `<svg viewBox="0 0 ${L} ${altura}" role="img">`;
  for (const t of marcas) {
    svg += `<line class="eixo" x1="${m.l}" x2="${L - m.r}" y1="${y(t)}" y2="${y(t)}"/>`;
    svg += `<text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${num(t, t < 10 ? 1 : 0)}</text>`;
  }
  itens.forEach((it, i) => {
    const x = m.l + i * bw + bw * 0.16;
    const bwi = bw * 0.68;
    const v = it.valor || 0;
    const titulo = `<title>${esc(it.titulo || `${it.rotulo}: ${num(v, casas)}`)}</title>`;
    if (it.apagado) {
      svg += `<rect x="${x}" y="${m.t}" width="${bwi}" height="${h}" fill="${COR.falta}" rx="3">${titulo}</rect>`;
    }
    if (v > 0) {
      const of = Math.min(it.destaque || 0, v);
      svg += `<rect x="${x}" y="${y(v)}" width="${bwi}" height="${y(0) - y(v)}" fill="${COR.barra}" rx="3">${titulo}</rect>`;
      if (of > 0) svg += `<rect x="${x}" y="${y(v)}" width="${bwi}" height="${y(0) - y(of)}" fill="${COR.oferta}" rx="3">${titulo}</rect>`;
    } else if (!it.apagado) {
      svg += `<rect x="${x}" y="${y(0) - 1}" width="${bwi}" height="1" fill="#c9d1da">${titulo}</rect>`;
    }
    if (i % passoRotulo === 0) svg += `<text x="${x + bwi / 2}" y="${altura - 8}" text-anchor="middle">${esc(it.rotulo)}</text>`;
  });
  if (linha > 0) {
    svg += `<line x1="${m.l}" x2="${L - m.r}" y1="${y(linha)}" y2="${y(linha)}" stroke="${COR.media}" stroke-dasharray="5 4" stroke-width="1.5"/>`;
    if (rotuloLinha) svg += `<text x="${L - m.r}" y="${y(linha) - 5}" text-anchor="end" style="fill:${COR.media};font-weight:600">${esc(rotuloLinha)}</text>`;
  }
  return `${svg}</svg>`;
}

/** Barras horizontais para comparar as médias diárias das janelas. */
export function barrasHorizontais(itens, { casas = 2, sufixo = '' } = {}) {
  const L = 640;
  const linhaH = 34;
  const altura = itens.length * linhaH + 6;
  const rotuloL = 92;
  const valorL = 120;
  const max = Math.max(1e-9, ...itens.map((i) => i.valor || 0));
  let svg = `<svg viewBox="0 0 ${L} ${altura}" role="img">`;
  itens.forEach((it, i) => {
    const y = i * linhaH + 6;
    const w = ((it.valor || 0) / max) * (L - rotuloL - valorL);
    svg += `<text x="0" y="${y + 17}" style="font-size:12.5px;font-weight:600;fill:#1d2733">${esc(it.rotulo)}</text>`;
    svg += `<rect x="${rotuloL}" y="${y + 4}" width="${L - rotuloL - valorL}" height="18" fill="#f1f4f7" rx="4"/>`;
    if (w > 0) svg += `<rect x="${rotuloL}" y="${y + 4}" width="${Math.max(w, 2)}" height="18" fill="${it.cor || COR.barra}" rx="4"/>`;
    svg += `<text x="${L}" y="${y + 17}" text-anchor="end" style="font-size:12.5px;fill:#1d2733">${it.valor === null || it.valor === undefined ? 'sem dados' : `${num(it.valor, casas)}${sufixo}`}${it.nota ? ` <tspan style="fill:#8a96a5">${esc(it.nota)}</tspan>` : ''}</text>`;
  });
  return `${svg}</svg>`;
}

function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const f of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (f * p >= v) return f * p;
  return 10 * p;
}

export const CORES = COR;
