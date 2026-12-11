// Vendas: o Varejo Fácil não tem endpoint de vendas por produto. A única fonte é a lista de cupons
// fiscais (GET /v1/venda/cupons-fiscais), item a item. Aqui os cupons de cada dia são baixados e
// consolidados em "quantidade vendida por produto por dia" (tabela vendas_diarias).
//
// Regras conferidas nos cupons reais (09/12/2026):
//  - cupom com cancelada = true  -> ignorado
//  - item com tipo "2"           -> item cancelado (bate com qtdItensCancelados) -> ignorado
//  - quantidadeVenda fracionada nos itens de balança (kg)
//  - foiVendidoEmOferta separa a venda em oferta
// Filtro por data: dataVenda==AAAA-MM-DD (o operador =bt= devolve HTTP 422 neste campo).
import { transacao } from '../db.mjs';
import { agoraIso, hoje as hojeNoFuso, somarDias } from '../util.mjs';

/** Consolida uma lista de cupons em totais por produto. Função pura (testada). */
export function consolidarCupons(cupons) {
  const porProduto = new Map();
  const resumo = { cupons: 0, cuponsCancelados: 0, itens: 0, itensCancelados: 0, valor: 0 };
  for (const c of cupons) {
    if (c.cancelada === true) { resumo.cuponsCancelados++; continue; }
    resumo.cupons++;
    const vistos = new Set();
    for (const i of c.itensVenda || []) {
      if (String(i.tipo) === '2' || Number(i.codigoMotivoCancelamentoId) > 0) { resumo.itensCancelados++; continue; }
      const id = Number(i.produtoId);
      const q = Number(i.quantidadeVenda) || 0;
      if (!id || q <= 0) continue;
      const v = Number(i.valorTotal) || 0;
      let t = porProduto.get(id);
      if (!t) porProduto.set(id, (t = { q: 0, v: 0, qo: 0, vo: 0, cupons: 0 }));
      t.q += q;
      t.v += v;
      if (i.foiVendidoEmOferta === true) { t.qo += q; t.vo += v; }
      if (!vistos.has(id)) { vistos.add(id); t.cupons++; }
      resumo.itens++;
      resumo.valor += v;
    }
  }
  return { porProduto, resumo };
}

/** Grava (substitui) as vendas de um dia. */
export function gravarDia(db, data, consolidado, completo) {
  const { porProduto, resumo } = consolidado;
  transacao(db, () => {
    db.prepare('DELETE FROM vendas_diarias WHERE data = ?').run(data);
    const st = db.prepare('INSERT INTO vendas_diarias (produto_id, data, quantidade, valor, quantidade_oferta, valor_oferta, cupons) VALUES (?,?,?,?,?,?,?)');
    for (const [id, t] of porProduto) st.run(id, data, t.q, t.v, t.qo, t.vo, t.cupons);
    db.prepare(`INSERT INTO vendas_dias (data, cupons, cupons_cancelados, itens, itens_cancelados, valor, completo, sincronizado_em) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(data) DO UPDATE SET cupons=excluded.cupons, cupons_cancelados=excluded.cupons_cancelados, itens=excluded.itens,
      itens_cancelados=excluded.itens_cancelados, valor=excluded.valor, completo=excluded.completo, sincronizado_em=excluded.sincronizado_em`)
      .run(data, resumo.cupons, resumo.cuponsCancelados, resumo.itens, resumo.itensCancelados, Math.round(resumo.valor * 100) / 100, completo ? 1 : 0, agoraIso());
  });
}

export async function sincronizarDia({ db, vf, config }, data) {
  const cupons = [];
  await vf.paginar('/v1/venda/cupons-fiscais', { q: `lojaId==${config.lojaId};dataVenda==${data}` }, (itens) => { cupons.push(...itens); });
  const consolidado = consolidarCupons(cupons);
  // Um dia só é "completo" quando já passou pelo menos um dia inteiro (cupons podem subir atrasados do PDV).
  const completo = data <= somarDias(hojeNoFuso(config.fuso), -2);
  gravarDia(db, data, consolidado, completo);
  return consolidado.resumo;
}

/** Hoje e ontem (rodam a cada poucos minutos). */
export async function sincronizarVendasRecentes(ctx) {
  const hoje = hojeNoFuso(ctx.config.fuso);
  const r = {};
  for (const d of [somarDias(hoje, -1), hoje]) r[d] = await sincronizarDia(ctx, d);
  ctx.log?.info?.(`[vendas recentes] ${JSON.stringify(r)}`);
  return r;
}

/** Dias que ainda faltam baixar (do mais recente para o mais antigo). */
export function diasPendentes(db, config) {
  const hoje = hojeNoFuso(config.fuso);
  const feitos = new Set(db.prepare('SELECT data FROM vendas_dias WHERE completo = 1').all().map((r) => r.data));
  const lista = [];
  for (let i = 2; i <= config.diasHistorico; i++) {
    const d = somarDias(hoje, -i);
    if (!feitos.has(d)) lista.push(d);
  }
  return lista;
}

/** Baixa até "limite" dias pendentes, "paralelo" de cada vez. */
export async function sincronizarHistorico(ctx, { limite = 10, paralelo = 2, deveParar = () => false } = {}) {
  const pendentes = diasPendentes(ctx.db, ctx.config).slice(0, limite);
  let feitos = 0;
  for (let i = 0; i < pendentes.length; i += paralelo) {
    if (deveParar()) break;
    await Promise.all(pendentes.slice(i, i + paralelo).map((d) => sincronizarDia(ctx, d)));
    feitos += Math.min(paralelo, pendentes.length - i);
  }
  return { feitos, restantes: diasPendentes(ctx.db, ctx.config).length };
}
