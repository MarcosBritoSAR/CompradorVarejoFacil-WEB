// Visão geral: indicadores gerais a partir do cache de análises (todos os produtos com venda ou estoque).
import { GIROS, SITUACOES } from '../analise/classificacao.mjs';

const RELEVANTE = '(a.vendido_90 > 0 OR a.estoque > 0)';

export function visaoGeral(db) {
  const c = db.prepare(`SELECT
      COUNT(*) AS total,
      SUM(a.baixo_giro) AS baixoGiro,
      SUM(a.situacao = 'EXCESSO') AS excesso,
      SUM(a.situacao = 'RUPTURA') AS ruptura,
      SUM(a.situacao = 'SEM_ESTOQUE' AND a.demanda_diaria > 0) AS semEstoque,
      SUM(a.precisa_repor) AS precisaRepor,
      SUM(a.situacao = 'INCONSISTENTE') AS inconsistente,
      SUM(a.situacao = 'SAUDAVEL') AS saudavel,
      MAX(a.calculado_em) AS calculadoEm
    FROM analises a WHERE ${RELEVANTE}`).get();

  const lista = (where, ordem, n = 8) => db.prepare(`SELECT a.produto_id AS id, p.descricao, p.unidade, a.estoque, a.demanda_diaria, a.cobertura_dias,
      a.vendido_30, a.giro, a.situacao, a.json FROM analises a JOIN produtos p ON p.id = a.produto_id
      WHERE ${RELEVANTE} AND ${where} ORDER BY ${ordem} LIMIT ${n}`).all()
    .map((l) => ({
      id: l.id, descricao: l.descricao, unidade: l.unidade, estoque: l.estoque, demandaDiaria: l.demanda_diaria,
      coberturaDias: l.cobertura_dias, vendido30: l.vendido_30,
      giro: { codigo: l.giro, nome: GIROS[l.giro] }, situacao: { codigo: l.situacao, nome: SITUACOES[l.situacao] },
      etiquetas: JSON.parse(l.json).etiquetas || [],
    }));

  const giros = Object.fromEntries(db.prepare(`SELECT a.giro, COUNT(*) AS n FROM analises a WHERE ${RELEVANTE} GROUP BY a.giro`).all().map((g) => [g.giro, g.n]));

  return {
    indicadores: {
      total: c.total || 0,
      baixoGiro: c.baixoGiro || 0,
      excesso: c.excesso || 0,
      possivelRuptura: (c.ruptura || 0) + (c.semEstoque || 0),
      precisaRepor: c.precisaRepor || 0,
      saudavel: c.saudavel || 0,
      inconsistente: c.inconsistente || 0,
    },
    giros,
    calculadoEm: c.calculadoEm,
    listas: {
      ruptura: lista("a.situacao IN ('RUPTURA','SEM_ESTOQUE') AND a.demanda_diaria > 0 AND a.confianca IN ('ALTA','MEDIA')", 'a.demanda_diaria DESC'),
      paradosComEstoque: lista("a.json LIKE '%PARADO_COM_ESTOQUE%' OR (a.giro = 'SEM_VENDAS' AND a.estoque > 0)", 'a.estoque DESC'),
      excesso: lista("a.situacao = 'EXCESSO'", 'a.cobertura_dias DESC'),
    },
  };
}
