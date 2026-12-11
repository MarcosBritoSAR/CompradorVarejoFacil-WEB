// Agrupamento de produtos equivalentes em famílias de compra (Etapa 3).
// Princípio: não consolidar sem segurança. Família automática nasce "sugerida" e só entra no cálculo
// depois de aprovada. As famílias do VF entram aprovadas, a não ser que a checagem encontre
// tamanhos, unidades ou grupos diferentes (aí ficam "para revisar").
import { transacao } from '../db.mjs';
import { normalizarTexto, agoraIso } from '../util.mjs';
import { lerParametros } from '../analise/parametros.mjs';

// ---------------------------------------------------------------- apresentação (tamanho da embalagem)
const UNIDADES = {
  KG: ['g', 1000], KGS: ['g', 1000], G: ['g', 1], GR: ['g', 1], GRS: ['g', 1], MG: ['g', 0.001],
  L: ['ml', 1000], LT: ['ml', 1000], LTS: ['ml', 1000], LITRO: ['ml', 1000], LITROS: ['ml', 1000], ML: ['ml', 1],
  M: ['cm', 100], MT: ['cm', 100], MTS: ['cm', 100], CM: ['cm', 1], MM: ['cm', 0.1],
};
const RE_MEDIDA = /(\d+(?:[.,]\d+)?)\s*(KGS?|GRS?|G|MG|LITROS?|LTS?|L|ML|MTS?|M|CM|MM)(?![A-Z])/g;
const RE_MULTIPLO = /(?:\bC\/\s*|\bCX\s*C?\/?\s*|\bCOM\s+|\b)(\d+)\s*(?:UN|UND|UNID|UNIDADES|X)\b|\bC\/\s*(\d+)\b|\b(\d+)\s*X\s*(?=\d)/g;

/** Extrai a apresentação da descrição: "ARROZ T1 5KG" → { medida: '5000g', multiplo: null, texto: '5 kg' }. */
export function extrairApresentacao(descricao) {
  const d = normalizarTexto(descricao);
  let medida = null;
  let texto = null;
  for (const m of d.matchAll(RE_MEDIDA)) {
    const valor = Number(m[1].replace(',', '.'));
    const [base, fator] = UNIDADES[m[2]];
    if (!(valor > 0)) continue;
    medida = `${+(valor * fator).toFixed(3)}${base}`;
    texto = `${m[1]} ${m[2].toLowerCase()}`;
  }
  let multiplo = null;
  for (const m of d.matchAll(RE_MULTIPLO)) {
    const n = Number(m[1] || m[2] || m[3]);
    if (n > 1) multiplo = n;
  }
  return { medida, multiplo, texto: [multiplo ? `c/${multiplo}` : null, texto].filter(Boolean).join(' ') || null };
}

// Números soltos que sobram (numeração de calçado 37/38, cores 40, linhas etc.) também separam produtos.
export function numerosSoltos(descricao) {
  return normalizarTexto(descricao).replace(RE_MEDIDA, ' ').replace(RE_MULTIPLO, ' ').replace(/[^A-Z0-9 ]/g, ' ').split(' ').filter((t) => /^\d+$/.test(t)).sort().join('-');
}
const chaveApresentacao = (a, descricao = '') => `${a.medida || '-'}|${a.multiplo || 1}|${numerosSoltos(descricao)}`;

// ---------------------------------------------------------------- núcleo da descrição
const ABREVIACOES = {
  PTO: 'PEITO', REFRIG: 'REFRIGERANTE', REF: 'REFRIGERANTE', BCO: 'BRANCO', BCA: 'BRANCA', TRAD: 'TRADICIONAL', TRADIC: 'TRADICIONAL',
  INT: 'INTEGRAL', DESN: 'DESNATADO', SACH: 'SACHE', SAB: 'SABONETE', DET: 'DETERGENTE', AMAC: 'AMACIANTE', CR: 'CREME', BISC: 'BISCOITO',
  MAC: 'MACARRAO', ACUC: 'ACUCAR', CHOC: 'CHOCOLATE', MOR: 'MORANGO', CONG: 'CONGELADO', FGO: 'FRANGO', LIQ: 'LIQUIDO', PCT: 'PACOTE',
};
const VAZIAS = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'COM', 'C', 'E', 'P', 'PARA', 'EM', 'S', 'SEM', 'UN', 'UND', 'CX', 'PC', 'PCT', 'PACOTE', 'X']);

/** Termos que descrevem o produto, sem a apresentação, números soltos e palavras vazias. */
export function termos(descricao) {
  const d = normalizarTexto(descricao).replace(RE_MEDIDA, ' ').replace(/[^A-Z0-9 ]/g, ' ');
  return d.split(' ').filter(Boolean).map((t) => ABREVIACOES[t] || t)
    .filter((t) => !VAZIAS.has(t) && !/^\d+([.,]\d+)?$/.test(t) && t.length > 1);
}

/**
 * Sugere famílias a partir de produtos (cada um: id, descricao, secaoId, grupoId, subgrupoId, unidade).
 * Regras de bloqueio: mesmo grupo e subgrupo, mesma unidade de venda e mesma apresentação.
 * Dois produtos entram juntos se a descrição for igual, ou diferir em exatamente UM termo (a marca,
 * o sabor ou a cor), mantendo o primeiro termo (o tipo do produto) e pelo menos 2 termos em comum.
 * Grupos de todos-diferem-no-mesmo-termo evitam a "corrente" (A~B, B~C, mas A≠C).
 */
export function sugerirAgrupamentos(produtos) {
  const baldes = new Map();
  for (const p of produtos) {
    const ap = extrairApresentacao(p.descricao);
    const ts = [...new Set(termos(p.descricao))];
    if (ts.length < 2) continue;
    const balde = `${p.secaoId}|${p.grupoId}|${p.subgrupoId ?? '-'}|${String(p.unidade || 'UN').toUpperCase()}|${chaveApresentacao(ap, p.descricao)}`;
    if (!baldes.has(balde)) baldes.set(balde, []);
    baldes.get(balde).push({ ...p, ap, ts });
  }
  const sugestoes = [];
  for (const itens of baldes.values()) {
    if (itens.length < 2) continue;
    // chave = termos menos um (nunca o primeiro); quem compartilha a chave difere só naquele termo
    const porChave = new Map();
    for (const it of itens) {
      const primeiro = it.ts[0];
      const resto = it.ts.slice(1);
      const add = (chave, termo) => {
        if (!porChave.has(chave)) porChave.set(chave, []);
        porChave.get(chave).push({ it, termo });
      };
      add(`=${[primeiro, ...[...resto].sort()].join(' ')}`, null); // descrição igual (cadastro duplicado)
      if (resto.length >= 2) { // pelo menos 2 termos em comum além do que muda
        for (let i = 0; i < resto.length; i++) add([primeiro, ...resto.filter((_, j) => j !== i).sort()].join(' '), resto[i]);
      }
    }
    const usados = new Set();
    const candidatos = [...porChave.entries()].filter(([, l]) => l.length >= 2).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
    for (const [chave, lista] of candidatos) {
      const livres = lista.filter((x) => !usados.has(x.it.id));
      const ids = new Set(livres.map((x) => x.it.id));
      if (ids.size < 2) continue;
      for (const x of livres) usados.add(x.it.id);
      const variacoes = [...new Set(livres.map((x) => x.termo).filter(Boolean))];
      const ap = livres[0].it.ap;
      const igual = chave.startsWith('=');
      sugestoes.push({
        nome: `${igual ? chave.slice(1) : chave}${ap.texto ? ` ${ap.texto.toUpperCase()}` : ''}`,
        produtos: [...ids].sort((a, b) => a - b),
        motivo: igual
          ? `Descrições iguais, mesma apresentação${ap.texto ? ` (${ap.texto})` : ''} e grupo: pode ser cadastro repetido.`
          : `Mesma descrição, apresentação${ap.texto ? ` (${ap.texto})` : ''} e grupo; muda só: ${variacoes.slice(0, 6).join(', ')}${variacoes.length > 6 ? '…' : ''}.`,
      });
    }
  }
  return sugestoes;
}

/** Checagem de uma família: tamanhos, unidades ou grupos diferentes pedem revisão. */
export function checarFamilia(produtos) {
  const problemas = [];
  const aps = new Set(produtos.map((p) => chaveApresentacao(extrairApresentacao(p.descricao))));
  if (aps.size > 1) {
    const textos = [...new Set(produtos.map((p) => extrairApresentacao(p.descricao).texto || 'sem tamanho'))];
    problemas.push(`tamanhos diferentes (${textos.slice(0, 5).join(', ')}${textos.length > 5 ? '…' : ''})`);
  } else if (new Set(produtos.map((p) => numerosSoltos(p.descricao))).size > 1) {
    problemas.push('numerações diferentes na descrição (ex.: tamanhos de calçado)');
  }
  if (new Set(produtos.map((p) => String(p.unidade || 'UN').toUpperCase())).size > 1) problemas.push('unidades de venda diferentes (KG e UN)');
  if (new Set(produtos.map((p) => `${p.secaoId}|${p.grupoId}`)).size > 1) problemas.push('produtos de grupos diferentes');
  return problemas;
}

// ---------------------------------------------------------------- banco
function produtosPorId(db, ids) {
  if (!ids.length) return [];
  return db.prepare(`SELECT id, descricao, secao_id AS secaoId, grupo_id AS grupoId, subgrupo_id AS subgrupoId, unidade FROM produtos
    WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids);
}
const assinatura = (ids) => [...ids].sort((a, b) => a - b).join(',');

/**
 * Atualiza as famílias: importa as do VF (sem mexer nas que o usuário já revisou) e refaz as sugestões
 * automáticas para os produtos com venda ou estoque que ainda não estão em nenhuma família.
 */
export function atualizarFamilias(db) {
  const agora = agoraIso();
  const r = { vfNovas: 0, vfRevisar: 0, sugestoes: 0 };
  const ignoradas = new Set(lerParametros(db).secoesIgnoradas || []);
  transacao(db, () => {
    // 0. Produtos de seções ignoradas (ex.: Apropriações) saem de todas as famílias
    if (ignoradas.size) {
      const lista = [...ignoradas].join(',');
      db.exec(`DELETE FROM familia_itens WHERE produto_id IN (SELECT id FROM produtos WHERE secao_id IN (${lista}))`);
      db.exec(`DELETE FROM familias_compra WHERE origem = 'VF' AND editada = 0 AND id NOT IN (SELECT familia_id FROM familia_itens GROUP BY familia_id HAVING COUNT(*) >= 2)`);
      db.exec(`UPDATE familias_compra SET status = 'REJEITADA', motivo = 'Ficou com menos de 2 produtos.' WHERE status <> 'REJEITADA'
               AND id NOT IN (SELECT familia_id FROM familia_itens GROUP BY familia_id HAVING COUNT(*) >= 2)`);
    }
    // 1. Famílias do VF
    const existentes = new Map(db.prepare('SELECT * FROM familias_compra WHERE vf_id IS NOT NULL').all().map((f) => [f.vf_id, f]));
    const insFam = db.prepare(`INSERT INTO familias_compra (nome, origem, vf_id, status, motivo, assinatura, criada_em, alterada_em)
      VALUES (?, 'VF', ?, ?, ?, ?, ?, ?)`);
    const insItem = db.prepare('INSERT OR IGNORE INTO familia_itens (familia_id, produto_id) VALUES (?, ?)');
    for (const f of db.prepare('SELECT id, descricao, produtos_json FROM familias').all()) {
      let ids = [];
      try { ids = JSON.parse(f.produtos_json).map(Number).filter(Boolean); } catch { /* */ }
      const prods = produtosPorId(db, ids).filter((p) => !ignoradas.has(p.secaoId));
      if (prods.length < 2) continue;
      const atual = existentes.get(f.id);
      if (atual && (atual.editada || atual.status === 'REJEITADA')) continue; // decisão do usuário prevalece
      const problemas = checarFamilia(prods);
      const status = problemas.length ? 'REVISAR' : 'APROVADA';
      const motivo = problemas.length ? `Família do VF com ${problemas.join('; ')}.` : 'Família do cadastro do VF.';
      const sig = assinatura(prods.map((p) => p.id));
      if (!atual) {
        const id = Number(insFam.run(f.descricao, f.id, status, motivo, sig, agora, agora).lastInsertRowid);
        for (const p of prods) insItem.run(id, p.id);
        r.vfNovas++;
      } else if (atual.assinatura !== sig || atual.status !== status || atual.nome !== f.descricao) {
        if (atual.assinatura !== sig) {
          db.prepare('DELETE FROM familia_itens WHERE familia_id = ?').run(atual.id);
          for (const p of prods) insItem.run(atual.id, p.id);
        }
        db.prepare('UPDATE familias_compra SET nome = ?, status = ?, motivo = ?, assinatura = ?, alterada_em = ? WHERE id = ?').run(f.descricao, status, motivo, sig, agora, atual.id);
      }
      if (status === 'REVISAR') r.vfRevisar++;
    }

    // 2. Sugestões automáticas: refeitas do zero (as já aprovadas viram famílias normais e ficam)
    db.exec(`DELETE FROM familia_itens WHERE familia_id IN (SELECT id FROM familias_compra WHERE status = 'SUGERIDA' AND origem = 'SUGERIDA');
             DELETE FROM familias_compra WHERE status = 'SUGERIDA' AND origem = 'SUGERIDA';`);
    const rejeitadas = new Set(db.prepare("SELECT assinatura FROM familias_compra WHERE status = 'REJEITADA'").all().map((x) => x.assinatura));
    const livres = db.prepare(`SELECT p.id, p.descricao, p.secao_id AS secaoId, p.grupo_id AS grupoId, p.subgrupo_id AS subgrupoId, p.unidade
      FROM produtos p JOIN analises a ON a.produto_id = p.id
      WHERE (a.vendido_90 > 0 OR a.estoque > 0) AND p.fora_de_linha = 0
        AND p.id NOT IN (SELECT fi.produto_id FROM familia_itens fi JOIN familias_compra f ON f.id = fi.familia_id WHERE f.status <> 'REJEITADA')`).all();
    const insSug = db.prepare(`INSERT INTO familias_compra (nome, origem, status, motivo, assinatura, criada_em, alterada_em) VALUES (?, 'SUGERIDA', 'SUGERIDA', ?, ?, ?, ?)`);
    for (const s of sugerirAgrupamentos(livres)) {
      const sig = assinatura(s.produtos);
      if (rejeitadas.has(sig)) continue;
      const id = Number(insSug.run(s.nome, s.motivo, sig, agora, agora).lastInsertRowid);
      for (const pid of s.produtos) insItem.run(id, pid);
      r.sugestoes++;
    }
  });
  return r;
}
