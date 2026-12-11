// Módulo 2 — Análise por setor (seção, grupo ou subgrupo).
// Usa só o banco local: o cache de análises (giro, situação, demanda, cobertura) e as vendas por dia.
// Nenhuma chamada nova ao Varejo Fácil.
import { GIROS, SITUACOES } from '../analise/classificacao.mjs';
import { hoje as hojeNoFuso, somarDias, normalizarTexto, arred } from '../util.mjs';

export const PERIODOS = [7, 15, 30, 60, 90];
export const RELATORIOS = {
  ranking: 'Mais vendidos',
  'baixo-giro': 'Baixo giro (com estoque)',
  excesso: 'Estoque excessivo',
  ruptura: 'Possível ruptura',
  todos: 'Todos os produtos',
};
const ORDENS = ['quantidade', 'valor', 'mediaDiaria', 'mediaMensal', 'giro', 'cobertura', 'estoque', 'valorEstoque', 'descricao'];
const ORDEM_GIRO = { MUITO_ALTO: 6, ALTO: 5, MODERADO: 4, BAIXO: 3, MUITO_BAIXO: 2, SEM_VENDAS: 1, SEM_DADOS: 0 };
const RELEVANTE = '(a.vendido_90 > 0 OR a.estoque > 0)';

/** Seções → grupos → subgrupos, com o número de produtos com venda ou estoque em cada um. */
export function arvoreSetores(db) {
  const contagem = new Map();
  for (const l of db.prepare(`SELECT p.secao_id s, p.grupo_id g, p.subgrupo_id sg, COUNT(*) n FROM analises a JOIN produtos p ON p.id = a.produto_id
      WHERE ${RELEVANTE} GROUP BY 1, 2, 3`).all()) {
    for (const k of [`${l.s}`, `${l.s}|${l.g}`, `${l.s}|${l.g}|${l.sg}`]) contagem.set(k, (contagem.get(k) || 0) + l.n);
  }
  const subgrupos = db.prepare('SELECT * FROM subgrupos ORDER BY descricao').all();
  const grupos = db.prepare('SELECT * FROM grupos ORDER BY descricao').all();
  return db.prepare('SELECT * FROM secoes ORDER BY descricao').all().map((s) => ({
    id: s.id, descricao: s.descricao, produtos: contagem.get(`${s.id}`) || 0,
    grupos: grupos.filter((g) => g.secao_id === s.id).map((g) => ({
      id: g.id, descricao: g.descricao, produtos: contagem.get(`${s.id}|${g.id}`) || 0,
      subgrupos: subgrupos.filter((sg) => sg.secao_id === s.id && sg.grupo_id === g.id)
        .map((sg) => ({ id: sg.id, descricao: sg.descricao, produtos: contagem.get(`${s.id}|${g.id}|${sg.id}`) || 0 }))
        .filter((sg) => sg.produtos > 0),
    })).filter((g) => g.produtos > 0),
  })).filter((s) => s.produtos > 0);
}

function lerFiltros(q) {
  const inteiro = (v) => (v === null || v === undefined || v === '' ? null : Number.isInteger(Number(v)) ? Number(v) : null);
  const periodo = PERIODOS.includes(Number(q.get('periodo'))) ? Number(q.get('periodo')) : 30;
  const relatorio = q.get('relatorio') in RELATORIOS ? q.get('relatorio') : 'ranking';
  const padraoOrdem = { ranking: 'quantidade', 'baixo-giro': 'giro', excesso: 'cobertura', ruptura: 'mediaDiaria', todos: 'descricao' }[relatorio];
  const ordem = ORDENS.includes(q.get('ordem')) ? q.get('ordem') : padraoOrdem;
  const padraoDirecao = ['giro', 'descricao'].includes(ordem) && relatorio !== 'ranking' ? 'asc' : 'desc';
  const direcao = ['asc', 'desc'].includes(q.get('direcao')) ? q.get('direcao') : padraoDirecao;
  return {
    secao: inteiro(q.get('secao')), grupo: inteiro(q.get('grupo')), subgrupo: inteiro(q.get('subgrupo')),
    periodo, relatorio, ordem, direcao, busca: normalizarTexto(q.get('busca') || ''),
    giro: q.get('giro') && q.get('giro') in GIROS ? q.get('giro') : null,
    situacao: q.get('situacao') && q.get('situacao') in SITUACOES ? q.get('situacao') : null,
  };
}

/** Linhas do setor escolhido com vendas do período, giro, situação e valores. */
function carregarLinhas(db, config, f) {
  const ref = somarDias(hojeNoFuso(config.fuso), -1);
  const inicio = somarDias(ref, -(f.periodo - 1));
  const onde = [RELEVANTE];
  const args = [];
  if (f.secao !== null) { onde.push('p.secao_id = ?'); args.push(f.secao); }
  if (f.grupo !== null) { onde.push('p.grupo_id = ?'); args.push(f.grupo); }
  if (f.subgrupo !== null) { onde.push('p.subgrupo_id = ?'); args.push(f.subgrupo); }

  const linhas = db.prepare(`SELECT p.id, p.codigo_interno, p.descricao, p.busca, p.unidade, p.secao_id, p.grupo_id, p.subgrupo_id, p.fora_de_linha,
      a.estoque, a.demanda_diaria, a.vendido_30, a.vendido_90, a.valor_90, a.cobertura_dias, a.giro, a.situacao, a.baixo_giro, a.confianca, a.tendencia, a.json,
      pr.custo, pr.preco_venda,
      (SELECT SUM(v.quantidade) FROM vendas_diarias v WHERE v.produto_id = p.id AND v.data BETWEEN ? AND ?) AS qtd_periodo,
      (SELECT SUM(v.valor) FROM vendas_diarias v WHERE v.produto_id = p.id AND v.data BETWEEN ? AND ?) AS valor_periodo,
      (SELECT MAX(v.data) FROM vendas_diarias v WHERE v.produto_id = p.id AND v.quantidade > 0) AS ultima_venda
    FROM analises a JOIN produtos p ON p.id = a.produto_id LEFT JOIN precos pr ON pr.produto_id = p.id
    WHERE ${onde.join(' AND ')}`).all(inicio, ref, inicio, ref, ...args);

  const nomes = {
    secao: new Map(db.prepare('SELECT id, descricao FROM secoes').all().map((s) => [s.id, s.descricao])),
    grupo: new Map(db.prepare('SELECT secao_id, id, descricao FROM grupos').all().map((g) => [`${g.secao_id}|${g.id}`, g.descricao])),
    subgrupo: new Map(db.prepare('SELECT secao_id, grupo_id, id, descricao FROM subgrupos').all().map((g) => [`${g.secao_id}|${g.grupo_id}|${g.id}`, g.descricao])),
  };

  return {
    ref, inicio, nomes,
    linhas: linhas.map((l) => {
      const etiquetas = (() => { try { return JSON.parse(l.json).etiquetas || []; } catch { return []; } })();
      const estoque = l.estoque;
      const custo = l.custo > 0 ? l.custo : null;
      return {
        id: l.id, codigo: l.codigo_interno || String(l.id), descricao: l.descricao, busca: l.busca, unidade: l.unidade, foraDeLinha: !!l.fora_de_linha,
        secaoId: l.secao_id, grupoId: l.grupo_id, subgrupoId: l.subgrupo_id,
        secao: nomes.secao.get(l.secao_id) || null,
        grupo: nomes.grupo.get(`${l.secao_id}|${l.grupo_id}`) || null,
        subgrupo: nomes.subgrupo.get(`${l.secao_id}|${l.grupo_id}|${l.subgrupo_id}`) || null,
        quantidade: arred(l.qtd_periodo || 0, 3), valor: arred(l.valor_periodo || 0, 2),
        mediaDiaria: l.demanda_diaria, mediaMensal: l.demanda_diaria === null ? null : arred(l.demanda_diaria * 30, 2),
        vendido90: l.vendido_90, ultimaVenda: l.ultima_venda,
        estoque, custo, precoVenda: l.preco_venda,
        valorEstoque: estoque > 0 && custo ? arred(estoque * custo, 2) : null,
        coberturaDias: l.cobertura_dias,
        giro: { codigo: l.giro, nome: GIROS[l.giro] }, situacao: { codigo: l.situacao, nome: SITUACOES[l.situacao] },
        baixoGiro: !!l.baixo_giro, confianca: l.confianca, tendencia: l.tendencia, etiquetas,
      };
    }),
  };
}

function filtrarRelatorio(linhas, f) {
  let r = linhas;
  if (f.busca) {
    const palavras = f.busca.split(' ').filter(Boolean);
    r = r.filter((l) => palavras.every((p) => l.busca.includes(p) || l.codigo === p));
  }
  if (f.giro) r = r.filter((l) => l.giro.codigo === f.giro);
  if (f.situacao) r = r.filter((l) => l.situacao.codigo === f.situacao);
  switch (f.relatorio) {
    case 'ranking': return r.filter((l) => l.quantidade > 0);
    case 'baixo-giro': return r.filter((l) => l.estoque > 0 && l.baixoGiro);
    case 'excesso': return r.filter((l) => l.situacao.codigo === 'EXCESSO' || (l.situacao.codigo === 'PARADO' && l.estoque > 0));
    case 'ruptura': return r.filter((l) => ['RUPTURA', 'SEM_ESTOQUE'].includes(l.situacao.codigo) && l.mediaDiaria > 0);
    default: return r;
  }
}

function ordenar(linhas, ordem, direcao) {
  const sinal = direcao === 'asc' ? 1 : -1;
  const chave = (l) => {
    if (ordem === 'giro') return ORDEM_GIRO[l.giro.codigo] * 1e9 + (l.mediaDiaria || 0); // dentro da mesma faixa, pela média
    if (ordem === 'descricao') return l.descricao;
    const v = l[ordem];
    if (v === null || v === undefined) return direcao === 'asc' ? Infinity : -Infinity; // sem valor vai para o fim
    return v;
  };
  return [...linhas].sort((a, b) => {
    const x = chave(a); const y = chave(b);
    if (typeof x === 'string') return x.localeCompare(y, 'pt-BR') * sinal;
    if (x === y) return a.descricao.localeCompare(b.descricao, 'pt-BR');
    return (x < y ? -1 : 1) * sinal;
  });
}

/** Curva ABC pelo valor vendido no período (A = 80% do valor, B = até 95%, C = o resto). */
function curvaAbc(linhas) {
  const total = linhas.reduce((s, l) => s + (l.valor > 0 ? l.valor : 0), 0);
  const mapa = new Map();
  let acum = 0;
  for (const l of [...linhas].filter((x) => x.valor > 0).sort((a, b) => b.valor - a.valor)) {
    const antes = acum;
    acum += l.valor;
    mapa.set(l.id, { classe: antes / total < 0.8 ? 'A' : antes / total < 0.95 ? 'B' : 'C', participacao: arred((l.valor / total) * 100, 2) });
  }
  return mapa;
}

function resumir(linhas, f, nomes) {
  const soma = (fn) => arred(linhas.reduce((s, l) => s + (fn(l) || 0), 0), 2);
  const conta = (fn) => linhas.filter(fn).length;
  const giros = {};
  for (const l of linhas) giros[l.giro.codigo] = (giros[l.giro.codigo] || 0) + 1;

  // Comparação entre os níveis de baixo (grupos da seção, subgrupos do grupo).
  const nivel = f.secao === null ? 'secao' : f.grupo === null ? 'grupo' : f.subgrupo === null ? 'subgrupo' : null;
  let partes = [];
  if (nivel) {
    const grupos = new Map();
    for (const l of linhas) {
      const id = nivel === 'secao' ? l.secaoId : nivel === 'grupo' ? l.grupoId : l.subgrupoId;
      const nome = nivel === 'secao' ? l.secao : nivel === 'grupo' ? l.grupo : l.subgrupo;
      if (!grupos.has(id)) grupos.set(id, { id, descricao: nome || (id ? `#${id}` : 'Sem subgrupo'), produtos: 0, valor: 0, quantidade: 0, valorEstoque: 0, ruptura: 0, baixoGiro: 0, excesso: 0 });
      const g = grupos.get(id);
      g.produtos++;
      g.valor += l.valor;
      g.valorEstoque += l.valorEstoque || 0;
      if (['RUPTURA', 'SEM_ESTOQUE'].includes(l.situacao.codigo) && l.mediaDiaria > 0) g.ruptura++;
      if (l.estoque > 0 && l.baixoGiro) g.baixoGiro++;
      if (l.situacao.codigo === 'EXCESSO') g.excesso++;
    }
    const total = soma((l) => l.valor) || 1;
    partes = [...grupos.values()].map((g) => ({ ...g, valor: arred(g.valor, 2), valorEstoque: arred(g.valorEstoque, 2), participacao: arred((g.valor / total) * 100, 1) }))
      .sort((a, b) => b.valor - a.valor);
  }
  return {
    produtos: linhas.length,
    comVenda: conta((l) => l.quantidade > 0),
    valorVendido: soma((l) => l.valor),
    valorEstoque: soma((l) => l.valorEstoque),
    semCusto: conta((l) => l.estoque > 0 && !l.custo),
    ruptura: conta((l) => ['RUPTURA', 'SEM_ESTOQUE'].includes(l.situacao.codigo) && l.mediaDiaria > 0),
    baixoGiro: conta((l) => l.estoque > 0 && l.baixoGiro),
    excesso: conta((l) => l.situacao.codigo === 'EXCESSO'),
    valorEstoqueBaixoGiro: soma((l) => (l.estoque > 0 && l.baixoGiro ? l.valorEstoque : 0)),
    giros,
    nivelPartes: nivel ? { secao: 'Seções', grupo: 'Grupos', subgrupo: 'Subgrupos' }[nivel] : null,
    partes,
  };
}

export function relatorioSetor(db, config, q, { limite = 500 } = {}) {
  const f = lerFiltros(q);
  const { ref, inicio, linhas, nomes } = carregarLinhas(db, config, f);
  const abc = curvaAbc(linhas);
  for (const l of linhas) {
    const a = abc.get(l.id);
    l.abc = a?.classe || null;
    l.participacao = a?.participacao || 0;
  }
  const filtradas = ordenar(filtrarRelatorio(linhas, f), f.ordem, f.direcao);
  const nomeSetor = [
    f.secao !== null ? nomes.secao.get(f.secao) : 'Todas as seções',
    f.grupo !== null ? nomes.grupo.get(`${f.secao}|${f.grupo}`) : null,
    f.subgrupo !== null ? nomes.subgrupo.get(`${f.secao}|${f.grupo}|${f.subgrupo}`) : null,
  ].filter(Boolean).join(' › ');
  return {
    filtros: f, relatorios: RELATORIOS, periodo: { dias: f.periodo, inicio, fim: ref }, setor: nomeSetor,
    resumo: resumir(linhas, f, nomes),
    total: filtradas.length,
    linhas: filtradas.slice(0, limite).map(({ busca, ...l }) => l),
    limitado: filtradas.length > limite,
  };
}

// ---------------------------------------------------------------- exportação (CSV para Excel)
const numBr = (n, casas = 2) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? '' : Number(n).toFixed(casas).replace('.', ','));
const campo = (s) => {
  const t = String(s ?? '');
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export function csvSetor(r) {
  const p = r.periodo.dias;
  const cab = ['Código', 'Descrição', 'Unidade', 'Seção', 'Grupo', 'Subgrupo', `Vendido ${p}d`, `Valor ${p}d (R$)`, 'Curva ABC', 'Participação (%)',
    'Média diária', 'Média mensal', 'Estoque', 'Custo (R$)', 'Valor em estoque (R$)', 'Cobertura (dias)', 'Giro', 'Situação', 'Tendência', 'Confiança', 'Última venda'];
  const linhas = r.linhas.map((l) => [
    l.codigo, l.descricao, l.unidade, l.secao, l.grupo, l.subgrupo, numBr(l.quantidade, 3), numBr(l.valor), l.abc, numBr(l.participacao),
    numBr(l.mediaDiaria, 3), numBr(l.mediaMensal, 2), numBr(l.estoque, 3), numBr(l.custo), numBr(l.valorEstoque), numBr(l.coberturaDias, 0),
    l.giro.nome, l.situacao.nome, l.tendencia || '', l.confianca, l.ultimaVenda ? l.ultimaVenda.split('-').reverse().join('/') : '',
  ].map(campo).join(';'));
  return '﻿' + [cab.map(campo).join(';'), ...linhas].join('\r\n');
}
