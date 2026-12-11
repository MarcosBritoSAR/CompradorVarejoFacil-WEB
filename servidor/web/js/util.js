// Utilidades da interface: chamadas à API, formatação e pequenos componentes.

export class ErroApi extends Error {
  constructor(msg, status) { super(msg); this.status = status; }
}

export async function api(caminho, { metodo = 'GET', corpo } = {}) {
  let r;
  try {
    r = await fetch(caminho, {
      method: metodo,
      headers: corpo ? { 'content-type': 'application/json' } : {},
      body: corpo ? JSON.stringify(corpo) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ErroApi('Sem conexão com o servidor do Comprador Fácil. Verifique o Wi-Fi.', 0);
  }
  const dados = await r.json().catch(() => ({}));
  if (r.status === 401 && !caminho.startsWith('/api/login')) {
    window.dispatchEvent(new CustomEvent('sessao-expirada'));
  }
  if (!r.ok) throw new ErroApi(dados.erro || `Erro ${r.status}`, r.status);
  return dados;
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const nf = (min, max) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: min, maximumFractionDigits: max });
const F = { 0: nf(0, 0), 1: nf(0, 1), 2: nf(0, 2), 3: nf(0, 3), dinheiro: new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }) };

export const ehPeso = (un) => /^(KG|G|L|ML|LT)$/i.test(String(un || '').trim());

export function num(n, casas = 1) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
  return (F[casas] || nf(0, casas)).format(Number(n));
}
export function qtd(n, un) {
  if (n === null || n === undefined) return '—';
  const casas = ehPeso(un) ? 3 : Math.abs(n) < 10 && n % 1 ? 2 : 1;
  return `${num(n, casas)} ${esc((un || 'UN').trim().toLowerCase())}`;
}
export const dinheiro = (n) => (n === null || n === undefined ? '—' : F.dinheiro.format(n));
export function data(d) {
  if (!d) return '—';
  const s = String(d).slice(0, 10).split('-');
  return s.length === 3 ? `${s[2]}/${s[1]}/${s[0]}` : String(d);
}
export function dataHora(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
export function haQuanto(iso) {
  if (!iso) return 'nunca';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'agora há pouco';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.round(h / 24)} dias`;
}

const COR_SITUACAO = {
  SEM_ESTOQUE: 's-perigo', RUPTURA: 's-perigo', ATENCAO: 's-atencao', SAUDAVEL: 's-ok', EXCESSO: 's-roxo',
  PARADO: 's-roxo', INCONSISTENTE: 's-atencao', SEM_HISTORICO: 's-neutro', NAO_CONTROLA: 's-neutro',
};
const COR_GIRO = { MUITO_ALTO: 's-ok', ALTO: 's-ok', MODERADO: 's-info', BAIXO: 's-atencao', MUITO_BAIXO: 's-perigo', SEM_VENDAS: 's-neutro', SEM_DADOS: 's-neutro' };

export const seloSituacao = (s) => (s ? `<span class="selo ${COR_SITUACAO[s.codigo] || 's-neutro'}">${esc(s.nome)}</span>` : '');
export const seloGiro = (g) => (g ? `<span class="selo ${COR_GIRO[g.codigo] || 's-neutro'}">${esc(g.nome)}</span>` : '');

export const ICONES = {
  visao: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
  consulta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  setor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  compras: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6"/><circle cx="10" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/></svg>',
  config: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M10 8v8M13 8v8M17 8v8"/></svg>',
  alerta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  voltar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  atualizar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
};

export function carregando(texto = 'Carregando…') { return `<div class="carregando">${esc(texto)}</div>`; }
export function erroHtml(e) { return `<div class="erro">${esc(e?.message || e)}</div>`; }
