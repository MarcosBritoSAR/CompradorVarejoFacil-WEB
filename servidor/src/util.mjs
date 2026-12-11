// Funções auxiliares: datas no fuso da loja e normalização de texto.

const formatadores = new Map();

/** Data de hoje (AAAA-MM-DD) no fuso informado. */
export function hoje(fuso = 'America/Fortaleza', agora = new Date()) {
  if (!formatadores.has(fuso)) {
    formatadores.set(fuso, new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }));
  }
  return formatadores.get(fuso).format(agora);
}

/** Soma n dias a uma data AAAA-MM-DD. */
export function somarDias(data, n) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Dias de a até b (b - a). */
export function diasEntre(a, b) {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
}

export function agoraIso() { return new Date().toISOString(); }

/** Maiúsculas, sem acentos e com espaços simples (para pesquisa). */
export function normalizarTexto(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/\s+/g, ' ').trim();
}

/** Código de barras sem zeros à esquerda (o VF guarda EAN-13 com um zero na frente: 0789...). */
export function normalizarCodigo(c) {
  const s = String(c ?? '').trim();
  return /^\d+$/.test(s) ? (s.replace(/^0+/, '') || '0') : s.toUpperCase();
}

export const arred = (n, casas = 2) => (n === null || n === undefined || !Number.isFinite(n) ? n : Math.round(n * 10 ** casas) / 10 ** casas);
