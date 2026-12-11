// Parâmetros das análises. Os valores padrão abaixo podem ser alterados na tela Configurações
// (ficam na tabela "config"). Nenhum parâmetro de compra é inventado: quando o Varejo Fácil
// não informa (prazo de entrega, estoque mínimo etc.), vale o que estiver configurado aqui.

export const PADROES = {
  // Locais de estoque considerados VENDÁVEIS (1 = GERAL). Avarias, vencidos etc. ficam de fora.
  locaisVendaveis: [1],

  // Seções do VF que ficam FORA de todas as análises (3 = APROPRIAÇÕES: almoxarifado e consumo interno).
  // Os dados continuam no banco; só não aparecem em indicadores, setor, famílias e compras.
  secoesIgnoradas: [3],

  // Demanda diária = média ponderada das janelas (só entram janelas com >= metade dos dias válidos).
  pesoJanela30: 0.5,
  pesoJanela60: 0.3,
  pesoJanela90: 0.2,

  // Tendência: média 30 dias ÷ média 90 dias (ou 60).
  tendenciaAlta: 1.2,
  tendenciaBaixa: 0.8,
  tendenciaMinDiasComVenda: 8,

  // Vendas em oferta: peso na demanda (1 = conta tudo; 0,5 = conta metade) e limite para o alerta (%).
  pesoVendasOferta: 1,
  alertaOfertaPct: 40,

  // Falta de mercadoria no passado (o VF não guarda histórico de saldo):
  // um produto que vende na maioria dos dias e fica muitos dias seguidos sem vender provavelmente
  // ficou sem estoque. Esses dias saem da média.
  detectarFaltaHistorica: true,
  faltaMinDias: 7,
  faltaFatorIntervalo: 4,
  faltaMinFrequencia: 0.5,

  // Irregularidade
  cvIrregular: 1.5,
  esporadicoPct: 20,

  // Classificação do giro: posição do produto entre os que venderam no mesmo grupo.
  // Percentis acumulados: até 10% = muito alto, até 30% = alto, até 60% = moderado, até 85% = baixo, resto = muito baixo.
  giroPercentilMuitoAlto: 10,
  giroPercentilAlto: 30,
  giroPercentilModerado: 60,
  giroPercentilBaixo: 85,
  giroMinProdutosComparacao: 5,
  giroBase: 'quantidade', // 'quantidade' (unidades/dia) ou 'valor' (R$/dia)
  // Limites absolutos (unidades por dia), usados quando não há produtos suficientes para comparar.
  giroAbsMuitoAlto: 5,
  giroAbsAlto: 2,
  giroAbsModerado: 0.5,
  giroAbsBaixo: 0.1,

  // Situação do estoque (dias de cobertura)
  prazoReposicaoDias: 7,
  diasSeguranca: 3,
  diasAtencao: 15,
  diasExcesso: 90,

  produtoNovoDias: 30,

  // Recomendação de compras (Etapa 3). Prazo de entrega e segurança: valem os de cima quando o
  // fornecedor ou o produto não tiverem os seus (cadastro do VF ou tela de Compras).
  coberturaAlvoDias: 30,
  considerarPedidosAbertos: true,
  pedidosValidadeDias: 30,
  comprasHistoricoDias: 180,
};

export const DESCRICOES = {
  locaisVendaveis: 'Locais de estoque vendáveis (IDs do Varejo Fácil, separados por vírgula)',
  secoesIgnoradas: 'Seções fora das análises, como almoxarifado (IDs do Varejo Fácil, separados por vírgula; vazio = nenhuma)',
  pesoJanela30: 'Peso da média dos últimos 30 dias na demanda',
  pesoJanela60: 'Peso da média dos últimos 60 dias na demanda',
  pesoJanela90: 'Peso da média dos últimos 90 dias na demanda',
  tendenciaAlta: 'Tendência de alta quando média 30d ÷ média 90d for pelo menos',
  tendenciaBaixa: 'Tendência de queda quando média 30d ÷ média 90d for no máximo',
  tendenciaMinDiasComVenda: 'Mínimo de dias com venda (90d) para calcular tendência',
  pesoVendasOferta: 'Peso das vendas em oferta na demanda (1 = 100%)',
  alertaOfertaPct: 'Alerta de influência de oferta acima de (% vendido em oferta, 30d)',
  detectarFaltaHistorica: 'Detectar provável falta de mercadoria no histórico',
  faltaMinDias: 'Falta provável: mínimo de dias seguidos sem venda',
  faltaFatorIntervalo: 'Falta provável: vezes o intervalo normal entre vendas',
  faltaMinFrequencia: 'Falta provável: só para produtos que vendem em pelo menos esta fração dos dias',
  cvIrregular: 'Venda irregular quando o coeficiente de variação for pelo menos',
  esporadicoPct: 'Venda esporádica quando vende em menos de (% dos dias)',
  giroPercentilMuitoAlto: 'Giro muito alto: entre os X% mais vendidos do grupo',
  giroPercentilAlto: 'Giro alto: até X% do grupo',
  giroPercentilModerado: 'Giro moderado: até X% do grupo',
  giroPercentilBaixo: 'Giro baixo: até X% do grupo (acima = muito baixo)',
  giroMinProdutosComparacao: 'Mínimo de produtos vendendo para comparar dentro do grupo',
  giroBase: 'Base da comparação do giro (quantidade ou valor)',
  giroAbsMuitoAlto: 'Sem comparação: giro muito alto a partir de (un./dia)',
  giroAbsAlto: 'Sem comparação: giro alto a partir de (un./dia)',
  giroAbsModerado: 'Sem comparação: giro moderado a partir de (un./dia)',
  giroAbsBaixo: 'Sem comparação: giro baixo a partir de (un./dia)',
  prazoReposicaoDias: 'Prazo de reposição padrão (dias)',
  diasSeguranca: 'Dias de segurança',
  diasAtencao: 'Atenção quando a cobertura for menor que (dias)',
  diasExcesso: 'Estoque excessivo quando a cobertura for maior que (dias)',
  produtoNovoDias: 'Produto novo: cadastrado há menos de (dias)',
  coberturaAlvoDias: 'Compras: comprar para cobrir quantos dias de venda (além do prazo de entrega)',
  considerarPedidosAbertos: 'Compras: descontar pedidos de compra em aberto no VF',
  pedidosValidadeDias: 'Compras: ignorar pedidos com entrega prevista há mais de (dias)',
  comprasHistoricoDias: 'Compras: dias de notas de entrada a consultar (fornecedor, embalagem e custo)',
};

export function lerParametros(db) {
  const p = { ...PADROES };
  for (const { chave, valor } of db.prepare('SELECT chave, valor FROM config').all()) {
    if (chave in PADROES) {
      try { p[chave] = JSON.parse(valor); } catch { /* mantém o padrão */ }
    }
  }
  return p;
}

/** Valida e grava parâmetros. Lança Error com mensagem amigável se algum valor for inválido. */
export function gravarParametros(db, novos, usuario) {
  const limpos = {};
  for (const [chave, valor] of Object.entries(novos || {})) {
    if (!(chave in PADROES)) continue;
    const padrao = PADROES[chave];
    let v = valor;
    if (Array.isArray(padrao)) {
      v = (Array.isArray(v) ? v : String(v).split(',')).map((x) => Number(String(x).trim())).filter((n) => Number.isInteger(n) && n > 0);
      if (!v.length && chave !== 'secoesIgnoradas') throw new Error(`${DESCRICOES[chave]}: informe pelo menos um número.`);
    } else if (typeof padrao === 'boolean') {
      v = v === true || v === 'true' || v === 1 || v === '1';
    } else if (typeof padrao === 'number') {
      v = Number(String(v).replace(',', '.'));
      if (!Number.isFinite(v) || v < 0) throw new Error(`${DESCRICOES[chave]}: valor inválido.`);
    } else if (chave === 'giroBase') {
      if (!['quantidade', 'valor'].includes(v)) throw new Error('Base do giro deve ser "quantidade" ou "valor".');
    }
    limpos[chave] = v;
  }
  const final = { ...lerParametros(db), ...limpos };
  const pesos = final.pesoJanela30 + final.pesoJanela60 + final.pesoJanela90;
  if (pesos <= 0) throw new Error('A soma dos pesos das janelas deve ser maior que zero.');
  if (!(final.giroPercentilMuitoAlto < final.giroPercentilAlto && final.giroPercentilAlto < final.giroPercentilModerado && final.giroPercentilModerado < final.giroPercentilBaixo && final.giroPercentilBaixo < 100)) {
    throw new Error('Os percentis do giro devem ser crescentes e menores que 100.');
  }
  if (!(final.giroAbsMuitoAlto > final.giroAbsAlto && final.giroAbsAlto > final.giroAbsModerado && final.giroAbsModerado > final.giroAbsBaixo)) {
    throw new Error('Os limites absolutos do giro devem ser decrescentes (muito alto > alto > moderado > baixo).');
  }
  if (final.tendenciaBaixa >= final.tendenciaAlta) throw new Error('O limite de queda deve ser menor que o de alta.');
  if (final.diasAtencao >= final.diasExcesso) throw new Error('Dias de atenção devem ser menores que os dias de excesso.');
  const agora = new Date().toISOString();
  const st = db.prepare('INSERT INTO config (chave, valor, alterado_em, alterado_por) VALUES (?, ?, ?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, alterado_em = excluded.alterado_em, alterado_por = excluded.alterado_por');
  for (const [chave, v] of Object.entries(limpos)) st.run(chave, JSON.stringify(v), agora, usuario || null);
  return final;
}
