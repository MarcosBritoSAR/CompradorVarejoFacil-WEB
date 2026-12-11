import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consolidarCupons } from '../src/sincronizacao/vendas.mjs';
import { normalizarCodigo, normalizarTexto } from '../src/util.mjs';

test('consolida cupons ignorando cupons e itens cancelados', () => {
  const cupons = [
    { cancelada: false, itensVenda: [
      { produtoId: 1, quantidadeVenda: 2, valorTotal: 10, tipo: '1', foiVendidoEmOferta: false, codigoMotivoCancelamentoId: 0 },
      { produtoId: 1, quantidadeVenda: 1, valorTotal: 4, tipo: '1', foiVendidoEmOferta: true, codigoMotivoCancelamentoId: 0 },
      { produtoId: 2, quantidadeVenda: 1.719, valorTotal: 15.45, tipo: '2', codigoMotivoCancelamentoId: 1 },
      { produtoId: 2, quantidadeVenda: 0.506, valorTotal: 5, tipo: '1', codigoMotivoCancelamentoId: 0 },
    ] },
    { cancelada: true, itensVenda: [{ produtoId: 1, quantidadeVenda: 50, valorTotal: 250, tipo: '1' }] },
    { cancelada: false, itensVenda: [{ produtoId: 1, quantidadeVenda: 1, valorTotal: 5, tipo: '1' }] },
  ];
  const { porProduto, resumo } = consolidarCupons(cupons);
  assert.deepEqual(porProduto.get(1), { q: 4, v: 19, qo: 1, vo: 4, cupons: 2 });
  assert.equal(porProduto.get(2).q, 0.506);
  assert.equal(resumo.cupons, 2);
  assert.equal(resumo.cuponsCancelados, 1);
  assert.equal(resumo.itensCancelados, 1);
});

test('código de barras: zero à esquerda do VF não atrapalha', () => {
  assert.equal(normalizarCodigo('07896444190451'), normalizarCodigo('7896444190451'));
  assert.equal(normalizarCodigo(' 0001234 '), '1234');
});

test('texto de pesquisa sem acentos', () => {
  assert.equal(normalizarTexto('  Feijão  carioca '), 'FEIJAO CARIOCA');
});
