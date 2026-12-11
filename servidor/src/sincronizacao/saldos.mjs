// Sincronização dos saldos de estoque e foto diária do estoque vendável.
import { transacao } from '../db.mjs';
import { agoraIso, hoje as hojeNoFuso } from '../util.mjs';
import { lerParametros } from '../analise/parametros.mjs';

export function gravarSaldos(db, saldos, lojaId) {
  const agora = agoraIso();
  const st = db.prepare(`INSERT INTO saldos (produto_id, local_id, saldo, atualizado_vf, sincronizado_em) VALUES (?,?,?,?,?)
    ON CONFLICT(produto_id, local_id) DO UPDATE SET saldo=excluded.saldo, atualizado_vf=excluded.atualizado_vf, sincronizado_em=excluded.sincronizado_em`);
  transacao(db, () => {
    for (const s of saldos) {
      if (!s?.produtoId || !s.localId || (s.lojaId && Number(s.lojaId) !== Number(lojaId))) continue;
      st.run(Number(s.produtoId), Number(s.localId), Number(s.saldo) || 0, s.atualizadoEm || s.criadoEm || null, agora);
    }
  });
}

/** Registra a foto do dia (mínimo, máximo e último saldo vendável) dos produtos informados (ou de todos). */
export function registrarFotoDiaria(db, config, produtoIds = null) {
  const P = lerParametros(db);
  const data = hojeNoFuso(config.fuso);
  const locais = P.locaisVendaveis;
  const filtro = produtoIds ? `AND produto_id IN (${produtoIds.map(() => '?').join(',')})` : '';
  const linhas = db.prepare(`SELECT produto_id, SUM(saldo) AS saldo FROM saldos WHERE local_id IN (${locais.map(() => '?').join(',')}) ${filtro} GROUP BY produto_id`)
    .all(...locais, ...(produtoIds || []));
  const st = db.prepare(`INSERT INTO estoque_diario (produto_id, data, saldo_min, saldo_max, saldo_ultimo, leituras) VALUES (?,?,?,?,?,1)
    ON CONFLICT(produto_id, data) DO UPDATE SET saldo_min=MIN(saldo_min, excluded.saldo_min), saldo_max=MAX(saldo_max, excluded.saldo_max),
    saldo_ultimo=excluded.saldo_ultimo, leituras=leituras+1`);
  transacao(db, () => { for (const l of linhas) st.run(l.produto_id, data, l.saldo, l.saldo, l.saldo); });
  return linhas.length;
}

/** Baixa os saldos dos locais vendáveis (ou de todos os locais, se todosLocais=true). */
export async function sincronizarSaldos({ db, vf, config, log = console }, { todosLocais = false } = {}) {
  const t0 = Date.now();
  const P = lerParametros(db);
  const L = config.lojaId;
  const q = todosLocais ? `lojaId==${L}` : `lojaId==${L};localId=in=(${P.locaisVendaveis.join(',')})`;
  let n = 0;
  await vf.paginar('/v1/estoque/saldos', { q }, (itens) => { gravarSaldos(db, itens, L); n += itens.length; });
  const fotos = registrarFotoDiaria(db, config);
  const resumo = { saldos: n, fotos, todosLocais, ms: Date.now() - t0 };
  log.info?.(`[saldos] ${JSON.stringify(resumo)}`);
  return resumo;
}

/** Saldo e preço "ao vivo" de um produto (ao abrir a ficha). */
export async function atualizarProdutoAoVivo({ db, vf, config }, produtoId) {
  const L = config.lojaId;
  const [saldos, precos] = await Promise.all([
    vf.listarTodos('/v1/estoque/saldos', { q: `produtoId==${produtoId};lojaId==${L}` }),
    vf.get(`/v1/produto/produtos/${produtoId}/precos`).catch(() => null),
  ]);
  gravarSaldos(db, saldos, L);
  registrarFotoDiaria(db, config, [produtoId]);
  const listaPrecos = Array.isArray(precos) ? precos : (precos?.items || []);
  if (listaPrecos.length) {
    const { gravarPrecos } = await import('./catalogo.mjs');
    gravarPrecos(db, listaPrecos.map((p) => ({ ...p, produtoId: p.produtoId || produtoId })), L);
  }
  return { saldos: saldos.length };
}
