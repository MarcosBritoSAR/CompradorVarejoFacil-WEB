// Cálculos de giro de UM produto: janelas, demanda, tendência, irregularidade, oferta,
// falta de mercadoria, confiabilidade e cobertura. Funções puras (sem banco), testadas em test/giro.test.mjs.
import { somarDias, diasEntre, arred } from '../util.mjs';

export const JANELAS = [7, 15, 30, 60, 90];

/**
 * @param {object} e
 * @param {string} e.ref            último dia completo (ontem), AAAA-MM-DD
 * @param {string} e.hoje           data de hoje
 * @param {Map<string,{q:number,qo:number,v:number}>} e.vendas  vendas por dia (q = quantidade, qo = em oferta, v = valor)
 * @param {(data:string)=>boolean} e.sincronizado  o dia já foi baixado do VF?
 * @param {Set<string>} [e.semEstoque] dias em que a foto do estoque mostrou saldo <= 0 o dia todo
 * @param {number|null} e.estoque   estoque vendável atual (null = desconhecido / não controla)
 * @param {string|null} [e.dataInclusao] data de cadastro do produto
 * @param {number} [e.vendidoHoje]
 * @param {object} e.params         parâmetros (analise/parametros.mjs)
 */
export function analisarVendas(e) {
  const { ref, hoje, vendas, sincronizado, params: P } = e;
  const semEstoque = e.semEstoque || new Set();
  const inclusao = e.dataInclusao ? String(e.dataInclusao).slice(0, 10) : null;
  const avisos = [];

  // ---- Série dos últimos 90 dias (do mais antigo ao mais recente)
  const serie = [];
  for (let i = 89; i >= 0; i--) {
    const data = somarDias(ref, -i);
    const venda = vendas.get(data);
    const q = venda?.q || 0;
    const qo = Math.min(venda?.qo || 0, q);
    const antesDoCadastro = inclusao ? data < inclusao && q === 0 : false;
    serie.push({
      data, q, qo, v: venda?.v || 0,
      sinc: sincronizado(data),
      // dia sem estoque pela foto diária; se mesmo assim vendeu, o saldo estava errado e o dia conta normalmente
      semEstoque: semEstoque.has(data) && q === 0,
      antesDoCadastro,
      falta: false,
    });
  }
  const base = (d) => d.sinc && !d.semEstoque && !d.antesDoCadastro;

  // ---- Falta de mercadoria provável no histórico (heurística)
  const periodosFalta = [];
  // Dias sem estoque pela foto diária (dado real)
  {
    let ini = null;
    serie.forEach((d, i) => {
      if (d.semEstoque && ini === null) ini = i;
      if ((!d.semEstoque || i === serie.length - 1) && ini !== null) {
        const fim = d.semEstoque ? i : i - 1;
        periodosFalta.push({ de: serie[ini].data, ate: serie[fim].data, dias: fim - ini + 1, origem: 'FOTO_ESTOQUE' });
        ini = null;
      }
    });
  }
  let paradoComEstoque = null;
  const basicos = serie.filter(base);
  const diasComVendaBase = basicos.filter((d) => d.q > 0).length;
  const frequencia = basicos.length ? diasComVendaBase / basicos.length : 0;
  if (P.detectarFaltaHistorica && basicos.length >= 14 && frequencia >= P.faltaMinFrequencia) {
    const limiar = Math.max(P.faltaMinDias, Math.ceil(P.faltaFatorIntervalo / frequencia));
    let ini = null;
    const fechar = (fim) => {
      const tam = fim - ini + 1;
      if (tam >= limiar) {
        const final = fim === serie.length - 1;
        if (final && e.estoque !== null && e.estoque > 0) {
          // Parou de vender e ainda tem estoque: não é falta, é sinal de queda (ou mercadoria escondida).
          paradoComEstoque = { desde: serie[ini].data, dias: tam };
        } else {
          for (let k = ini; k <= fim; k++) serie[k].falta = true;
          periodosFalta.push({ de: serie[ini].data, ate: serie[fim].data, dias: tam, origem: 'HEURISTICA' });
        }
      }
      ini = null;
    };
    serie.forEach((d, i) => {
      const zero = base(d) && d.q === 0;
      if (zero && ini === null) ini = i;
      if (!zero && ini !== null) fechar(i - 1);
    });
    if (ini !== null) fechar(serie.length - 1);
  }
  const valido = (d) => base(d) && !d.falta;
  const qAjustada = (d) => (d.q - d.qo) + d.qo * P.pesoVendasOferta;

  // ---- Janelas
  const janelas = {};
  for (const J of JANELAS) {
    const dias = serie.slice(-J);
    const sinc = dias.filter((d) => d.sinc);
    const validos = dias.filter(valido);
    const vendido = sinc.reduce((s, d) => s + d.q, 0);
    const valor = sinc.reduce((s, d) => s + d.v, 0);
    const ajustado = validos.reduce((s, d) => s + qAjustada(d), 0);
    janelas[J] = {
      dias: J,
      vendido: arred(vendido, 3),
      valor: arred(valor, 2),
      vendidoOferta: arred(sinc.reduce((s, d) => s + d.qo, 0), 3),
      diasSincronizados: sinc.length,
      diasValidos: validos.length,
      diasComVenda: dias.filter((d) => d.sinc && d.q > 0).length,
      media: validos.length ? ajustado / validos.length : null,
      suficiente: validos.length >= Math.ceil(J / 2),
    };
  }

  // ---- Demanda diária estimada (média ponderada 30/60/90)
  const pesos = { 30: P.pesoJanela30, 60: P.pesoJanela60, 90: P.pesoJanela90 };
  const usadas = [30, 60, 90].filter((J) => janelas[J].suficiente && pesos[J] > 0);
  let demanda = null;
  let baseDemanda = [];
  if (usadas.length) {
    const soma = usadas.reduce((s, J) => s + pesos[J], 0);
    demanda = usadas.reduce((s, J) => s + janelas[J].media * pesos[J], 0) / soma;
    baseDemanda = usadas.map((J) => ({ janela: J, peso: arred(pesos[J] / soma, 3), media: arred(janelas[J].media, 4) }));
  } else {
    // Histórico curto (produto novo ou poucos dias baixados): usa a maior janela com pelo menos 7 dias válidos.
    const J = [90, 60, 30, 15, 7].find((j) => janelas[j].diasValidos >= 7);
    if (J) {
      demanda = janelas[J].media;
      baseDemanda = [{ janela: J, peso: 1, media: arred(janelas[J].media, 4) }];
      avisos.push('Histórico curto: a demanda foi estimada com poucos dias e pode mudar bastante.');
    }
  }

  // ---- Tendência
  const j90 = janelas[90].suficiente ? janelas[90] : (janelas[60].suficiente ? janelas[60] : null);
  let tendencia = { tipo: null, razao: null, comparacao: null, motivo: null };
  if (!janelas[30].suficiente || !j90) {
    tendencia.motivo = 'Histórico insuficiente para avaliar tendência.';
  } else if (janelas[90].diasComVenda < P.tendenciaMinDiasComVenda) {
    tendencia.motivo = 'Poucas vendas para avaliar tendência.';
  } else if (!j90.media) {
    tendencia.motivo = 'Sem vendas na janela de comparação.';
  } else {
    const razao = janelas[30].media / j90.media;
    tendencia = {
      tipo: razao >= P.tendenciaAlta ? 'ALTA' : razao <= P.tendenciaBaixa ? 'QUEDA' : 'ESTAVEL',
      razao: arred(razao, 3),
      comparacao: `30 × ${j90.dias} dias`,
      motivo: null,
    };
  }

  // ---- Irregularidade (dias válidos dos últimos 90)
  const val90 = serie.filter(valido);
  let irregularidade = { tipo: null, cv: null, pctDiasComVenda: null };
  if (val90.length >= 14) {
    const qs = val90.map((d) => d.q);
    const media = qs.reduce((a, b) => a + b, 0) / qs.length;
    const dp = Math.sqrt(qs.reduce((s, x) => s + (x - media) ** 2, 0) / qs.length);
    const cv = media > 0 ? dp / media : null;
    const pct = (qs.filter((x) => x > 0).length / qs.length) * 100;
    irregularidade = {
      cv: arred(cv, 2),
      pctDiasComVenda: arred(pct, 1),
      tipo: media === 0 ? null : pct < P.esporadicoPct ? 'ESPORADICA' : cv >= P.cvIrregular ? 'IRREGULAR' : 'REGULAR',
    };
    if (irregularidade.tipo === 'ESPORADICA') avisos.push(`Venda esporádica: vendeu em só ${arred(pct, 0)}% dos dias. A média é pouco precisa.`);
    else if (irregularidade.tipo === 'IRREGULAR') avisos.push('Vendas muito irregulares (picos e dias fracos). Use a previsão com cautela.');
  }

  // ---- Oferta
  const j30 = janelas[30];
  const pctOferta = j30.vendido > 0 ? (j30.vendidoOferta / j30.vendido) * 100 : 0;
  const val30 = serie.slice(-30).filter(valido);
  const mediaSemOferta30 = val30.length ? val30.reduce((s, d) => s + (d.q - d.qo), 0) / val30.length : null;
  const oferta = { pct30: arred(pctOferta, 1), mediaSemOferta30: arred(mediaSemOferta30, 4), alerta: pctOferta >= P.alertaOfertaPct && j30.vendido > 0 };
  if (oferta.alerta) avisos.push(`${arred(pctOferta, 0)}% das vendas dos últimos 30 dias foram em oferta. A demanda sem oferta pode ser menor.`);

  // ---- Faltas e paradas
  const diasFalta = serie.filter((d) => d.falta).length;
  if (periodosFalta.some((p) => p.origem === 'HEURISTICA')) {
    avisos.push(`Provável falta de mercadoria em ${diasFalta} dia(s) dos últimos 90 (o produto costuma vender e ficou dias seguidos sem venda). Esses dias não entraram na média.`);
  }
  const diasSemEstoqueFoto = serie.filter((d) => d.semEstoque).length;
  if (diasSemEstoqueFoto) avisos.push(`${diasSemEstoqueFoto} dia(s) sem estoque registrados pela foto diária; não entraram na média.`);
  if (paradoComEstoque) avisos.push(`Sem vendas há ${paradoComEstoque.dias} dias, mesmo com estoque. Confira se a mercadoria está exposta, com preço e etiqueta corretos.`);

  // ---- Última venda
  let ultimaVenda = null;
  for (let i = serie.length - 1; i >= 0; i--) if (serie[i].q > 0) { ultimaVenda = serie[i].data; break; }
  if ((e.vendidoHoje || 0) > 0) ultimaVenda = hoje;

  // ---- Confiabilidade
  const v90 = janelas[90];
  const diasValidosMax = Math.max(...JANELAS.map((J) => janelas[J].diasValidos));
  let confianca;
  if (!v90.vendido && !(e.vendidoHoje > 0)) confianca = 'INSUFICIENTE';
  else if (diasValidosMax >= 60 && v90.diasComVenda >= 20) confianca = 'ALTA';
  else if (diasValidosMax >= 30 && v90.diasComVenda >= 8) confianca = 'MEDIA';
  else confianca = 'BAIXA';
  if (irregularidade.tipo === 'ESPORADICA' && confianca === 'ALTA') confianca = 'MEDIA';

  // ---- Produto novo / histórico parcial
  if (inclusao && diasEntre(inclusao, hoje) < P.produtoNovoDias) avisos.push(`Produto novo (cadastrado em ${inclusao.split('-').reverse().join('/')}).`);
  const naoSinc = serie.filter((d) => !d.sinc).length;
  if (naoSinc) avisos.push(`Histórico de vendas ainda sendo baixado: ${90 - naoSinc} de 90 dias disponíveis.`);

  // ---- Cobertura
  const cobertura = calcularCobertura(e.estoque, demanda, hoje);

  return {
    janelas,
    demandaDiaria: demanda === null ? null : arred(demanda, 4),
    mediaSemanal: demanda === null ? null : arred(demanda * 7, 3),
    mediaMensal: demanda === null ? null : arred(demanda * 30, 3),
    baseDemanda,
    tendencia,
    irregularidade,
    oferta,
    falta: { diasExcluidos: diasFalta + diasSemEstoqueFoto, periodos: periodosFalta },
    paradoComEstoque,
    vendidoHoje: e.vendidoHoje || 0,
    ultimaVenda,
    diasSemVenda: ultimaVenda ? diasEntre(ultimaVenda, hoje) : null,
    confianca,
    cobertura,
    avisos,
    serie: serie.map((d) => ({ data: d.data, q: arred(d.q, 3), qo: arred(d.qo, 3), sinc: d.sinc, falta: d.falta || d.semEstoque })),
  };
}

/** Cobertura do estoque. Nunca divide por zero nem devolve infinito. */
export function calcularCobertura(estoque, demanda, hoje) {
  if (estoque === null || estoque === undefined) {
    return { status: 'SEM_INFORMACAO', dias: null, meses: null, dataPrevista: null, mensagem: 'Estoque não disponível.' };
  }
  if (estoque < 0) {
    return { status: 'NEGATIVO', dias: null, meses: null, dataPrevista: null, mensagem: 'Saldo negativo no Varejo Fácil: o estoque está inconsistente e precisa ser conferido. Não é possível prever.' };
  }
  if (estoque === 0) {
    return { status: 'SEM_ESTOQUE', dias: 0, meses: 0, dataPrevista: null, mensagem: 'Sem estoque.' };
  }
  if (demanda === null || !(demanda > 0)) {
    return { status: 'SEM_DEMANDA', dias: null, meses: null, dataPrevista: null, mensagem: 'Não há vendas suficientes no período analisado para calcular uma previsão confiável.' };
  }
  const dias = estoque / demanda;
  return {
    status: 'OK',
    dias: arred(dias, 1),
    meses: arred(dias / 30, 1),
    dataPrevista: dias <= 3650 ? somarDias(hoje, Math.floor(dias)) : null,
    mensagem: 'Estimativa pelo ritmo médio de vendas. Não é garantia de quando o estoque vai acabar.',
  };
}
