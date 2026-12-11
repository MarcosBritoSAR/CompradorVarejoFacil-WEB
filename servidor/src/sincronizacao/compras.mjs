// Sincronização dos dados de compra (Etapa 3). Somente leitura no Varejo Fácil.
//  - fornecedores: nome e prazo de entrega do cadastro;
//  - notas fiscais de entrada (compras efetivadas): fornecedor, embalagem e custo de cada produto;
//  - pedidos de compra: o que já foi pedido e ainda não chegou.
import { transacao } from '../db.mjs';
import { agoraIso, hoje as hojeNoFuso, somarDias } from '../util.mjs';
import { lerParametros } from '../analise/parametros.mjs';

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const dia = (s) => (s ? String(s).slice(0, 10) : null);

export async function sincronizarFornecedores({ db, vf }) {
  const lista = await vf.listarTodos('/v1/pessoa/fornecedores');
  const agora = agoraIso();
  const st = db.prepare(`INSERT INTO fornecedores (id, nome, fantasia, prazo_entrega, atualizado_em) VALUES (?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET nome=excluded.nome, fantasia=excluded.fantasia, prazo_entrega=excluded.prazo_entrega, atualizado_em=excluded.atualizado_em`);
  transacao(db, () => { for (const f of lista) if (f?.id) st.run(Number(f.id), f.nome || null, f.fantasia || null, num(f.prazoDeEntrega), agora); });
  return lista.length;
}

/** Converte uma nota do VF nas linhas de compras_itens (só notas de entrada efetivadas). */
export function linhasDaNota(n) {
  if (String(n.tipoDeOperacao || 'ENTRADA').toUpperCase() !== 'ENTRADA') return [];
  if (n.situacao && String(n.situacao).toUpperCase() !== 'EFETIVADA') return [];
  if (n.classificacao && !['COMPRA', 'BONIFICACAO'].includes(String(n.classificacao).toUpperCase())) return [];
  const data = dia(n.dataOperacao || n.dataEmissao);
  return (n.itens || []).filter((i) => num(i.produtoId)).map((i) => {
    const total = num(i.quantidadeCompleta) ?? (num(i.quantidade) ?? 0) * (num(i.quantidadeDeItensNaUnidade) || 1);
    const custo = num(i.custoReposicao) > 0 ? num(i.custoReposicao) : (num(i.valorTotalDoItem) > 0 && total > 0 ? num(i.valorTotalDoItem) / total : null);
    return [Number(n.id), Number(i.id ?? i.sequencial), Number(i.produtoId), num(n.fornecedorId), data, n.numeroNota || null,
      i.unidadeDeMedida || null, num(i.quantidadeDeItensNaUnidade), num(i.quantidade), total, custo];
  });
}

export async function sincronizarNotasEntrada({ db, vf, config }, { completa = false } = {}) {
  const P = lerParametros(db);
  const hoje = hojeNoFuso(config.fuso);
  const vazia = !db.prepare('SELECT 1 FROM compras_itens LIMIT 1').get();
  const desde = somarDias(hoje, -(completa || vazia ? P.comprasHistoricoDias : 20));
  const st = db.prepare(`INSERT INTO compras_itens (nota_id, item_id, produto_id, fornecedor_id, data, numero_nota, unidade, itens_unidade, quantidade, quantidade_total, custo_unitario)
    VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(nota_id, item_id) DO UPDATE SET produto_id=excluded.produto_id, fornecedor_id=excluded.fornecedor_id,
    data=excluded.data, numero_nota=excluded.numero_nota, unidade=excluded.unidade, itens_unidade=excluded.itens_unidade, quantidade=excluded.quantidade,
    quantidade_total=excluded.quantidade_total, custo_unitario=excluded.custo_unitario`);
  let notas = 0;
  let itens = 0;
  await vf.paginar('/v1/compra/notas-fiscais', { q: `dataOperacao=ge=${desde}` }, (pagina) => {
    transacao(db, () => {
      for (const n of pagina) {
        if (n.lojaId && Number(n.lojaId) !== Number(config.lojaId)) continue;
        const linhas = linhasDaNota(n);
        // a nota pode ter sido corrigida: troca os itens dela
        db.prepare('DELETE FROM compras_itens WHERE nota_id = ?').run(Number(n.id));
        for (const l of linhas) st.run(...l);
        if (linhas.length) { notas++; itens += linhas.length; }
      }
    });
  }, { tamanho: 100 });
  // Notas mais antigas que o período configurado não interessam mais.
  db.prepare('DELETE FROM compras_itens WHERE data < ?').run(somarDias(hoje, -Math.max(P.comprasHistoricoDias, 30)));
  return { desde, notas, itens };
}

export async function sincronizarPedidos({ db, vf, config }) {
  const pedidos = await vf.listarTodos('/v1/compra/pedidos');
  const st = db.prepare(`INSERT INTO pedidos_itens (pedido_id, item_id, produto_id, fornecedor_id, status, status_item, data_emissao, data_entrega,
    quantidade_total, quantidade_atendida, quantidade_cancelada) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  let itens = 0;
  transacao(db, () => {
    db.exec('DELETE FROM pedidos_itens');
    for (const p of pedidos) {
      if (p.lojaId && Number(p.lojaId) !== Number(config.lojaId)) continue;
      for (const i of p.itens || []) {
        if (!num(i.produtoId)) continue;
        const total = num(i.quantidadeTotalUnidades) ?? num(i.quantidadeCompleta) ?? (num(i.quantidade) ?? 0) * (num(i.itensNaUnidade) || 1);
        const fator = num(i.itensNaUnidade) || 1;
        st.run(Number(p.id), Number(i.id ?? i.sequencial), Number(i.produtoId), num(p.fornecedorId), p.status || null, i.status || null,
          dia(p.dataDeEmissao), dia(i.previsaoEntrega || p.dataDeEntrega), total, (num(i.quantidadeAtendida) ?? 0) * fator, (num(i.quantidadeCancelado) ?? 0) * fator);
        itens++;
      }
    }
  });
  return { pedidos: pedidos.length, itens };
}

export async function sincronizarCompras(ctx, opcoes = {}) {
  const fornecedores = await sincronizarFornecedores(ctx);
  const notas = await sincronizarNotasEntrada(ctx, opcoes);
  const pedidos = await sincronizarPedidos(ctx);
  return { fornecedores, notas, pedidos };
}
