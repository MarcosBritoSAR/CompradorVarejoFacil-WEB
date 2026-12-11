import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analisarVendas, calcularCobertura } from '../src/analise/giro.mjs';
import { classificarGiro, avaliarSituacao } from '../src/analise/classificacao.mjs';
import { PADROES } from '../src/analise/parametros.mjs';
import { somarDias } from '../src/util.mjs';

const REF = '2026-12-09';
const HOJE = '2026-12-10';
const todos = () => true;

/** vendas: função (i) => quantidade, onde i = 0 é ontem e i = 89 é 90 dias atrás */
function serie(fn, { oferta = () => 0 } = {}) {
  const m = new Map();
  for (let i = 0; i < 90; i++) {
    const q = fn(i);
    if (q) m.set(somarDias(REF, -i), { q, qo: oferta(i), v: q * 10 });
  }
  return m;
}
const analisar = (vendas, extra = {}) => analisarVendas({ ref: REF, hoje: HOJE, vendas, sincronizado: todos, estoque: 10, params: PADROES, ...extra });

test('exemplos do pedido: 10 un. a 1/dia = 10 dias; a 0,1/dia = 100 dias', () => {
  assert.equal(calcularCobertura(10, 1, HOJE).dias, 10);
  assert.equal(calcularCobertura(10, 0.1, HOJE).dias, 100);
  assert.equal(calcularCobertura(10, 0.1, HOJE).meses, 3.3);
  assert.equal(calcularCobertura(10, 1, HOJE).dataPrevista, '2026-12-20');
});

test('sem vendas: nunca divide por zero nem devolve infinito', () => {
  const r = analisar(new Map());
  assert.equal(r.demandaDiaria, 0);
  assert.equal(r.cobertura.status, 'SEM_DEMANDA');
  assert.equal(r.cobertura.dias, null);
  assert.equal(r.confianca, 'INSUFICIENTE');
  assert.match(r.cobertura.mensagem, /Não há vendas suficientes/);
});

test('estoque zero e negativo', () => {
  assert.equal(calcularCobertura(0, 2, HOJE).status, 'SEM_ESTOQUE');
  assert.equal(calcularCobertura(-5, 2, HOJE).status, 'NEGATIVO');
  assert.equal(calcularCobertura(null, 2, HOJE).status, 'SEM_INFORMACAO');
});

test('venda constante de 2/dia: janelas, médias, tendência estável e confiança alta', () => {
  const r = analisar(serie(() => 2), { estoque: 40 });
  assert.equal(r.janelas[7].vendido, 14);
  assert.equal(r.janelas[15].vendido, 30);
  assert.equal(r.janelas[30].vendido, 60);
  assert.equal(r.janelas[90].vendido, 180);
  assert.equal(r.demandaDiaria, 2);
  assert.equal(r.mediaSemanal, 14);
  assert.equal(r.mediaMensal, 60);
  assert.equal(r.tendencia.tipo, 'ESTAVEL');
  assert.equal(r.confianca, 'ALTA');
  assert.equal(r.cobertura.dias, 20);
  assert.equal(r.irregularidade.tipo, 'REGULAR');
});

test('tendência de alta: vendeu mais nos últimos 30 dias', () => {
  const r = analisar(serie((i) => (i < 30 ? 4 : 1)));
  assert.equal(r.tendencia.tipo, 'ALTA');
  // demanda pondera 30/60/90: 0,5*4 + 0,3*2,5 + 0,2*2 = 3,15
  assert.equal(r.demandaDiaria, 3.15);
});

test('tendência de queda', () => {
  const r = analisar(serie((i) => (i < 30 ? 1 : 4)));
  assert.equal(r.tendencia.tipo, 'QUEDA');
});

test('falta de mercadoria no meio do período sai da média', () => {
  // vende 3/dia, mas ficou 12 dias sem vender (dias 40 a 51 atrás)
  const r = analisar(serie((i) => (i >= 40 && i < 52 ? 0 : 3)));
  assert.equal(r.falta.diasExcluidos, 12);
  assert.equal(r.janelas[90].media, 3);
  assert.equal(r.demandaDiaria, 3);
  assert.ok(r.avisos.some((a) => /Provável falta de mercadoria/.test(a)));
});

test('parou de vender e ainda tem estoque: não é falta, é alerta de produto parado', () => {
  const r = analisar(serie((i) => (i < 10 ? 0 : 3)), { estoque: 50 });
  assert.equal(r.falta.diasExcluidos, 0);
  assert.equal(r.paradoComEstoque.dias, 10);
  assert.ok(r.avisos.some((a) => /Sem vendas há 10 dias/.test(a)));
});

test('parou de vender e está sem estoque: é falta (não derruba a demanda)', () => {
  const r = analisar(serie((i) => (i < 10 ? 0 : 3)), { estoque: 0 });
  assert.equal(r.falta.diasExcluidos, 10);
  assert.equal(r.demandaDiaria, 3);
  assert.equal(r.cobertura.status, 'SEM_ESTOQUE');
});

test('foto diária sem estoque exclui o dia, mas não se houve venda nele', () => {
  const sem = new Set([somarDias(REF, -1), somarDias(REF, -2), somarDias(REF, -5)]);
  const r = analisar(serie((i) => (i === 5 ? 2 : i === 1 || i === 2 ? 0 : 2)), { semEstoque: sem });
  assert.equal(r.falta.periodos.filter((p) => p.origem === 'FOTO_ESTOQUE').reduce((a, p) => a + p.dias, 0), 2);
  assert.equal(r.janelas[7].diasValidos, 5);
});

test('venda esporádica reduz a confiança e gera aviso', () => {
  const r = analisar(serie((i) => (i % 9 === 0 ? 1 : 0)));
  assert.equal(r.irregularidade.tipo, 'ESPORADICA');
  assert.notEqual(r.confianca, 'ALTA');
});

test('influência de oferta gera alerta e média sem oferta', () => {
  const r = analisar(serie(() => 2, { oferta: (i) => (i < 30 ? 1.5 : 0) }));
  assert.equal(r.oferta.alerta, true);
  assert.equal(r.oferta.mediaSemOferta30, 0.5);
});

test('histórico ainda não baixado: janela não suficiente e aviso', () => {
  const sinc = (d) => d >= somarDias(REF, -19); // só 20 dias baixados
  const r = analisarVendas({ ref: REF, hoje: HOJE, vendas: serie(() => 1), sincronizado: sinc, estoque: 5, params: PADROES });
  assert.equal(r.janelas[90].vendido, 20);
  assert.equal(r.janelas[30].suficiente, true);
  assert.equal(r.janelas[60].suficiente, false);
  assert.deepEqual(r.baseDemanda.map((b) => b.janela), [30]);
  assert.ok(r.avisos.some((a) => /20 de 90 dias/.test(a)));
});

test('produto novo: dias antes do cadastro não entram na média', () => {
  const inclusao = somarDias(REF, -9);
  const r = analisar(serie((i) => (i < 10 ? 2 : 0)), { dataInclusao: inclusao });
  assert.equal(r.janelas[30].diasValidos, 10);
  assert.equal(r.demandaDiaria, 2);
  assert.ok(r.avisos.some((a) => /Produto novo/.test(a)));
});

test('classificação relativa no grupo', () => {
  const pares = [10, 8, 6, 5, 4, 3, 2, 1, 0.5, 0.2];
  const ctx = { vendeu90: true, nivel: 'GRUPO' };
  assert.equal(classificarGiro(10, pares, ctx, PADROES).giro, 'MUITO_ALTO');
  assert.equal(classificarGiro(6, pares, ctx, PADROES).giro, 'ALTO');
  assert.equal(classificarGiro(4, pares, ctx, PADROES).giro, 'MODERADO');
  assert.equal(classificarGiro(1, pares, ctx, PADROES).giro, 'BAIXO');
  assert.equal(classificarGiro(0.2, pares, ctx, PADROES).giro, 'MUITO_BAIXO');
  assert.equal(classificarGiro(0, pares, { vendeu90: false }, PADROES).giro, 'SEM_VENDAS');
  // poucos produtos: limites absolutos
  assert.equal(classificarGiro(3, [3, 1], ctx, PADROES).giro, 'ALTO');
});

test('situação do estoque', () => {
  const base = { controlaEstoque: true, demanda: 1, giro: 'MODERADO', confianca: 'ALTA' };
  const sit = (estoque) => avaliarSituacao({ ...base, estoque, cobertura: calcularCobertura(estoque, 1, HOJE) }, PADROES).situacao;
  assert.equal(sit(0), 'SEM_ESTOQUE');
  assert.equal(sit(5), 'RUPTURA');     // < 7 + 3
  assert.equal(sit(12), 'ATENCAO');    // < 15
  assert.equal(sit(40), 'SAUDAVEL');
  assert.equal(sit(120), 'EXCESSO');   // > 90
  assert.equal(sit(-2), 'INCONSISTENTE');
  const parado = avaliarSituacao({ ...base, demanda: 0, giro: 'SEM_VENDAS', estoque: 30, cobertura: calcularCobertura(30, 0, HOJE) }, PADROES);
  assert.equal(parado.situacao, 'PARADO');
  assert.equal(parado.baixoGiro, true);
  assert.equal(avaliarSituacao({ ...base, estoque: 3, cobertura: calcularCobertura(3, 1, HOJE) }, PADROES).precisaRepor, true);
});
