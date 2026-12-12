// Recomendação de compras (Etapa 3).
//
// Para cada produto (SKU):
//   estoque alvo  = demanda diária × (prazo de entrega + dias de segurança + cobertura alvo)
//   necessidade   = estoque alvo − estoque disponível (nunca negativo) − pedidos em aberto
// Numa família aprovada, as SKUs se substituem: a necessidade é calculada com a soma de tudo
// (o excesso de uma SKU cobre a falta de outra) e depois dividida entre as SKUs que estão abaixo do alvo,
// na proporção do que falta em cada uma. Cada parte é arredondada para cima no múltiplo da embalagem
// e respeita a quantidade mínima de compra.
//
// Prazo, segurança, cobertura alvo, múltiplo e mínimo vêm, nesta ordem: do produto (tela Compras),
// do fornecedor (tela Compras), do cadastro do VF (prazo do fornecedor, dias de segurança do produto,
// embalagem da última nota de entrada) e, por fim, das Configurações. Nunca são inventados.
import { hoje as hojeNoFuso, somarDias, arred, normalizarTexto } from '../util.mjs';
import { lerParametros } from '../analise/parametros.mjs';
import { GIROS, SITUACOES } from '../analise/classificacao.mjs';

const PEDIDO_FECHADO = new Set(['FECHADO', 'CANCELADO', 'ATENDIDO', 'FINALIZADO', 'CONCLUIDO', 'ENCERRADO', 'RECEBIDO']);
const ITEM_FECHADO = new Set(['CANCELADO', 'ATENDIDO', 'RECEBIDO', 'EXCLUIDO']);

/** Arredonda para cima no múltiplo (com tolerância para não comprar uma caixa a mais por 0,0001). */
export function arredondarMultiplo(qtd, multiplo = 1) {
  if (!(qtd > 0)) return 0;
  const m = multiplo > 0 ? multiplo : 1;
  return arred(Math.ceil(qtd / m - 1e-9) * m, 3);
}

/**
 * Cálculo puro de uma unidade de compra (uma família ou um produto sozinho).
 * skus: [{ id, demanda, estoque, pedidos, prazo, seguranca, alvo, multiplo, minimo }]
 */
export function calcularUnidade(skus) {
  const linhas = skus.map((s) => {
    const d = s.demanda > 0 ? s.demanda : 0;
    const disponivel = Math.max(0, s.estoque ?? 0) + (s.pedidos || 0);
    const estoqueAlvo = d * (s.prazo + s.seguranca + s.alvo);
    return { ...s, d, disponivel, estoqueAlvo, falta: Math.max(0, estoqueAlvo - disponivel) };
  });
  const alvoTotal = linhas.reduce((a, l) => a + l.estoqueAlvo, 0);
  const dispTotal = linhas.reduce((a, l) => a + l.disponivel, 0);
  const necessidade = Math.max(0, alvoTotal - dispTotal);
  const somaFaltas = linhas.reduce((a, l) => a + l.falta, 0);
  for (const l of linhas) {
    const parte = necessidade > 0 && somaFaltas > 0 ? (l.falta / somaFaltas) * necessidade : 0;
    let sug = arredondarMultiplo(parte, l.multiplo);
    if (sug > 0 && l.minimo > 0 && sug < l.minimo) sug = arredondarMultiplo(l.minimo, l.multiplo);
    l.necessidade = arred(parte, 3);
    l.sugestao = sug;
  }
  return { linhas, necessidade: arred(necessidade, 3), alvoTotal: arred(alvoTotal, 3), dispTotal: arred(dispTotal, 3) };
}

function urgencia(cobertura, prazo, seguranca) {
  if (cobertura === null) return 'NORMAL';
  if (cobertura < prazo) return 'URGENTE';            // acaba antes de a compra chegar
  if (cobertura < prazo + seguranca) return 'ALTA';   // chega, mas sem folga
  return 'NORMAL';
}
const ORDEM_URGENCIA = { URGENTE: 0, ALTA: 1, NORMAL: 2 };

function carregar(db, config, P) {
  const hoje = hojeNoFuso(config.fuso);
  const produtos = db.prepare(`SELECT p.id, p.codigo_interno, p.descricao, p.busca, p.unidade, p.secao_id, p.grupo_id, p.subgrupo_id, p.dias_seguranca,
      p.estoque_minimo, p.fora_de_linha, p.controla_estoque,
      a.estoque, a.demanda_diaria, a.vendido_30, a.vendido_90, a.cobertura_dias, a.giro, a.situacao, a.confianca, a.tendencia,
      pr.custo,
      (SELECT c.codigo_norm FROM codigos c WHERE c.produto_id = p.id AND c.tipo = 'EAN' ORDER BY (COALESCE(c.fator, 1) <> 1), LENGTH(c.codigo_norm) DESC LIMIT 1) AS ean
    FROM produtos p JOIN analises a ON a.produto_id = p.id LEFT JOIN precos pr ON pr.produto_id = p.id
    WHERE (a.vendido_90 > 0 OR a.estoque > 0)`).all();

  // Última compra de cada produto (nota de entrada mais recente)
  const ultima = new Map();
  const historicoCustos = new Map(); // produto -> últimas compras (mais recente primeiro), uma por nota
  for (const c of db.prepare(`SELECT produto_id, fornecedor_id, nota_id, data, numero_nota, unidade, itens_unidade, quantidade, quantidade_total, custo_unitario
      FROM compras_itens ORDER BY data, nota_id`).iterate()) {
    ultima.set(c.produto_id, c);
    if (!(c.custo_unitario > 0)) continue;
    const h = historicoCustos.get(c.produto_id) || [];
    if (h[0]?.nota_id === c.nota_id) continue;
    h.unshift(c);
    if (h.length > 3) h.pop();
    historicoCustos.set(c.produto_id, h);
  }

  const pedidos = new Map();
  if (P.considerarPedidosAbertos) {
    const limite = somarDias(hoje, -P.pedidosValidadeDias);
    for (const i of db.prepare('SELECT * FROM pedidos_itens').iterate()) {
      if (PEDIDO_FECHADO.has(String(i.status || '').toUpperCase()) || ITEM_FECHADO.has(String(i.status_item || '').toUpperCase())) continue;
      if (i.data_entrega && i.data_entrega < limite) continue; // pedido velho esquecido "em aberto" não conta
      const aberto = (i.quantidade_total || 0) - (i.quantidade_atendida || 0) - (i.quantidade_cancelada || 0);
      if (aberto > 0) pedidos.set(i.produto_id, (pedidos.get(i.produto_id) || 0) + aberto);
    }
  }

  const fornecedores = new Map(db.prepare('SELECT * FROM fornecedores').all().map((f) => [f.id, f]));
  const params = { FORNECEDOR: new Map(), PRODUTO: new Map() };
  for (const p of db.prepare('SELECT * FROM parametros_compra').all()) params[p.tipo]?.set(p.ref_id, p);

  const familiaDe = new Map();
  const familias = new Map();
  for (const f of db.prepare(`SELECT f.id, f.nome, f.origem, fi.produto_id FROM familias_compra f JOIN familia_itens fi ON fi.familia_id = f.id
      WHERE f.status = 'APROVADA' ORDER BY f.id`).iterate()) {
    if (familiaDe.has(f.produto_id)) continue; // um produto fica numa família só (a mais antiga)
    familiaDe.set(f.produto_id, f.id);
    familias.set(f.id, { id: f.id, nome: f.nome, origem: f.origem });
  }
  const nomes = {
    secao: new Map(db.prepare('SELECT id, descricao FROM secoes').all().map((s) => [s.id, s.descricao])),
    grupo: new Map(db.prepare('SELECT secao_id, id, descricao FROM grupos').all().map((g) => [`${g.secao_id}|${g.id}`, g.descricao])),
  };
  return { hoje, produtos, ultima, historicoCustos, pedidos, fornecedores, params, familiaDe, familias, nomes };
}

/** Parâmetros efetivos de um produto, com a origem de cada um (para mostrar na tela). */
function parametrosDoProduto(p, compra, D, P) {
  const pp = D.params.PRODUTO.get(p.id) || {};
  const fornecedorId = compra?.fornecedor_id ?? null;
  const pf = fornecedorId ? D.params.FORNECEDOR.get(fornecedorId) || {} : {};
  const fv = fornecedorId ? D.fornecedores.get(fornecedorId) : null;
  const escolher = (...opcoes) => opcoes.find(([v]) => v !== null && v !== undefined && Number.isFinite(Number(v)) && Number(v) >= 0 && v !== '') || [null, null];
  const [prazo, origemPrazo] = escolher([pp.prazo_entrega, 'produto'], [pf.prazo_entrega, 'fornecedor'], [fv?.prazo_entrega > 0 ? fv.prazo_entrega : null, 'cadastro do fornecedor no VF'], [P.prazoReposicaoDias, 'padrão']);
  const [seguranca, origemSeg] = escolher([pp.dias_seguranca, 'produto'], [pf.dias_seguranca, 'fornecedor'], [p.dias_seguranca > 0 ? p.dias_seguranca : null, 'cadastro do produto no VF'], [P.diasSeguranca, 'padrão']);
  const [alvo, origemAlvo] = escolher([pp.cobertura_alvo, 'produto'], [pf.cobertura_alvo, 'fornecedor'], [P.coberturaAlvoDias, 'padrão']);
  const [multiplo, origemMult] = escolher([pp.multiplo > 0 ? pp.multiplo : null, 'produto'], [compra?.itens_unidade > 1 ? compra.itens_unidade : null, 'embalagem da última compra'], [1, 'unidade']);
  const [minimo] = escolher([pp.minimo, 'produto'], [0, 'padrão']);
  return {
    prazo: Number(prazo), seguranca: Number(seguranca), alvo: Number(alvo), multiplo: Number(multiplo), minimo: Number(minimo),
    origem: { prazo: origemPrazo, seguranca: origemSeg, alvo: origemAlvo, multiplo: origemMult },
    fornecedorId, temParametroProduto: !!D.params.PRODUTO.get(p.id),
  };
}

export function recomendarCompras(db, config, q) {
  const P = lerParametros(db);
  const D = carregar(db, config, P);
  const inteiro = (v) => (v === null || v === '' || v === undefined || !Number.isInteger(Number(v)) ? null : Number(v));
  const f = {
    secao: inteiro(q.get('secao')), grupo: inteiro(q.get('grupo')), subgrupo: inteiro(q.get('subgrupo')),
    fornecedor: inteiro(q.get('fornecedor')), busca: normalizarTexto(q.get('busca') || ''),
    mostrar: q.get('mostrar') === 'todos' ? 'todos' : 'comprar',
  };

  // Monta as unidades de compra
  const unidades = new Map();
  for (const p of D.produtos) {
    if (p.fora_de_linha || !p.controla_estoque) continue;
    const compra = D.ultima.get(p.id) || null;
    const par = parametrosDoProduto(p, compra, D, P);
    const chave = D.familiaDe.has(p.id) ? `F${D.familiaDe.get(p.id)}` : `P${p.id}`;
    if (!unidades.has(chave)) unidades.set(chave, []);
    unidades.get(chave).push({ p, compra, par });
  }

  const resultado = [];
  for (const [chave, itens] of unidades) {
    // filtros: a unidade entra se alguma SKU combinar
    const combina = itens.some(({ p, compra }) => (f.secao === null || p.secao_id === f.secao)
      && (f.grupo === null || p.grupo_id === f.grupo) && (f.subgrupo === null || p.subgrupo_id === f.subgrupo)
      && (f.fornecedor === null || compra?.fornecedor_id === f.fornecedor));
    if (!combina) continue;
    if (f.busca) {
      const palavras = f.busca.split(' ').filter(Boolean);
      const familia = chave.startsWith('F') ? normalizarTexto(D.familias.get(Number(chave.slice(1))).nome) : '';
      if (!itens.some(({ p }) => palavras.every((w) => p.busca.includes(w) || familia.includes(w) || String(p.codigo_interno || p.id) === w))) continue;
    }
    if (!itens.some(({ p }) => p.demanda_diaria > 0)) continue; // nada vende: não há o que recomendar

    const calc = calcularUnidade(itens.map(({ p, par }) => ({
      id: p.id, demanda: p.demanda_diaria, estoque: p.estoque, pedidos: D.pedidos.get(p.id) || 0,
      prazo: par.prazo, seguranca: par.seguranca, alvo: par.alvo, multiplo: par.multiplo, minimo: par.minimo,
    })));
    const porId = new Map(itens.map((x) => [x.p.id, x]));
    const demanda = calc.linhas.reduce((a, l) => a + l.d, 0);
    const estoque = calc.linhas.reduce((a, l) => a + Math.max(0, l.estoque ?? 0), 0);
    const cobertura = demanda > 0 ? estoque / demanda : null;
    const prazoMax = Math.max(...calc.linhas.map((l) => l.prazo));
    const segMax = Math.max(...calc.linhas.map((l) => l.seguranca));
    const skus = calc.linhas.map((l) => {
      const { p, compra, par } = porId.get(l.id);
      // custo do cadastro do VF primeiro (a nota às vezes traz o preço da caixa na linha da unidade)
      const custo = p.custo > 0 ? p.custo : compra?.custo_unitario > 0 ? compra.custo_unitario : null;
      const forn = par.fornecedorId ? D.fornecedores.get(par.fornecedorId) : null;
      const custos = resumoCustos(p.custo, D.historicoCustos.get(p.id) || [], D.fornecedores);
      const avisos = [];
      if ((p.estoque ?? 0) < 0) avisos.push('Saldo negativo no VF: conferir o estoque (contado como zero).');
      if (['BAIXA', 'INSUFICIENTE'].includes(p.confianca) && l.d > 0) avisos.push('Previsão pouco confiável (pouco histórico ou venda irregular).');
      if (p.tendencia === 'ALTA') avisos.push('Vendas em alta nos últimos 30 dias.');
      if (p.tendencia === 'QUEDA') avisos.push('Vendas em queda nos últimos 30 dias.');
      if (l.pedidos > 0) avisos.push(`Já há ${arred(l.pedidos, 3)} em pedido de compra aberto no VF.`);
      if (!compra) avisos.push('Sem nota de entrada no período: fornecedor e embalagem desconhecidos.');
      return {
        id: p.id, codigo: p.codigo_interno || String(p.id), ean: p.ean || null, descricao: p.descricao, unidade: p.unidade,
        secao: D.nomes.secao.get(p.secao_id) || null, grupo: D.nomes.grupo.get(`${p.secao_id}|${p.grupo_id}`) || null,
        demandaDiaria: arred(l.d, 3), vendido30: p.vendido_30, estoque: p.estoque, pedidos: arred(l.pedidos, 3),
        coberturaDias: l.d > 0 ? arred(Math.max(0, p.estoque ?? 0) / l.d, 1) : null,
        estoqueAlvo: arred(l.estoqueAlvo, 2), necessidade: l.necessidade, sugestao: l.sugestao,
        embalagens: par.multiplo > 1 ? arred(l.sugestao / par.multiplo, 2) : null,
        coberturaDepois: l.d > 0 ? arred((Math.max(0, p.estoque ?? 0) + l.pedidos + l.sugestao) / l.d, 0) : null,
        custo, valor: custo && l.sugestao ? arred(custo * l.sugestao, 2) : null, custos,
        parametros: { prazo: par.prazo, seguranca: par.seguranca, alvo: par.alvo, multiplo: par.multiplo, minimo: par.minimo, origem: par.origem, doProduto: par.temParametroProduto },
        fornecedor: forn ? { id: forn.id, nome: forn.fantasia || forn.nome } : par.fornecedorId ? { id: par.fornecedorId, nome: `Fornecedor ${par.fornecedorId}` } : null,
        ultimaCompra: compra ? { data: compra.data, nota: compra.numero_nota, quantidade: compra.quantidade, unidade: compra.unidade, itensUnidade: compra.itens_unidade, total: compra.quantidade_total } : null,
        giro: { codigo: p.giro, nome: GIROS[p.giro] }, situacao: { codigo: p.situacao, nome: SITUACOES[p.situacao] },
        confianca: p.confianca, tendencia: p.tendencia, avisos,
      };
    }).sort((a, b) => b.demandaDiaria - a.demandaDiaria);

    const sugestao = arred(skus.reduce((a, s) => a + s.sugestao, 0), 3);
    if (f.mostrar === 'comprar' && !(sugestao > 0)) continue;
    const familia = chave.startsWith('F') ? D.familias.get(Number(chave.slice(1))) : null;
    const unidade = skus[0].unidade;
    resultado.push({
      chave, tipo: familia ? 'FAMILIA' : 'PRODUTO', familia,
      nome: familia ? familia.nome : skus[0].descricao,
      unidade: skus.every((s) => s.unidade === unidade) ? unidade : null,
      demandaDiaria: arred(demanda, 3), estoque: arred(estoque, 3), coberturaDias: cobertura === null ? null : arred(cobertura, 1),
      necessidade: calc.necessidade, sugestao,
      valor: arred(skus.reduce((a, s) => a + (s.valor || 0), 0), 2), semCusto: skus.some((s) => s.sugestao > 0 && !s.custo),
      urgencia: urgencia(cobertura, prazoMax, segMax),
      conferirEstoque: skus.some((s) => (s.estoque ?? 0) < 0),
      confiancaBaixa: skus.every((s) => !(s.demandaDiaria > 0) || ['BAIXA', 'INSUFICIENTE'].includes(s.confianca)),
      fornecedores: [...new Map(skus.filter((s) => s.fornecedor).map((s) => [s.fornecedor.id, s.fornecedor])).values()],
      skus,
    });
  }
  resultado.sort((a, b) => ORDEM_URGENCIA[a.urgencia] - ORDEM_URGENCIA[b.urgencia] || b.valor - a.valor || b.demandaDiaria - a.demandaDiaria);

  const comCompra = resultado.filter((u) => u.sugestao > 0);
  const porFornecedor = new Map();
  for (const u of comCompra) for (const s of u.skus) {
    if (!(s.sugestao > 0)) continue;
    const k = s.fornecedor?.id ?? 0;
    const x = porFornecedor.get(k) || { id: s.fornecedor?.id ?? null, nome: s.fornecedor?.nome || 'Sem fornecedor identificado', itens: 0, valor: 0 };
    x.itens++;
    x.valor += s.valor || 0;
    porFornecedor.set(k, x);
  }
  return {
    filtros: f,
    parametros: { prazoReposicaoDias: P.prazoReposicaoDias, diasSeguranca: P.diasSeguranca, coberturaAlvoDias: P.coberturaAlvoDias, considerarPedidosAbertos: P.considerarPedidosAbertos },
    resumo: {
      unidades: comCompra.length,
      skus: comCompra.reduce((a, u) => a + u.skus.filter((s) => s.sugestao > 0).length, 0),
      valor: arred(comCompra.reduce((a, u) => a + u.valor, 0), 2),
      urgentes: comCompra.filter((u) => u.urgencia === 'URGENTE').length,
      familias: comCompra.filter((u) => u.tipo === 'FAMILIA').length,
      porFornecedor: [...porFornecedor.values()].map((x) => ({ ...x, valor: arred(x.valor, 2) })).sort((a, b) => b.valor - a.valor),
    },
    total: resultado.length,
    unidades: resultado.slice(0, 400),
    limitado: resultado.length > 400,
    dadosCompras: {
      notas: db.prepare('SELECT COUNT(DISTINCT nota_id) n, MIN(data) de, MAX(data) ate FROM compras_itens').get(),
      fornecedores: D.fornecedores.size,
    },
  };
}

/** Fornecedores com produtos comprados no período e os parâmetros de compra de cada um. */
export function listarFornecedores(db) {
  const P = lerParametros(db);
  const params = new Map(db.prepare("SELECT * FROM parametros_compra WHERE tipo = 'FORNECEDOR'").all().map((p) => [p.ref_id, p]));
  return {
    padroes: { prazo: P.prazoReposicaoDias, seguranca: P.diasSeguranca, alvo: P.coberturaAlvoDias },
    fornecedores: db.prepare(`SELECT f.id, COALESCE(NULLIF(f.fantasia, ''), f.nome) AS nome, f.nome AS razao, f.prazo_entrega,
        COUNT(DISTINCT c.produto_id) AS produtos, MAX(c.data) AS ultimaCompra, COUNT(DISTINCT c.nota_id) AS notas
      FROM fornecedores f JOIN compras_itens c ON c.fornecedor_id = f.id GROUP BY f.id ORDER BY notas DESC, nome`).all()
      .map((f) => {
        const p = params.get(f.id) || {};
        return { ...f, parametros: { prazo: p.prazo_entrega ?? null, seguranca: p.dias_seguranca ?? null, alvo: p.cobertura_alvo ?? null } };
      }),
  };
}

/** Grava (ou apaga, quando tudo vem vazio) os parâmetros de um fornecedor ou produto. */
export function gravarParametrosCompra(db, corpo, usuario) {
  const tipo = String(corpo.tipo || '').toUpperCase();
  if (!['FORNECEDOR', 'PRODUTO'].includes(tipo)) throw new Error('Tipo inválido.');
  const refId = Number(corpo.refId);
  if (!Number.isInteger(refId) || refId <= 0) throw new Error('Fornecedor ou produto inválido.');
  const valor = (v, nome, max = 3650) => {
    if (v === null || v === undefined || String(v).trim() === '') return null;
    const n = Number(String(v).replace(',', '.'));
    if (!Number.isFinite(n) || n < 0 || n > max) throw new Error(`${nome}: valor inválido.`);
    return n;
  };
  const v = {
    prazo: valor(corpo.prazoEntrega, 'Prazo de entrega', 365), seg: valor(corpo.diasSeguranca, 'Dias de segurança', 365),
    alvo: valor(corpo.coberturaAlvo, 'Cobertura alvo', 365), mult: valor(corpo.multiplo, 'Múltiplo', 100000), min: valor(corpo.minimo, 'Mínimo', 1000000),
  };
  if (v.mult === 0) throw new Error('Múltiplo deve ser maior que zero.');
  if (Object.values(v).every((x) => x === null)) {
    db.prepare('DELETE FROM parametros_compra WHERE tipo = ? AND ref_id = ?').run(tipo, refId);
    return { removido: true };
  }
  db.prepare(`INSERT INTO parametros_compra (tipo, ref_id, prazo_entrega, dias_seguranca, cobertura_alvo, multiplo, minimo, alterado_em, alterado_por)
    VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(tipo, ref_id) DO UPDATE SET prazo_entrega=excluded.prazo_entrega, dias_seguranca=excluded.dias_seguranca,
    cobertura_alvo=excluded.cobertura_alvo, multiplo=excluded.multiplo, minimo=excluded.minimo, alterado_em=excluded.alterado_em, alterado_por=excluded.alterado_por`)
    .run(tipo, refId, v.prazo, v.seg, v.alvo, v.mult, v.min, new Date().toISOString(), usuario || null);
  return { ok: true };
}

/**
 * Custos para mostrar na compra: o do cadastro do VF e os das últimas notas de entrada (até 3).
 * Uma nota com custo muito diferente do VF (mais de 2,5 vezes ou menos de 40%) costuma ser o preço da caixa
 * lançado na linha da unidade: fica marcada para conferir e não entra na variação.
 */
export function resumoCustos(custoVf, historico, fornecedores = new Map()) {
  const vf = custoVf > 0 ? arred(custoVf, 4) : null;
  const compras = historico.map((c) => {
    const f = fornecedores.get(c.fornecedor_id);
    const estranho = vf ? c.custo_unitario > vf * 2.5 || c.custo_unitario < vf * 0.4 : false;
    return { data: c.data, valor: arred(c.custo_unitario, 4), nota: c.numero_nota || null, fornecedor: f ? (f.fantasia || f.nome) : null, conferir: estranho };
  });
  const bons = compras.filter((c) => !c.conferir);
  const variacao = bons.length >= 2 && bons[1].valor > 0 ? arred(((bons[0].valor - bons[1].valor) / bons[1].valor) * 100, 1) : null;
  return { vf, ultimo: compras[0] || null, compras, variacao };
}
