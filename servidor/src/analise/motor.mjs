// Motor de análise: junta os dados do banco local e aplica os cálculos de giro e classificação.
// - analisarTodos(): todos os produtos (cache "analises", usado na Visão geral, na classificação
//   relativa e, nas Etapas 2 e 3, nos relatórios por setor e de compras).
// - analisarProduto(): ficha completa de um produto (Consulta individual).
import { transacao } from '../db.mjs';
import { hoje as hojeNoFuso, somarDias, arred, agoraIso } from '../util.mjs';
import { analisarVendas } from './giro.mjs';
import { classificarGiro, avaliarSituacao, GIROS, SITUACOES } from './classificacao.mjs';
import { lerParametros } from './parametros.mjs';

function contexto(db, config) {
  const P = lerParametros(db);
  const hoje = hojeNoFuso(config.fuso);
  const ref = somarDias(hoje, -1);
  const inicio = somarDias(ref, -89);
  const sinc = new Set(db.prepare('SELECT data FROM vendas_dias WHERE data >= ? AND data <= ?').all(inicio, ref).map((r) => r.data));
  const primeiroDia = db.prepare('SELECT MIN(data) AS d FROM vendas_dias WHERE cupons > 0').get()?.d || null;
  const hojeSinc = db.prepare('SELECT sincronizado_em FROM vendas_dias WHERE data = ?').get(hoje)?.sincronizado_em || null;
  return { P, hoje, ref, inicio, sinc, primeiroDia, hojeSinc };
}

const vendidoHojeDe = (r) => r.vendidoHoje || 0;

function placeholders(n) { return Array(n).fill('?').join(','); }

function estoquesVendaveis(db, locais, produtoId = null) {
  const sql = `SELECT produto_id, SUM(saldo) AS saldo, MAX(sincronizado_em) AS sinc, MAX(atualizado_vf) AS vf
               FROM saldos WHERE local_id IN (${placeholders(locais.length)}) ${produtoId ? 'AND produto_id = ?' : ''} GROUP BY produto_id`;
  const linhas = db.prepare(sql).all(...locais, ...(produtoId ? [produtoId] : []));
  return new Map(linhas.map((l) => [l.produto_id, l]));
}

function valorComparacao(r, P) {
  if (r.demandaDiaria === null) return null;
  if (P.giroBase === 'valor') {
    const j = r.janelas[90];
    const precoMedio = j.vendido > 0 ? j.valor / j.vendido : 0;
    return r.demandaDiaria * precoMedio;
  }
  return r.demandaDiaria;
}

/** Analisa todos os produtos e grava o cache. Devolve um resumo. */
export function analisarTodos(db, config) {
  const t0 = Date.now();
  const C = contexto(db, config);
  const { P } = C;
  // Seções ignoradas (ex.: Apropriações/almoxarifado) ficam fora do cache: somem de indicadores, setor, famílias e compras.
  const ignoradas = new Set(P.secoesIgnoradas || []);
  const produtos = db.prepare(`SELECT id, secao_id, grupo_id, controla_estoque, estoque_minimo, estoque_maximo, data_inclusao, fora_de_linha FROM produtos`).all()
    .filter((p) => !ignoradas.has(p.secao_id));

  const vendas = new Map();
  for (const l of db.prepare('SELECT produto_id, data, quantidade, quantidade_oferta, valor FROM vendas_diarias WHERE data >= ? AND data <= ?').iterate(C.inicio, C.hoje)) {
    let m = vendas.get(l.produto_id);
    if (!m) vendas.set(l.produto_id, (m = new Map()));
    m.set(l.data, { q: l.quantidade, qo: l.quantidade_oferta, v: l.valor });
  }
  const semEstoque = new Map();
  for (const l of db.prepare('SELECT produto_id, data FROM estoque_diario WHERE data >= ? AND data <= ? AND saldo_max <= 0').iterate(C.inicio, C.ref)) {
    let s = semEstoque.get(l.produto_id);
    if (!s) semEstoque.set(l.produto_id, (s = new Set()));
    s.add(l.data);
  }
  const estoques = estoquesVendaveis(db, P.locaisVendaveis);
  const sincronizado = (d) => C.sinc.has(d);

  const resultados = [];
  for (const p of produtos) {
    const vend = vendas.get(p.id) || new Map();
    const est = estoques.get(p.id);
    const estoque = p.controla_estoque ? (est ? est.saldo : null) : null;
    const r = analisarVendas({
      ref: C.ref, hoje: C.hoje, vendas: vend, sincronizado,
      semEstoque: semEstoque.get(p.id), estoque, dataInclusao: p.data_inclusao,
      vendidoHoje: vend.get(C.hoje)?.q || 0, params: P,
    });
    resultados.push({ p, r, estoque, valor: valorComparacao(r, P) });
  }

  // Distribuições para a classificação relativa
  const porGrupo = new Map();
  const porSecao = new Map();
  for (const x of resultados) {
    if (!(x.valor > 0)) continue;
    const kg = `${x.p.secao_id}|${x.p.grupo_id}`;
    if (!porGrupo.has(kg)) porGrupo.set(kg, []);
    porGrupo.get(kg).push(x.valor);
    if (!porSecao.has(x.p.secao_id)) porSecao.set(x.p.secao_id, []);
    porSecao.get(x.p.secao_id).push(x.valor);
  }

  const agora = agoraIso();
  const contagem = { total: 0, baixoGiro: 0, excesso: 0, ruptura: 0, semEstoque: 0, precisaRepor: 0 };
  transacao(db, () => {
    db.exec('DELETE FROM analises');
    const ins = db.prepare(`INSERT INTO analises (produto_id, secao_id, grupo_id, estoque, demanda_diaria, vendido_30, vendido_90, valor_90,
      cobertura_dias, giro, situacao, baixo_giro, precisa_repor, confianca, tendencia, json, calculado_em)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const x of resultados) {
      const { p, r, estoque } = x;
      const grupo = porGrupo.get(`${p.secao_id}|${p.grupo_id}`) || [];
      const usarSecao = grupo.length < P.giroMinProdutosComparacao;
      const pares = usarSecao ? (porSecao.get(p.secao_id) || []) : grupo;
      const g = classificarGiro(x.valor, pares, { vendeu90: r.janelas[90].vendido > 0 || vendidoHojeDe(r) > 0, historicoIncompleto: r.janelas[90].diasSincronizados < 45, nivel: usarSecao ? 'SECAO' : 'GRUPO' }, P);
      const s = avaliarSituacao({
        estoque, controlaEstoque: !!p.controla_estoque, demanda: r.demandaDiaria, cobertura: r.cobertura,
        giro: g.giro, confianca: r.confianca, estoqueMinimo: p.estoque_minimo, estoqueMaximo: p.estoque_maximo,
        paradoComEstoque: r.paradoComEstoque,
      }, P);
      // Só entram nos indicadores os produtos com movimento ou estoque (o cadastro tem muitos inativos).
      const relevante = r.janelas[90].vendido > 0 || (estoque ?? 0) > 0;
      if (relevante) {
        contagem.total++;
        if (s.baixoGiro) contagem.baixoGiro++;
        if (s.situacao === 'EXCESSO') contagem.excesso++;
        if (s.situacao === 'RUPTURA') contagem.ruptura++;
        if (s.situacao === 'SEM_ESTOQUE' && r.demandaDiaria > 0) contagem.semEstoque++;
        if (s.precisaRepor) contagem.precisaRepor++;
      }
      ins.run(p.id, p.secao_id, p.grupo_id, estoque, r.demandaDiaria, r.janelas[30].vendido, r.janelas[90].vendido, r.janelas[90].valor,
        r.cobertura.dias, g.giro, s.situacao, s.baixoGiro ? 1 : 0, s.precisaRepor ? 1 : 0, r.confianca, r.tendencia.tipo,
        JSON.stringify({ relevante, etiquetas: s.etiquetas, criterioGiro: g.criterio, valorComparacao: x.valor }), agora);
    }
  });
  return { ...contagem, produtos: produtos.length, ms: Date.now() - t0, calculadoEm: agora };
}

/** Ficha completa de um produto. saldosAoVivo: linhas de saldo recém-lidas do VF (opcional). */
export function analisarProduto(db, config, produtoId) {
  const C = contexto(db, config);
  const { P } = C;
  const p = db.prepare('SELECT * FROM produtos WHERE id = ?').get(produtoId);
  if (!p) return null;

  const vend = new Map();
  for (const l of db.prepare('SELECT data, quantidade, quantidade_oferta, valor FROM vendas_diarias WHERE produto_id = ? AND data >= ? AND data <= ?').all(produtoId, C.inicio, C.hoje)) {
    vend.set(l.data, { q: l.quantidade, qo: l.quantidade_oferta, v: l.valor });
  }
  const semEstoque = new Set(db.prepare('SELECT data FROM estoque_diario WHERE produto_id = ? AND data >= ? AND data <= ? AND saldo_max <= 0').all(produtoId, C.inicio, C.ref).map((l) => l.data));
  const saldos = db.prepare(`SELECT s.local_id, l.descricao, s.saldo, s.atualizado_vf, s.sincronizado_em FROM saldos s LEFT JOIN locais l ON l.id = s.local_id WHERE s.produto_id = ? ORDER BY s.local_id`).all(produtoId);
  const vendaveis = saldos.filter((s) => P.locaisVendaveis.includes(s.local_id));
  const estoque = p.controla_estoque ? (vendaveis.length ? vendaveis.reduce((a, s) => a + s.saldo, 0) : null) : null;

  const vendidoHoje = vend.get(C.hoje)?.q || 0;
  const r = analisarVendas({
    ref: C.ref, hoje: C.hoje, vendas: vend, sincronizado: (d) => C.sinc.has(d), semEstoque, estoque,
    dataInclusao: p.data_inclusao, vendidoHoje, params: P,
  });

  // Classificação relativa: usa o cache dos outros produtos do grupo (ou da seção)
  const valor = valorComparacao(r, P);
  const outros = (where, args) => db.prepare(`SELECT produto_id, demanda_diaria, vendido_90, valor_90 FROM analises WHERE ${where} AND demanda_diaria > 0 AND produto_id <> ?`).all(...args, produtoId)
    .map((a) => (P.giroBase === 'valor' ? a.demanda_diaria * (a.vendido_90 > 0 ? a.valor_90 / a.vendido_90 : 0) : a.demanda_diaria));
  let pares = outros('secao_id = ? AND grupo_id = ?', [p.secao_id, p.grupo_id]);
  let nivel = 'GRUPO';
  if (pares.length + 1 < P.giroMinProdutosComparacao) { pares = outros('secao_id = ?', [p.secao_id]); nivel = 'SECAO'; }
  if (valor > 0) pares.push(valor);
  const g = classificarGiro(valor, pares, { vendeu90: r.janelas[90].vendido > 0 || vendidoHojeDe(r) > 0, historicoIncompleto: r.janelas[90].diasSincronizados < 45, nivel }, P);
  const s = avaliarSituacao({
    estoque, controlaEstoque: !!p.controla_estoque, demanda: r.demandaDiaria, cobertura: r.cobertura, giro: g.giro,
    confianca: r.confianca, estoqueMinimo: p.estoque_minimo, estoqueMaximo: p.estoque_maximo, paradoComEstoque: r.paradoComEstoque,
  }, P);

  // Vendas por semana (12 semanas completas até ontem) e por mês (todo o histórico baixado)
  const semanas = [];
  for (let w = 11; w >= 0; w--) {
    const fim = somarDias(C.ref, -7 * w);
    const ini = somarDias(fim, -6);
    const dias = r.serie.filter((d) => d.data >= ini && d.data <= fim);
    semanas.push({ inicio: ini, fim, quantidade: arred(dias.reduce((a, d) => a + d.q, 0), 3), oferta: arred(dias.reduce((a, d) => a + d.qo, 0), 3), completa: dias.every((d) => d.sinc), falta: dias.some((d) => d.falta) });
  }
  const meses = db.prepare(`SELECT substr(data,1,7) AS mes, SUM(quantidade) AS quantidade, SUM(valor) AS valor FROM vendas_diarias WHERE produto_id = ? GROUP BY mes ORDER BY mes`).all(produtoId)
    .map((m) => ({ mes: m.mes, quantidade: arred(m.quantidade, 3), valor: arred(m.valor, 2) }));

  const secao = db.prepare('SELECT descricao FROM secoes WHERE id = ?').get(p.secao_id)?.descricao || null;
  const grupo = db.prepare('SELECT descricao FROM grupos WHERE secao_id = ? AND id = ?').get(p.secao_id, p.grupo_id)?.descricao || null;
  const subgrupo = p.subgrupo_id ? db.prepare('SELECT descricao FROM subgrupos WHERE secao_id = ? AND grupo_id = ? AND id = ?').get(p.secao_id, p.grupo_id, p.subgrupo_id)?.descricao || null : null;
  const codigos = db.prepare('SELECT codigo, tipo, fator FROM codigos WHERE produto_id = ? ORDER BY (tipo = \'EAN\') DESC, codigo').all(produtoId);
  const preco = db.prepare('SELECT preco_venda, preco_oferta, custo, atualizado_em FROM precos WHERE produto_id = ?').get(produtoId) || null;
  const familia = p.familia_id ? db.prepare('SELECT id, descricao FROM familias WHERE id = ?').get(p.familia_id) || null : null;

  return {
    produto: {
      id: p.id,
      codigoInterno: p.codigo_interno || String(p.id),
      descricao: p.descricao,
      codigos: codigos.map((c) => ({ codigo: c.codigo, tipo: c.tipo, fator: c.fator })),
      secao: { id: p.secao_id, descricao: secao },
      grupo: { id: p.grupo_id, descricao: grupo },
      subgrupo: p.subgrupo_id ? { id: p.subgrupo_id, descricao: subgrupo } : null,
      familia,
      unidade: p.unidade,
      foraDeLinha: !!p.fora_de_linha,
      controlaEstoque: !!p.controla_estoque,
      estoqueMinimo: p.estoque_minimo,
      estoqueMaximo: p.estoque_maximo,
      dataInclusao: p.data_inclusao,
      preco: preco && { venda: preco.preco_venda, oferta: preco.preco_oferta > 0 ? preco.preco_oferta : null, atualizadoEm: preco.atualizado_em },
    },
    estoque: {
      vendavel: estoque,
      locaisVendaveis: P.locaisVendaveis,
      porLocal: saldos.map((s) => ({ localId: s.local_id, local: s.descricao || `Local ${s.local_id}`, saldo: s.saldo, vendavel: P.locaisVendaveis.includes(s.local_id), atualizadoVf: s.atualizado_vf, lidoEm: s.sincronizado_em })),
      lidoEm: saldos.reduce((m, s) => (s.sincronizado_em > m ? s.sincronizado_em : m), '') || null,
    },
    vendas: {
      hoje: arred(vendidoHoje, 3),
      hojeAtualizadoEm: C.hojeSinc,
      referencia: C.ref,
      janelas: r.janelas,
      semanas,
      meses,
      serie: r.serie,
      historicoDesde: C.primeiroDia,
    },
    analise: {
      demandaDiaria: r.demandaDiaria,
      mediaSemanal: r.mediaSemanal,
      mediaMensal: r.mediaMensal,
      baseDemanda: r.baseDemanda,
      tendencia: r.tendencia,
      irregularidade: r.irregularidade,
      oferta: r.oferta,
      falta: r.falta,
      paradoComEstoque: r.paradoComEstoque,
      ultimaVenda: r.ultimaVenda,
      diasSemVenda: r.diasSemVenda,
      confianca: r.confianca,
      cobertura: r.cobertura,
      giro: { codigo: g.giro, nome: GIROS[g.giro], criterio: g.criterio, posicao: g.posicao, total: g.total },
      situacao: { codigo: s.situacao, nome: SITUACOES[s.situacao], etiquetas: s.etiquetas, precisaRepor: s.precisaRepor, limiteRupturaDias: s.limiteRuptura },
      avisos: r.avisos,
    },
    parametros: { prazoReposicaoDias: P.prazoReposicaoDias, diasSeguranca: P.diasSeguranca, diasAtencao: P.diasAtencao, diasExcesso: P.diasExcesso },
  };
}
