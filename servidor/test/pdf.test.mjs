// Gerador de PDF da interface (pedido ao fornecedor e relatórios).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pdf, relatorioPdf, nomeArquivo } from '../web/js/pdf.js';

test('PDF válido, com acentos, várias páginas e tabela de referências consistente', async () => {
  const linhas = Array.from({ length: 120 }, (_, i) => [String(i + 1), '7891234567890', `AÇÚCAR CRISTAL ${i} (1KG)`, '10 un']);
  const blob = relatorioPdf({ titulo: 'Pedido de compra', info: ['Loja São José'], colunas: [{ titulo: '#', larg: 4 }, { titulo: 'EAN', larg: 15 }, { titulo: 'Produto', larg: 50 }, { titulo: 'Qtd.', larg: 10, alinhar: 'dir' }], blocos: [{ titulo: 'Fornecedor: Ação', linhas }], obs: 'Observação' });
  const bytes = Buffer.from(await blob.arrayBuffer());
  const t = bytes.toString('latin1');
  assert.ok(t.startsWith('%PDF-1.4'));
  assert.ok(t.endsWith('%%EOF'));
  const paginas = Number(t.match(/\/Count (\d+)/)[1]);
  assert.ok(paginas >= 3);
  assert.ok(t.includes(`(Página ${paginas} de ${paginas})`));
  assert.ok(t.includes('A\xc7\xdaCAR CRISTAL 0 \\(1KG\\)')); // acentos em WinAnsi e parênteses escapados
  // cada posição da tabela xref aponta para o início do objeto
  const xref = Number(t.match(/startxref\n(\d+)/)[1]);
  const pos = t.slice(xref).split('\n').slice(3).filter((l) => / n $/.test(l)).map((l) => Number(l.slice(0, 10)));
  pos.forEach((p, i) => assert.ok(t.startsWith(`${i + 1} 0 obj`, p)));
});

test('cortar texto longo e nome de arquivo', () => {
  const p = new Pdf();
  const c = p.cortar('X'.repeat(200), 100);
  assert.ok(c.endsWith('...') && p.largura(c) <= 100);
  assert.equal(nomeArquivo('Jorge Batista CIS LTDA - MATRIZ / Açaí'), 'jorge-batista-cis-ltda-matriz-acai');
});
