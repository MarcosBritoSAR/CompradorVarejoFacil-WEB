// Classificação do giro (relativa ao grupo do produto) e situação do estoque. Funções puras.

export const GIROS = {
  MUITO_ALTO: 'Giro muito alto',
  ALTO: 'Giro alto',
  MODERADO: 'Giro moderado',
  BAIXO: 'Giro baixo',
  MUITO_BAIXO: 'Giro muito baixo',
  SEM_VENDAS: 'Sem vendas no período',
  SEM_DADOS: 'Histórico insuficiente',
};

export const SITUACOES = {
  SEM_ESTOQUE: 'Sem estoque',
  RUPTURA: 'Possível ruptura',
  ATENCAO: 'Necessidade de atenção',
  SAUDAVEL: 'Estoque saudável',
  EXCESSO: 'Estoque excessivo',
  PARADO: 'Estoque parado',
  INCONSISTENTE: 'Saldo inconsistente',
  SEM_HISTORICO: 'Sem histórico suficiente',
  NAO_CONTROLA: 'Não controla estoque',
};

/**
 * Classifica o giro.
 * @param {number|null} valor       demanda diária (ou R$/dia, conforme params.giroBase)
 * @param {number[]} pares          valores dos produtos que venderam no mesmo grupo (inclui o próprio)
 * @param {{vendeu90:boolean, historicoIncompleto?:boolean, nivel:string}} ctx
 */
export function classificarGiro(valor, pares, ctx, P) {
  if (!ctx.vendeu90) {
    // Sem venda, mas com histórico ainda incompleto: não dá para afirmar que o produto não vende.
    if (ctx.historicoIncompleto) return { giro: 'SEM_DADOS', criterio: 'Histórico de vendas ainda sendo baixado.' };
    return { giro: 'SEM_VENDAS', criterio: 'Nenhuma venda nos últimos 90 dias.' };
  }
  if (valor === null || valor === undefined) return { giro: 'SEM_DADOS', criterio: 'Histórico insuficiente para classificar.' };
  const positivos = pares.filter((x) => x > 0);
  if (positivos.length >= P.giroMinProdutosComparacao && valor > 0) {
    // posição percentual: fração dos produtos do grupo que vendem MAIS que este
    const acima = positivos.filter((x) => x > valor).length;
    const pct = ((acima + 1) / positivos.length) * 100;
    const giro = pct <= P.giroPercentilMuitoAlto ? 'MUITO_ALTO'
      : pct <= P.giroPercentilAlto ? 'ALTO'
        : pct <= P.giroPercentilModerado ? 'MODERADO'
          : pct <= P.giroPercentilBaixo ? 'BAIXO' : 'MUITO_BAIXO';
    return {
      giro,
      posicao: acima + 1,
      total: positivos.length,
      percentil: Math.round(pct),
      criterio: `${acima + 1}º de ${positivos.length} produtos que venderam ${ctx.nivel === 'SECAO' ? 'na seção' : 'no grupo'} (entre os ${Math.round(pct)}% mais vendidos).`,
    };
  }
  const v = valor || 0;
  const giro = v >= P.giroAbsMuitoAlto ? 'MUITO_ALTO' : v >= P.giroAbsAlto ? 'ALTO' : v >= P.giroAbsModerado ? 'MODERADO' : v >= P.giroAbsBaixo ? 'BAIXO' : 'MUITO_BAIXO';
  return { giro, criterio: 'Poucos produtos para comparar no grupo: classificado pelos limites absolutos (unidades por dia).' };
}

/**
 * Situação do estoque e etiquetas.
 * @param {object} a  { estoque, controlaEstoque, demanda, cobertura, giro, confianca, estoqueMinimo, estoqueMaximo, paradoComEstoque }
 */
export function avaliarSituacao(a, P) {
  const etiquetas = [];
  let situacao;
  const limiteRuptura = P.prazoReposicaoDias + P.diasSeguranca;
  const dias = a.cobertura?.dias;
  if (!a.controlaEstoque) situacao = 'NAO_CONTROLA';
  else if (a.cobertura?.status === 'NEGATIVO') situacao = 'INCONSISTENTE';
  else if (a.cobertura?.status === 'SEM_ESTOQUE') situacao = 'SEM_ESTOQUE';
  // demanda 0 = não vendeu nada (parado); demanda null = histórico curto demais para estimar
  else if (a.cobertura?.status === 'SEM_DEMANDA') situacao = a.demanda === 0 && a.estoque > 0 && a.giro === 'SEM_VENDAS' ? 'PARADO' : 'SEM_HISTORICO';
  else if (a.cobertura?.status !== 'OK') situacao = 'SEM_HISTORICO';
  else if (a.estoqueMinimo > 0 && a.estoque < a.estoqueMinimo) situacao = 'RUPTURA';
  else if (dias < limiteRuptura) situacao = 'RUPTURA';
  else if (dias < P.diasAtencao) situacao = 'ATENCAO';
  else if (a.estoqueMaximo > 0 && a.estoque > a.estoqueMaximo) situacao = 'EXCESSO';
  else if (dias > P.diasExcesso) situacao = 'EXCESSO';
  else situacao = 'SAUDAVEL';

  const baixoGiro = a.estoque > 0 && ['BAIXO', 'MUITO_BAIXO', 'SEM_VENDAS'].includes(a.giro);
  if (baixoGiro) etiquetas.push('BAIXO_GIRO');
  if (a.paradoComEstoque) etiquetas.push('PARADO_COM_ESTOQUE');
  if (a.confianca === 'BAIXA') etiquetas.push('CONFIANCA_BAIXA');

  const precisaRepor = a.controlaEstoque && a.demanda > 0 && a.confianca !== 'INSUFICIENTE'
    && ['SEM_ESTOQUE', 'RUPTURA', 'ATENCAO'].includes(situacao);

  return { situacao, etiquetas, baixoGiro, precisaRepor, limiteRuptura };
}
