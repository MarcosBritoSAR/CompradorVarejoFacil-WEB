// Revisão das famílias de compra: listar, aprovar, rejeitar, tirar e pôr produtos, criar à mão.
// Tudo fica no banco local do Comprador Fácil. O cadastro do VF não é alterado.
import { transacao } from '../db.mjs';
import { agoraIso, normalizarTexto } from '../util.mjs';
import { extrairApresentacao, checarFamilia } from './agrupamento.mjs';
import { GIROS } from '../analise/classificacao.mjs';

export const STATUS = { SUGERIDA: 'Sugerida', REVISAR: 'Para revisar', APROVADA: 'Aprovada', REJEITADA: 'Rejeitada' };
const ORIGENS = { VF: 'Família do VF', SUGERIDA: 'Sugestão automática', MANUAL: 'Criada à mão' };

export class ErroFamilia extends Error {}

function itensDaFamilia(db, id) {
  return db.prepare(`SELECT p.id, p.codigo_interno, p.descricao, p.unidade, p.secao_id, p.grupo_id, p.subgrupo_id, p.fora_de_linha,
      a.estoque, a.vendido_90, a.demanda_diaria, a.giro
    FROM familia_itens fi JOIN produtos p ON p.id = fi.produto_id LEFT JOIN analises a ON a.produto_id = p.id
    WHERE fi.familia_id = ? ORDER BY a.vendido_90 DESC, p.descricao`).all(id).map((p) => ({
    id: p.id, codigo: p.codigo_interno || String(p.id), descricao: p.descricao, unidade: p.unidade, foraDeLinha: !!p.fora_de_linha,
    apresentacao: extrairApresentacao(p.descricao).texto, estoque: p.estoque, vendido90: p.vendido_90, demandaDiaria: p.demanda_diaria,
    giro: p.giro ? { codigo: p.giro, nome: GIROS[p.giro] } : null,
  }));
}

export function listarFamilias(db, q) {
  const status = q.get('status') in STATUS ? q.get('status') : 'SUGERIDA';
  const busca = normalizarTexto(q.get('busca') || '');
  const pagina = Math.max(0, Number(q.get('pagina')) || 0);
  const porPagina = 30;
  const contagem = Object.fromEntries(db.prepare('SELECT status, COUNT(*) n FROM familias_compra GROUP BY status').all().map((x) => [x.status, x.n]));
  let familias = db.prepare(`SELECT f.*, (SELECT COALESCE(SUM(a.vendido_90), 0) FROM familia_itens fi LEFT JOIN analises a ON a.produto_id = fi.produto_id WHERE fi.familia_id = f.id) AS vendido
    FROM familias_compra f WHERE f.status = ? ORDER BY vendido DESC, f.nome`).all(status);
  if (busca) {
    const palavras = busca.split(' ').filter(Boolean);
    const descricoes = new Map();
    for (const x of db.prepare(`SELECT fi.familia_id, group_concat(p.busca, ' ') AS t FROM familia_itens fi JOIN produtos p ON p.id = fi.produto_id GROUP BY fi.familia_id`).all()) descricoes.set(x.familia_id, x.t);
    familias = familias.filter((f) => palavras.every((w) => normalizarTexto(f.nome).includes(w) || (descricoes.get(f.id) || '').includes(w)));
  }
  return {
    status, statusNomes: STATUS, contagem, total: familias.length, pagina, porPagina,
    familias: familias.slice(pagina * porPagina, (pagina + 1) * porPagina).map((f) => ({
      id: f.id, nome: f.nome, origem: f.origem, origemNome: ORIGENS[f.origem] || f.origem, status: f.status, motivo: f.motivo,
      alteradaEm: f.alterada_em, alteradaPor: f.alterada_por, itens: itensDaFamilia(db, f.id),
    })),
  };
}

function obter(db, id) {
  const f = db.prepare('SELECT * FROM familias_compra WHERE id = ?').get(id);
  if (!f) throw new ErroFamilia('Família não encontrada.');
  return f;
}
const assinatura = (db, id) => db.prepare('SELECT produto_id FROM familia_itens WHERE familia_id = ? ORDER BY produto_id').all(id).map((x) => x.produto_id).join(',');

/** Ao aprovar, cada produto só pode estar numa família aprovada: sai das outras. Devolve quantos mudaram. */
function tirarDasOutras(db, id, agora, usuario) {
  const conflitos = db.prepare(`SELECT fi.familia_id, fi.produto_id FROM familia_itens fi JOIN familias_compra f ON f.id = fi.familia_id
    WHERE f.status IN ('APROVADA', 'SUGERIDA', 'REVISAR') AND fi.familia_id <> ? AND fi.produto_id IN (SELECT produto_id FROM familia_itens WHERE familia_id = ?)`).all(id, id);
  for (const c of conflitos) {
    db.prepare('DELETE FROM familia_itens WHERE familia_id = ? AND produto_id = ?').run(c.familia_id, c.produto_id);
    db.prepare('UPDATE familias_compra SET editada = 1, alterada_em = ?, alterada_por = ?, assinatura = ? WHERE id = ?').run(agora, usuario, assinatura(db, c.familia_id), c.familia_id);
  }
  // família que ficou com menos de 2 produtos deixa de fazer sentido
  db.exec(`UPDATE familias_compra SET status = 'REJEITADA', motivo = 'Ficou com menos de 2 produtos.' WHERE status <> 'REJEITADA'
           AND id IN (SELECT f.id FROM familias_compra f LEFT JOIN familia_itens fi ON fi.familia_id = f.id GROUP BY f.id HAVING COUNT(fi.produto_id) < 2)`);
  return new Set(conflitos.map((c) => c.produto_id)).size;
}

export function acaoFamilia(db, id, corpo, usuario) {
  const f = obter(db, id);
  const agora = agoraIso();
  const acao = corpo.acao;
  return transacao(db, () => {
    if (acao === 'aprovar') {
      const n = db.prepare('SELECT COUNT(*) n FROM familia_itens WHERE familia_id = ?').get(id).n;
      if (n < 2) throw new ErroFamilia('Uma família precisa de pelo menos 2 produtos.');
      const movidos = tirarDasOutras(db, id, agora, usuario);
      db.prepare("UPDATE familias_compra SET status = 'APROVADA', editada = 1, alterada_em = ?, alterada_por = ? WHERE id = ?").run(agora, usuario, id);
      return { ok: true, mensagem: movidos ? `Aprovada. ${movidos} produto(s) saíram de outras famílias.` : 'Aprovada. Ela já entra na recomendação de compras.' };
    }
    if (acao === 'rejeitar') {
      db.prepare("UPDATE familias_compra SET status = 'REJEITADA', editada = 1, alterada_em = ?, alterada_por = ? WHERE id = ?").run(agora, usuario, id);
      return { ok: true, mensagem: 'Rejeitada. Os produtos voltam a ser calculados um a um e esta sugestão não volta.' };
    }
    if (acao === 'revisar') {
      db.prepare("UPDATE familias_compra SET status = 'REVISAR', editada = 1, alterada_em = ?, alterada_por = ? WHERE id = ?").run(agora, usuario, id);
      return { ok: true, mensagem: 'Voltou para revisão e saiu do cálculo de compras.' };
    }
    if (acao === 'renomear') {
      const nome = String(corpo.nome || '').trim().slice(0, 120);
      if (!nome) throw new ErroFamilia('Informe o nome.');
      db.prepare('UPDATE familias_compra SET nome = ?, editada = 1, alterada_em = ?, alterada_por = ? WHERE id = ?').run(nome, agora, usuario, id);
      return { ok: true };
    }
    if (acao === 'itens') {
      const ids = (v) => (Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
      for (const pid of ids(corpo.remover)) db.prepare('DELETE FROM familia_itens WHERE familia_id = ? AND produto_id = ?').run(id, pid);
      for (const pid of ids(corpo.adicionar)) {
        if (!db.prepare('SELECT 1 FROM produtos WHERE id = ?').get(pid)) throw new ErroFamilia(`Produto ${pid} não encontrado.`);
        db.prepare('INSERT OR IGNORE INTO familia_itens (familia_id, produto_id) VALUES (?, ?)').run(id, pid);
      }
      const prods = db.prepare(`SELECT p.id, p.descricao, p.secao_id AS secaoId, p.grupo_id AS grupoId, p.unidade FROM familia_itens fi JOIN produtos p ON p.id = fi.produto_id WHERE fi.familia_id = ?`).all(id);
      const problemas = checarFamilia(prods);
      // Se a família estava aprovada e a mudança criou um problema, volta para revisão (não soma 1 kg com 500 g sem querer).
      const status = f.status === 'APROVADA' && problemas.length ? 'REVISAR' : f.status;
      db.prepare('UPDATE familias_compra SET status = ?, motivo = ?, editada = 1, assinatura = ?, alterada_em = ?, alterada_por = ? WHERE id = ?')
        .run(status, problemas.length ? `Atenção: ${problemas.join('; ')}.` : f.motivo, assinatura(db, id), agora, usuario, id);
      if (status === 'APROVADA') tirarDasOutras(db, id, agora, usuario);
      return { ok: true, status, problemas };
    }
    throw new ErroFamilia('Ação inválida.');
  });
}

export function criarFamilia(db, corpo, usuario) {
  const nome = String(corpo.nome || '').trim().slice(0, 120);
  const ids = [...new Set((Array.isArray(corpo.produtos) ? corpo.produtos : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!nome) throw new ErroFamilia('Informe o nome da família.');
  if (ids.length < 2) throw new ErroFamilia('Escolha pelo menos 2 produtos.');
  const agora = agoraIso();
  return transacao(db, () => {
    const prods = db.prepare(`SELECT id, descricao, secao_id AS secaoId, grupo_id AS grupoId, unidade FROM produtos WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids);
    if (prods.length !== ids.length) throw new ErroFamilia('Algum produto não foi encontrado.');
    const problemas = checarFamilia(prods);
    const id = Number(db.prepare(`INSERT INTO familias_compra (nome, origem, status, motivo, assinatura, editada, criada_em, alterada_em, alterada_por)
      VALUES (?, 'MANUAL', 'REVISAR', ?, ?, 1, ?, ?, ?)`).run(nome, problemas.length ? `Atenção: ${problemas.join('; ')}.` : 'Criada à mão.', [...ids].sort((a, b) => a - b).join(','), agora, agora, usuario).lastInsertRowid);
    for (const pid of ids) db.prepare('INSERT INTO familia_itens (familia_id, produto_id) VALUES (?, ?)').run(id, pid);
    return { ok: true, id, problemas, mensagem: 'Família criada em "Para revisar". Confira e aprove para entrar no cálculo.' };
  });
}
