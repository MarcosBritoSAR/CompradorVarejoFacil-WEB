// Etapa 3: cálculo da compra e agrupamento de produtos equivalentes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularUnidade, arredondarMultiplo } from '../src/compras/recomendacao.mjs';
import { extrairApresentacao, sugerirAgrupamentos, checarFamilia, termos } from '../src/compras/agrupamento.mjs';
import { linhasDaNota } from '../src/sincronizacao/compras.mjs';

const sku = (x) => ({ prazo: 7, seguranca: 3, alvo: 30, multiplo: 1, minimo: 0, pedidos: 0, ...x });

test('produto sozinho: alvo = demanda × (prazo + segurança + cobertura) − estoque − pedidos', () => {
  const r = calcularUnidade([sku({ id: 1, demanda: 2, estoque: 10, pedidos: 5 })]);
  assert.equal(r.linhas[0].estoqueAlvo, 80);
  assert.equal(r.necessidade, 65);
  assert.equal(r.linhas[0].sugestao, 65);
});

test('nunca negativo, múltiplo da embalagem e compra mínima', () => {
  assert.equal(calcularUnidade([sku({ id: 1, demanda: 1, estoque: 100 })]).linhas[0].sugestao, 0);
  assert.equal(calcularUnidade([sku({ id: 1, demanda: 1, estoque: 0, multiplo: 12 })]).linhas[0].sugestao, 48); // 40 → 4 caixas
  assert.equal(calcularUnidade([sku({ id: 1, demanda: 0.1, estoque: 0, minimo: 10 })]).linhas[0].sugestao, 10); // 4 → mínimo 10
  assert.equal(arredondarMultiplo(24.0000000001, 12), 24);
});

test('estoque negativo conta como zero', () => {
  const r = calcularUnidade([sku({ id: 1, demanda: 1, estoque: -50 })]);
  assert.equal(r.linhas[0].sugestao, 40);
});

test('família: excesso de uma SKU cobre a falta da outra', () => {
  const r = calcularUnidade([sku({ id: 1, demanda: 1, estoque: 70 }), sku({ id: 2, demanda: 1, estoque: 0 })]);
  // alvo da família 80, disponível 70 → comprar 10, tudo na SKU que está zerada
  assert.equal(r.necessidade, 10);
  assert.deepEqual(r.linhas.map((l) => l.sugestao), [0, 10]);
});

test('família: necessidade dividida na proporção do que falta', () => {
  const r = calcularUnidade([sku({ id: 1, demanda: 3, estoque: 0 }), sku({ id: 2, demanda: 1, estoque: 0 })]);
  assert.deepEqual(r.linhas.map((l) => l.sugestao), [120, 40]);
});

test('apresentação: tamanhos e quantidades da embalagem', () => {
  assert.equal(extrairApresentacao('ARROZ BCO PAINHO T1 5KG').medida, '5000g');
  assert.equal(extrairApresentacao('REFRIG COCA COLA 2L').medida, '2000ml');
  assert.equal(extrairApresentacao('OLEO SOJA 900 ML').medida, '900ml');
  assert.equal(extrairApresentacao('AGUA MINERAL 500ML C/12').multiplo, 12);
  assert.equal(extrairApresentacao('BOMBOM SORTIDO').medida, null);
});

test('termos: tira tamanho, números e palavras vazias; expande abreviações', () => {
  assert.deepEqual(termos('ARROZ BCO PAINHO T1 5KG'), ['ARROZ', 'BRANCO', 'PAINHO', 'T1']);
});

const P = (id, descricao, extra = {}) => ({ id, descricao, secaoId: 1, grupoId: 1, subgrupoId: 1, unidade: 'UN', ...extra });

test('sugestão: muda só a marca ou o sabor → mesma família', () => {
  const s = sugerirAgrupamentos([P(1, 'ARROZ BCO PAINHO T1 5KG'), P(2, 'ARROZ BCO BRISA T1 5KG'), P(3, 'ARROZ BCO TIO JOAO T1 5KG')]);
  assert.equal(s.length, 1);
  assert.deepEqual(s[0].produtos, [1, 2]); // "TIO JOAO" muda dois termos: fica de fora
});

test('bloqueios: tamanho, unidade, grupo e numeração diferentes nunca agrupam', () => {
  assert.equal(sugerirAgrupamentos([P(1, 'ARROZ BCO PAINHO T1 5KG'), P(2, 'ARROZ BCO BRISA T1 1KG')]).length, 0);
  assert.equal(sugerirAgrupamentos([P(1, 'QUEIJO MUSSARELA SZURA'), P(2, 'QUEIJO MUSSARELA TIROL', { unidade: 'KG' })]).length, 0);
  assert.equal(sugerirAgrupamentos([P(1, 'SUCO TANG UVA 18G'), P(2, 'SUCO TANG LIMAO 18G', { grupoId: 2 })]).length, 0);
  assert.equal(sugerirAgrupamentos([P(1, 'SAND HAVAIANA SLIM PRETA 35/6'), P(2, 'SAND HAVAIANA SLIM PRETA 37/8')]).length, 0);
});

test('checagem de família do VF', () => {
  assert.deepEqual(checarFamilia([P(1, 'DETERGENTE YPE NEUTRO 500ML'), P(2, 'DETERGENTE YPE LIMAO 500ML')]), []);
  assert.match(checarFamilia([P(1, 'SH PALMOLIVE 350ML'), P(2, 'SH PALMOLIVE 315ML')])[0], /tamanhos diferentes/);
});

test('notas: só entrada efetivada de compra; custo e total por unidade', () => {
  const nota = (x) => ({ id: 1, fornecedorId: 9, dataOperacao: '2026-12-01T03:00:00Z', tipoDeOperacao: 'ENTRADA', situacao: 'EFETIVADA', classificacao: 'COMPRA',
    itens: [{ id: 5, produtoId: 77, unidadeDeMedida: 'CX', quantidadeDeItensNaUnidade: 12, quantidade: 2, quantidadeCompleta: 24, valorTotalDoItem: 48, custoReposicao: 0 }], ...x });
  const [l] = linhasDaNota(nota());
  assert.deepEqual(l, [1, 5, 77, 9, '2026-12-01', null, 'CX', 12, 2, 24, 2]);
  assert.equal(linhasDaNota(nota({ classificacao: 'CONSUMO' })).length, 0);
  assert.equal(linhasDaNota(nota({ situacao: 'PENDENTE' })).length, 0);
});

test('custos: últimas compras, variação e custo de caixa marcado para conferir', async () => {
  const { resumoCustos } = await import('../src/compras/recomendacao.mjs');
  const h = [{ data: '2026-11-10', custo_unitario: 3.3, nota_id: 3 }, { data: '2026-10-01', custo_unitario: 75, nota_id: 2 }, { data: '2026-09-01', custo_unitario: 3, nota_id: 1 }];
  const r = resumoCustos(3.2, h);
  assert.equal(r.ultimo.valor, 3.3);
  assert.equal(r.compras[1].conferir, true); // 75 é o preço da caixa
  assert.equal(r.variacao, 10); // 3,30 contra 3,00 (pula a nota estranha)
  assert.equal(resumoCustos(null, []).ultimo, null);
});
