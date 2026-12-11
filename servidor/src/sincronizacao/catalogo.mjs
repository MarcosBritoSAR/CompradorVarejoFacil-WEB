// Sincronização do catálogo: seções, grupos, subgrupos, locais, famílias, produtos, códigos de barras e preços.
// Tudo somente leitura no Varejo Fácil.
import { transacao } from '../db.mjs';
import { normalizarTexto, normalizarCodigo, agoraIso, somarDias } from '../util.mjs';

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export function linhaProduto(p, lojaId, agora) {
  const est = (p.estoqueDoProduto || []).find((e) => Number(e.lojaId) === Number(lojaId)) || null;
  return [
    Number(p.id), String(p.descricao || `PRODUTO ${p.id}`).trim(), p.descricaoReduzida || null, normalizarTexto(p.descricao),
    p.codigoInterno ? String(p.codigoInterno).trim() || null : null,
    num(p.secaoId), num(p.grupoId), num(p.subgrupoId), p.unidadeDeVenda || null, num(p.familiaId), num(p.marcaId), num(p.fornecedorId),
    num(p.pesoLiquido), num(p.itensEmbalagem), String(p.foraDeLinha || 'N').toUpperCase() === 'S' ? 1 : 0, p.controlaEstoque === false ? 0 : 1,
    num(est?.estoqueMinimo), num(est?.estoqueMaximo), num(p.diasDeSeguranca), p.dataInclusao || null, p.dataAlteracao || null, agora,
  ];
}

const SQL_PRODUTO = `INSERT INTO produtos (id, descricao, descricao_reduzida, busca, codigo_interno, secao_id, grupo_id, subgrupo_id, unidade, familia_id, marca_id,
  fornecedor_id, peso_liquido, itens_embalagem, fora_de_linha, controla_estoque, estoque_minimo, estoque_maximo, dias_seguranca, data_inclusao, data_alteracao, atualizado_em)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  ON CONFLICT(id) DO UPDATE SET descricao=excluded.descricao, descricao_reduzida=excluded.descricao_reduzida, busca=excluded.busca,
  codigo_interno=excluded.codigo_interno, secao_id=excluded.secao_id, grupo_id=excluded.grupo_id, subgrupo_id=excluded.subgrupo_id,
  unidade=excluded.unidade, familia_id=excluded.familia_id, marca_id=excluded.marca_id, fornecedor_id=excluded.fornecedor_id,
  peso_liquido=excluded.peso_liquido, itens_embalagem=excluded.itens_embalagem, fora_de_linha=excluded.fora_de_linha,
  controla_estoque=excluded.controla_estoque, estoque_minimo=excluded.estoque_minimo, estoque_maximo=excluded.estoque_maximo,
  dias_seguranca=excluded.dias_seguranca, data_inclusao=excluded.data_inclusao, data_alteracao=excluded.data_alteracao, atualizado_em=excluded.atualizado_em`;

export function gravarProdutos(db, produtos, lojaId) {
  const agora = agoraIso();
  const st = db.prepare(SQL_PRODUTO);
  transacao(db, () => { for (const p of produtos) if (p?.id) st.run(...linhaProduto(p, lojaId, agora)); });
}

export function gravarCodigos(db, codigos, { substituirTudo = false } = {}) {
  const st = db.prepare(`INSERT INTO codigos (codigo, codigo_norm, produto_id, tipo, fator) VALUES (?,?,?,?,?)
    ON CONFLICT(codigo) DO UPDATE SET codigo_norm=excluded.codigo_norm, produto_id=excluded.produto_id, tipo=excluded.tipo, fator=excluded.fator`);
  transacao(db, () => {
    if (substituirTudo) db.exec('DELETE FROM codigos');
    for (const c of codigos) {
      if (!c?.id || !c.produtoId) continue;
      st.run(String(c.id).trim(), normalizarCodigo(c.id), Number(c.produtoId), c.tipo || null, num(c.fator));
    }
  });
}

export function gravarPrecos(db, precos, lojaId) {
  const agora = agoraIso();
  const st = db.prepare(`INSERT INTO precos (produto_id, preco_venda, preco_oferta, custo, atualizado_em) VALUES (?,?,?,?,?)
    ON CONFLICT(produto_id) DO UPDATE SET preco_venda=excluded.preco_venda, preco_oferta=excluded.preco_oferta, custo=excluded.custo, atualizado_em=excluded.atualizado_em`);
  transacao(db, () => {
    for (const p of precos) {
      if (!p?.produtoId || (p.lojaId && Number(p.lojaId) !== Number(lojaId))) continue;
      st.run(Number(p.produtoId), num(p.precoVenda1), num(p.precoOferta1), num(p.custoProduto), agora);
    }
  });
}

/** Sincroniza o catálogo. completo=false baixa só os produtos alterados desde a última vez. */
export async function sincronizarCatalogo({ db, vf, config, log = console }, { completo = false, desde = null } = {}) {
  const t0 = Date.now();
  const L = config.lojaId;

  // Seções, grupos e subgrupos (mudam pouco, poucos registros)
  const secoes = await vf.listarTodos('/v1/produto/secoes');
  const grupos = [];
  const subgrupos = [];
  for (const s of secoes) {
    const gs = await vf.listarTodos(`/v1/produto/secoes/${s.id}/grupos`);
    for (const g of gs) {
      grupos.push({ secaoId: s.id, id: g.id, descricao: g.descricao });
      const sgs = await vf.listarTodos(`/v1/produto/secoes/${s.id}/grupos/${g.id}/subgrupos`).catch(() => []);
      for (const sg of sgs || []) subgrupos.push({ secaoId: s.id, grupoId: g.id, id: sg.id, descricao: sg.descricao });
    }
  }
  const locais = await vf.listarTodos('/v1/estoque/locais');
  const familias = await vf.listarTodos('/v1/produto/familias');
  transacao(db, () => {
    db.exec('DELETE FROM secoes; DELETE FROM grupos; DELETE FROM subgrupos; DELETE FROM locais; DELETE FROM familias;');
    const s1 = db.prepare('INSERT INTO secoes (id, descricao) VALUES (?, ?)');
    for (const s of secoes) s1.run(s.id, String(s.descricao || '').trim());
    const s2 = db.prepare('INSERT OR REPLACE INTO grupos (secao_id, id, descricao) VALUES (?, ?, ?)');
    for (const g of grupos) s2.run(g.secaoId, g.id, String(g.descricao || '').trim());
    const s3 = db.prepare('INSERT OR REPLACE INTO subgrupos (secao_id, grupo_id, id, descricao) VALUES (?, ?, ?, ?)');
    for (const g of subgrupos) s3.run(g.secaoId, g.grupoId, g.id, String(g.descricao || '').trim());
    const s4 = db.prepare('INSERT INTO locais (id, descricao) VALUES (?, ?)');
    for (const l of locais) s4.run(l.id, String(l.descricao || '').trim());
    const s5 = db.prepare('INSERT INTO familias (id, descricao, produtos_json) VALUES (?, ?, ?)');
    for (const f of familias) s5.run(f.id, String(f.descricao || '').trim(), JSON.stringify(f.produtosIds || []));
  });

  // Produtos
  const temProdutos = db.prepare('SELECT COUNT(*) AS n FROM produtos').get().n > 0;
  const incremental = !completo && temProdutos && desde;
  const params = incremental ? { q: `dataAlteracao=ge=${somarDias(desde.slice(0, 10), -1)}` } : {};
  let nProdutos = 0;
  await vf.paginar('/v1/produto/produtos', params, (itens) => { gravarProdutos(db, itens, L); nProdutos += itens.length; });

  // Códigos de barras (lista completa: é a única forma de saber se algum foi removido)
  const codigos = await vf.listarTodos('/v1/produto/codigos-auxiliares');
  gravarCodigos(db, codigos, { substituirTudo: codigos.length > 0 });

  // Preços da loja
  let nPrecos = 0;
  await vf.paginar('/v1/produto/precos', { q: `lojaId==${L}` }, (itens) => { gravarPrecos(db, itens, L); nPrecos += itens.length; });

  const resumo = { secoes: secoes.length, grupos: grupos.length, subgrupos: subgrupos.length, familias: familias.length, produtos: nProdutos, incremental: Boolean(incremental), codigos: codigos.length, precos: nPrecos, ms: Date.now() - t0 };
  log.info?.(`[catálogo] ${JSON.stringify(resumo)}`);
  return resumo;
}
