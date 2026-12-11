// Ficha do produto: informações, estoque, previsão de esgotamento, giro, classificação e gráficos.
import { api, esc, qtd, num, dinheiro, data, haQuanto, seloGiro, seloSituacao, ICONES, carregando, erroHtml } from '../util.js';
import { barras, barrasHorizontais, CORES } from '../graficos.js';

const CONFIANCA = {
  ALTA: ['s-ok', 'Confiabilidade alta'],
  MEDIA: ['s-info', 'Confiabilidade média'],
  BAIXA: ['s-atencao', 'Confiabilidade baixa'],
  INSUFICIENTE: ['s-neutro', 'Histórico insuficiente'],
};
const TENDENCIA = { ALTA: ['s-ok', '▲ Vendas em alta'], QUEDA: ['s-perigo', '▼ Vendas em queda'], ESTAVEL: ['s-neutro', '● Vendas estáveis'] };
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export async function telaProduto(el, { id, ainda }) {
  el.innerHTML = carregando('Atualizando estoque no Varejo Fácil e analisando…');
  const r = await api(`/api/produtos/${encodeURIComponent(id)}`);
  if (!ainda()) return;
  render(el, r, ainda);
}

function render(el, r, ainda) {
  const { produto: p, estoque: e, vendas: v, analise: a, parametros: P } = r;
  const un = p.unidade;
  const ean = p.codigos.filter((c) => c.tipo === 'EAN' || /^\d{8,14}$/.test(c.codigo));
  const tend = a.tendencia.tipo ? TENDENCIA[a.tendencia.tipo] : null;
  const conf = CONFIANCA[a.confianca];

  const alertas = [];
  if (r.atualizacao?.mensagem) alertas.push({ tipo: 'alerta', texto: r.atualizacao.mensagem });
  for (const t of a.avisos) alertas.push({ tipo: 'alerta', texto: t });
  if (p.foraDeLinha) alertas.push({ tipo: 'info', texto: 'Produto marcado como fora de linha no Varejo Fácil.' });

  el.innerHTML = `
    <div class="linha" style="margin-bottom:12px">
      <button class="btn btn-peq" id="voltar">${ICONES.voltar} Voltar</button>
      <span class="espaco"></span>
      <button class="btn btn-peq" id="atualizar">${ICONES.atualizar} Atualizar</button>
    </div>

    <div class="cab-prod">
      <div style="flex:1;min-width:240px">
        <h1>${esc(p.descricao)}</h1>
        <div class="codigos">Código interno <b>${esc(p.codigoInterno)}</b>${ean.length ? ` · EAN ${ean.slice(0, 3).map((c) => `<b>${esc(c.codigo)}</b>${c.fator > 1 ? ` (cx ${num(c.fator, 0)})` : ''}`).join(', ')}` : ''}</div>
      </div>
      <div class="selos">
        ${seloSituacao(a.situacao)}
        ${seloGiro(a.giro)}
        ${a.situacao.etiquetas.includes('BAIXO_GIRO') && !['BAIXO', 'MUITO_BAIXO', 'SEM_VENDAS'].includes(a.giro.codigo) ? '<span class="selo s-atencao">Baixo giro</span>' : ''}
        ${tend ? `<span class="selo ${tend[0]}">${tend[1]}</span>` : ''}
      </div>
    </div>

    ${alertas.length ? `<div class="alertas" style="margin-bottom:16px">${alertas.map((x) => `<div class="alerta ${x.tipo === 'info' ? 'info' : ''}">${x.tipo === 'info' ? ICONES.info : ICONES.alerta}<div>${esc(x.texto)}</div></div>`).join('')}</div>` : ''}

    <div class="grade grade-2">
      <section class="painel">
        <h2>Previsão de esgotamento</h2>
        ${blocoCobertura(a, e, un, P)}
      </section>
      <section class="painel">
        <h2>Estoque</h2>
        ${blocoEstoque(p, e, un)}
      </section>
    </div>

    <section class="painel" style="margin-top:16px">
      <div class="linha" style="margin-bottom:12px"><h2 style="margin:0">Giro e vendas</h2><span class="espaco"></span>
        <span class="selo ${conf[0]}" title="Quanto o histórico permite confiar na previsão">${conf[1]}</span></div>
      <div class="destaque">
        <div class="bloco"><div class="r">Média diária</div><div class="v">${a.demandaDiaria === null ? '—' : num(a.demandaDiaria, a.demandaDiaria < 10 ? 2 : 1)}</div><div class="d">${esc((un || 'un').toLowerCase())} por dia</div></div>
        <div class="bloco"><div class="r">Média semanal</div><div class="v">${a.mediaSemanal === null ? '—' : num(a.mediaSemanal, 1)}</div><div class="d">${esc((un || 'un').toLowerCase())} por semana</div></div>
        <div class="bloco"><div class="r">Média mensal</div><div class="v">${a.mediaMensal === null ? '—' : num(a.mediaMensal, 1)}</div><div class="d">${esc((un || 'un').toLowerCase())} por mês</div></div>
        <div class="bloco"><div class="r">Vendido hoje</div><div class="v">${num(v.hoje, 2)}</div><div class="d">${v.hojeAtualizadoEm ? `atualizado ${haQuanto(v.hojeAtualizadoEm)}` : 'parcial'}</div></div>
      </div>
      <p class="nota" style="margin:10px 0 0">${explicarDemanda(a)}</p>

      <div style="overflow-x:auto;margin-top:14px">
        <table class="tabela">
          <thead><tr><th>Período</th><th class="dir">Vendido</th><th class="dir">Valor</th><th class="dir">Dias com venda</th><th class="dir">Média/dia</th><th class="dir">Em oferta</th></tr></thead>
          <tbody>${[7, 15, 30, 60, 90].map((J) => linhaJanela(v.janelas[J], un)).join('')}</tbody>
        </table>
      </div>
      <p class="nota" style="margin:8px 0 0">Períodos até ontem (${data(v.referencia)}). Média/dia considera só os dias válidos: dias já baixados, depois do cadastro e sem falta de mercadoria.</p>

      <div class="grade grade-3" style="margin-top:16px">
        <div><h3>Classificação</h3><div>${seloGiro(a.giro)}</div><p class="nota" style="margin:6px 0 0">${esc(a.giro.criterio || '')}</p></div>
        <div><h3>Tendência</h3><div>${tend ? `<span class="selo ${tend[0]}">${tend[1]}</span>` : '<span class="selo s-neutro">Sem tendência</span>'}</div>
          <p class="nota" style="margin:6px 0 0">${a.tendencia.razao ? `Média dos últimos 30 dias é ${num(a.tendencia.razao * 100, 0)}% da média de ${a.tendencia.comparacao.split('× ')[1]}.` : esc(a.tendencia.motivo || '')}</p></div>
        <div><h3>Regularidade</h3><div>${seloRegularidade(a.irregularidade)}</div>
          <p class="nota" style="margin:6px 0 0">${a.irregularidade.pctDiasComVenda !== null ? `Vendeu em ${num(a.irregularidade.pctDiasComVenda, 0)}% dos dias válidos.` : ''}${a.ultimaVenda ? ` Última venda: ${data(a.ultimaVenda)}.` : ' Sem vendas registradas.'}${a.oferta.pct30 > 0 ? ` ${num(a.oferta.pct30, 0)}% vendido em oferta (30 dias).` : ''}</p></div>
      </div>
    </section>

    <section class="painel" style="margin-top:16px">
      <div class="linha" style="margin-bottom:10px"><h2 style="margin:0">Evolução das vendas</h2><span class="espaco"></span>
        <div class="abas" id="abas-graf"><button data-g="semanas" class="ativo">Semanas</button><button data-g="dias">Dias</button><button data-g="meses">Meses</button></div></div>
      <div class="grafico" id="grafico"></div>
      <div class="legenda" id="legenda"></div>
    </section>

    <section class="painel" style="margin-top:16px">
      <h2>Comparação das médias diárias por período</h2>
      <div class="grafico">${barrasHorizontais([7, 15, 30, 60, 90].map((J) => {
        const j = v.janelas[J];
        return { rotulo: `${J} dias`, valor: j.diasValidos ? j.media : null, nota: j.suficiente ? '' : '(parcial)', cor: J === 30 ? '#0b5d57' : '#5fb3aa' };
      }), { casas: 2, sufixo: ` ${(un || 'un').toLowerCase()}/dia` })}</div>
      <p class="nota" style="margin:6px 0 0">Média de cada período por dia válido. Se os períodos curtos estão acima dos longos, as vendas estão acelerando; abaixo, perdendo ritmo.</p>
    </section>

    <section class="painel" style="margin-top:16px">
      <h2>Informações do produto</h2>
      <div class="info">
        ${info('Seção', p.secao?.descricao)}${info('Grupo', p.grupo?.descricao)}${p.subgrupo ? info('Subgrupo', p.subgrupo.descricao) : ''}
        ${info('Unidade', p.unidade)}
        ${info('Preço de venda', p.preco?.venda ? dinheiro(p.preco.venda) : null)}
        ${p.preco?.oferta ? info('Preço em oferta', dinheiro(p.preco.oferta)) : ''}
        ${p.familia ? info('Família (VF)', p.familia.descricao) : ''}
        ${info('Estoque mínimo (VF)', p.estoqueMinimo ? qtd(p.estoqueMinimo, un) : 'não definido')}
        ${info('Estoque máximo (VF)', p.estoqueMaximo ? qtd(p.estoqueMaximo, un) : 'não definido')}
        ${info('Cadastrado em', p.dataInclusao ? data(p.dataInclusao) : null)}
        ${info('Histórico de vendas desde', v.historicoDesde ? data(v.historicoDesde) : 'baixando…')}
      </div>
    </section>`;

  el.querySelector('#voltar').addEventListener('click', () => (history.length > 1 ? history.back() : (location.hash = '#/consulta')));
  el.querySelector('#atualizar').addEventListener('click', async () => {
    el.querySelector('#atualizar').disabled = true;
    try {
      const novo = await api(`/api/produtos/${p.id}`);
      if (ainda()) render(el, novo, ainda);
    } catch (err) { if (ainda()) el.insertAdjacentHTML('afterbegin', erroHtml(err)); }
  });

  const desenhar = (tipo) => {
    el.querySelectorAll('#abas-graf button').forEach((b) => b.classList.toggle('ativo', b.dataset.g === tipo));
    const g = el.querySelector('#grafico');
    const leg = el.querySelector('#legenda');
    const legOferta = `<span><i style="background:${CORES.oferta}"></i>Vendido em oferta</span>`;
    const legFalta = `<span><i style="background:${CORES.falta}"></i>Sem estoque / falta provável</span>`;
    const legMedia = a.demandaDiaria ? `<span><i style="background:${CORES.media};height:2px"></i>Média estimada</span>` : '';
    if (tipo === 'semanas') {
      g.innerHTML = barras(v.semanas.map((s) => ({
        rotulo: `${s.fim.slice(8)}/${s.fim.slice(5, 7)}`, valor: s.quantidade, destaque: s.oferta, apagado: s.falta && !s.quantidade,
        titulo: `Semana de ${data(s.inicio)} a ${data(s.fim)}: ${num(s.quantidade, 2)} ${un || ''}${s.completa ? '' : ' (dias ainda não baixados)'}`,
      })), { linha: a.mediaSemanal, rotuloLinha: a.mediaSemanal ? `média ${num(a.mediaSemanal, 1)}/sem` : '' });
      leg.innerHTML = `<span><i style="background:${CORES.barra}"></i>Vendido na semana (fim em)</span>${legOferta}${legMedia}`;
    } else if (tipo === 'dias') {
      g.innerHTML = barras(v.serie.map((d) => ({
        rotulo: `${d.data.slice(8)}/${d.data.slice(5, 7)}`, valor: d.q, destaque: d.qo, apagado: d.falta || !d.sinc,
        titulo: `${data(d.data)}: ${num(d.q, 2)} ${un || ''}${d.falta ? ' — sem estoque / falta provável (fora da média)' : ''}${d.sinc ? '' : ' — ainda não baixado'}`,
      })), { linha: a.demandaDiaria, rotuloLinha: a.demandaDiaria ? `média ${num(a.demandaDiaria, 2)}/dia` : '' });
      leg.innerHTML = `<span><i style="background:${CORES.barra}"></i>Vendido no dia (90 dias)</span>${legOferta}${legFalta}${legMedia}`;
    } else {
      g.innerHTML = v.meses.length ? barras(v.meses.map((m) => ({
        rotulo: `${MESES[Number(m.mes.slice(5)) - 1]}/${m.mes.slice(2, 4)}`, valor: m.quantidade,
        titulo: `${m.mes.slice(5)}/${m.mes.slice(0, 4)}: ${num(m.quantidade, 2)} ${un || ''} · ${dinheiro(m.valor)}`,
      })), { linha: a.mediaMensal, rotuloLinha: a.mediaMensal ? `média ${num(a.mediaMensal, 0)}/mês` : '' }) : '<div class="vazio">Sem vendas no histórico baixado.</div>';
      leg.innerHTML = `<span><i style="background:${CORES.barra}"></i>Vendido no mês (o mês atual está incompleto)</span>${legMedia}`;
    }
  };
  el.querySelectorAll('#abas-graf button').forEach((b) => b.addEventListener('click', () => desenhar(b.dataset.g)));
  desenhar('semanas');
}

function info(rotulo, valor) {
  return `<div><div class="r">${esc(rotulo)}</div><div class="v">${valor === null || valor === undefined || valor === '' ? '—' : (String(valor).startsWith('<') ? valor : esc(valor))}</div></div>`;
}

function blocoCobertura(a, e, un, P) {
  const c = a.cobertura;
  const limite = a.situacao.limiteRupturaDias;
  let principal;
  if (c.status === 'OK') {
    const meses = c.dias >= 45 ? ` <span class="unid">≈ ${num(c.meses, 1)} meses</span>` : '';
    principal = `<div class="cobertura-grande"><div><span class="dias">${num(c.dias, c.dias < 10 ? 1 : 0)}</span> <span class="unid">dias</span>${meses}</div>
      <div class="nota">${c.dataPrevista ? `Acaba por volta de <b>${data(c.dataPrevista)}</b>` : 'Mais de 10 anos de estoque'}<br>no ritmo de ${qtd(a.demandaDiaria, un)} por dia</div></div>`;
    const max = Math.max(P.diasExcesso * 1.35, 30);
    const pct = (d) => `${Math.min(100, (d / max) * 100).toFixed(1)}%`;
    principal += `<div class="barra-cob" style="--a:${pct(limite)};--b:${pct(P.diasAtencao)};--c:${pct(P.diasExcesso)}"><div class="marcador" style="left:${pct(c.dias)}"></div></div>
      <div class="escala-cob"><span>0</span><span>ruptura &lt; ${limite}d</span><span>atenção &lt; ${P.diasAtencao}d</span><span>excesso &gt; ${P.diasExcesso}d</span></div>`;
  } else if (c.status === 'SEM_ESTOQUE') {
    principal = `<div class="cobertura-grande"><div><span class="dias" style="color:var(--perigo)">0</span> <span class="unid">dias</span></div><div class="nota">Produto sem estoque vendável${a.demandaDiaria > 0 ? `.<br>Vende em média ${qtd(a.demandaDiaria, un)} por dia: há venda sendo perdida.` : '.'}</div></div>`;
  } else {
    principal = `<div class="aviso">${esc(c.mensagem)}</div>`;
  }
  return `${principal}
    <p class="nota" style="margin:14px 0 0">${ICONES.info.replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px"')} Estimativa baseada no histórico de vendas, não uma garantia de quando o estoque vai acabar.
    Cobertura = estoque vendável (${qtd(e.vendavel, un)}) ÷ média diária estimada.</p>`;
}

function blocoEstoque(p, e, un) {
  if (!p.controlaEstoque) return '<div class="aviso">Este produto não controla estoque no Varejo Fácil.</div>';
  const linhas = e.porLocal.filter((l) => l.saldo !== 0 || l.vendavel);
  return `
    <div class="cobertura-grande"><div><span class="dias" style="${e.vendavel < 0 ? 'color:var(--perigo)' : ''}">${e.vendavel === null ? '—' : num(e.vendavel, 3)}</span> <span class="unid">${esc((un || 'un').toLowerCase())} vendáveis</span></div></div>
    ${linhas.length ? `<table class="tabela" style="margin-top:12px"><thead><tr><th>Local</th><th class="dir">Saldo</th></tr></thead><tbody>
      ${linhas.map((l) => `<tr><td>${esc(l.local)}${l.vendavel ? ' <span class="selo s-info" style="font-size:11px;padding:1px 7px">vendável</span>' : ''}</td><td class="dir num">${qtd(l.saldo, un)}</td></tr>`).join('')}
    </tbody></table>` : '<p class="nota">Nenhum saldo encontrado no Varejo Fácil.</p>'}
    <p class="nota" style="margin:10px 0 0">Saldo lido ${haQuanto(e.lidoEm)}${e.porLocal[0]?.atualizadoVf ? `; última movimentação no VF em ${data(e.porLocal.find((l) => l.vendavel)?.atualizadoVf || e.porLocal[0].atualizadoVf)}` : ''}.</p>`;
}

function linhaJanela(j, un) {
  const parcial = j.diasSincronizados < j.dias;
  return `<tr>
    <td><b>Últimos ${j.dias} dias</b>${parcial ? ` <span class="nota">(${j.diasSincronizados} baixados)</span>` : ''}</td>
    <td class="dir num">${qtd(j.vendido, un)}</td>
    <td class="dir num">${dinheiro(j.valor)}</td>
    <td class="dir num">${j.diasComVenda} de ${j.diasSincronizados}</td>
    <td class="dir num">${j.media === null ? '—' : num(j.media, 2)}${j.diasValidos < j.diasSincronizados ? ` <span class="nota" title="Dias fora da média por falta de mercadoria">(${j.diasValidos}d)</span>` : ''}</td>
    <td class="dir num">${j.vendidoOferta > 0 ? qtd(j.vendidoOferta, un) : '—'}</td>
  </tr>`;
}

function explicarDemanda(a) {
  if (!a.baseDemanda.length) return 'Sem vendas suficientes para estimar a média.';
  const partes = a.baseDemanda.map((b) => `${Math.round(b.peso * 100)}% da média de ${b.janela} dias`);
  return `Média diária estimada = ${partes.join(' + ')}. Os últimos 30 dias pesam mais para captar mudanças de ritmo sem exagerar uma semana atípica.`;
}

function seloRegularidade(i) {
  if (!i.tipo) return '<span class="selo s-neutro">Sem dados</span>';
  if (i.tipo === 'REGULAR') return '<span class="selo s-ok">Venda regular</span>';
  if (i.tipo === 'IRREGULAR') return '<span class="selo s-atencao">Venda irregular</span>';
  return '<span class="selo s-atencao">Venda esporádica</span>';
}
