// Módulo 1 — Consulta individual: pesquisa por descrição, código interno ou código de barras, e ficha com a análise.
import { normalizarTexto, normalizarCodigo } from '../util.mjs';
import { analisarProduto } from '../analise/motor.mjs';
import { atualizarProdutoAoVivo } from '../sincronizacao/saldos.mjs';
import { gravarProdutos, gravarCodigos } from '../sincronizacao/catalogo.mjs';
import { GIROS, SITUACOES } from '../analise/classificacao.mjs';
import { lerParametros } from '../analise/parametros.mjs';

const SQL_LISTA = `SELECT p.id, p.descricao, p.unidade, p.fora_de_linha, p.secao_id,
    (SELECT c.codigo FROM codigos c WHERE c.produto_id = p.id ORDER BY (c.tipo = 'EAN') DESC, length(c.codigo) DESC LIMIT 1) AS codigo,
    a.estoque, a.giro, a.situacao, a.vendido_30, a.vendido_90, a.demanda_diaria, a.cobertura_dias
  FROM produtos p LEFT JOIN analises a ON a.produto_id = p.id`;

function formatar(l, exato = false) {
  return {
    id: l.id, descricao: l.descricao, unidade: l.unidade, codigo: l.codigo, foraDeLinha: !!l.fora_de_linha,
    estoque: l.estoque, vendido30: l.vendido_30, demandaDiaria: l.demanda_diaria, coberturaDias: l.cobertura_dias,
    giro: l.giro ? { codigo: l.giro, nome: GIROS[l.giro] } : null,
    situacao: l.situacao ? { codigo: l.situacao, nome: SITUACOES[l.situacao] } : null,
    exato,
  };
}

/** Busca local; se for código e não achar, pergunta ao VF (/produtos/consulta/{EAN}) e grava o produto. */
export async function buscarProdutos({ db, vf, config }, termoBruto) {
  const termo = String(termoBruto || '').trim();
  // Seções ignoradas (ex.: Apropriações) não aparecem na pesquisa.
  const ignoradas = new Set(lerParametros(db).secoesIgnoradas || []);
  const valido = (l) => l && !ignoradas.has(l.secao_id);
  if (termo.length < 2) return { termo, resultados: [] };

  if (/^\d+$/.test(termo)) {
    const norm = normalizarCodigo(termo);
    const porCodigo = db.prepare(`${SQL_LISTA} WHERE p.id IN (SELECT produto_id FROM codigos WHERE codigo_norm = ?)`).all(norm);
    const porId = termo.length <= 9 ? db.prepare(`${SQL_LISTA} WHERE p.id = ? OR p.codigo_interno = ?`).all(Number(termo), termo) : [];
    const vistos = new Set();
    const exatos = [...porCodigo, ...porId].filter(valido).filter((l) => !vistos.has(l.id) && vistos.add(l.id)).map((l) => formatar(l, true));
    if (exatos.length) return { termo, tipo: 'CODIGO', resultados: exatos };

    // Não está no banco local (produto novo?): consulta direta no VF
    if (vf.configurado && termo.length >= 8) {
      try {
        const p = await vf.get(`/v1/produto/produtos/consulta/${encodeURIComponent(termo)}`);
        if (p?.id) {
          gravarProdutos(db, [p], config.lojaId);
          const cods = await vf.listarTodos(`/v1/produto/produtos/${p.id}/codigos-auxiliares`).catch(() => []);
          gravarCodigos(db, cods.map((c) => ({ ...c, produtoId: c.produtoId || p.id })));
          const l = db.prepare(`${SQL_LISTA} WHERE p.id = ?`).get(p.id);
          if (valido(l)) return { termo, tipo: 'CODIGO', resultados: [formatar(l, true)] };
        }
      } catch { /* segue: sem resultado */ }
    }
    return { termo, tipo: 'CODIGO', resultados: [] };
  }

  const palavras = normalizarTexto(termo).split(' ').filter(Boolean).slice(0, 6);
  const where = palavras.map(() => 'p.busca LIKE ?').join(' AND ');
  const args = palavras.map((w) => `%${w}%`);
  const linhas = db.prepare(`${SQL_LISTA} WHERE ${where}
    ORDER BY (p.busca LIKE ?) DESC, p.fora_de_linha ASC, COALESCE(a.vendido_90, 0) DESC, p.descricao LIMIT 60`).all(...args, `${palavras[0]}%`);
  return { termo, tipo: 'DESCRICAO', resultados: linhas.filter(valido).map((l) => formatar(l)) };
}

/** Ficha completa. aoVivo = atualiza saldo e preço no VF antes de analisar (com limite de tempo). */
export async function fichaProduto(ctx, produtoId, { aoVivo = true } = {}) {
  const { db, config } = ctx;
  let atualizacao = { aoVivo: false, mensagem: null };
  if (aoVivo && ctx.vf.configurado) {
    try {
      await Promise.race([
        atualizarProdutoAoVivo(ctx, produtoId),
        new Promise((_, rej) => setTimeout(() => rej(new Error('tempo esgotado')), 8000)),
      ]);
      atualizacao = { aoVivo: true, mensagem: null };
    } catch (e) {
      atualizacao = { aoVivo: false, mensagem: `Não foi possível atualizar o estoque agora no Varejo Fácil (${e.message}). Mostrando o último saldo baixado.` };
    }
  }
  const r = analisarProduto(db, config, produtoId);
  if (!r) return null;
  return { ...r, atualizacao };
}
