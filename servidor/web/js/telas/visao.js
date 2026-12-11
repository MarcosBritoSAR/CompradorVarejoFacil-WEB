// Visão geral: indicadores gerais e listas de atenção.
import { api, esc, qtd, num, haQuanto, seloGiro, seloSituacao, carregando } from '../util.js';

export async function telaVisaoGeral(el, { ainda }) {
  el.innerHTML = carregando();
  const r = await api('/api/visao-geral');
  if (!ainda()) return;
  const k = r.indicadores;
  const s = r.sincronizacao;
  const h = s.historico;
  const baixando = h.diasPendentes > 0;
  const semDados = !r.calculadoEm || s.produtos === 0;

  el.innerHTML = `
    <h1>Visão geral</h1>
    <p class="sub">${semDados ? 'Aguardando a primeira sincronização com o Varejo Fácil.' : `Análise de ${num(k.total, 0)} produtos com venda ou estoque. Atualizada ${haQuanto(r.calculadoEm)}.`}</p>

    ${!s.contaConfigurada ? '<div class="erro" style="margin-bottom:16px">A conta de sincronização do Varejo Fácil não está configurada no servidor (arquivo .env). Os dados não serão atualizados.</div>' : ''}
    ${baixando ? `<div class="aviso" style="margin-bottom:16px"><b>Baixando o histórico de vendas:</b> ${num(h.diasBaixados, 0)} de ${num(h.diasBaixados + h.diasPendentes, 0)} dias.
      Enquanto isso, as análises usam só os dias já baixados e mostram o aviso "histórico parcial".
      <div class="progresso" style="margin-top:8px"><div style="width:${((h.diasBaixados / Math.max(1, h.diasBaixados + h.diasPendentes)) * 100).toFixed(1)}%"></div></div></div>` : ''}

    <div class="kpis">
      ${kpi('Produtos analisados', k.total, 'com venda em 90 dias ou estoque', 'var(--primaria)')}
      ${kpi('Possível ruptura', k.possivelRuptura, 'sem estoque ou acabando', 'var(--perigo)')}
      ${kpi('Precisam de reposição', k.precisaRepor, 'cobertura abaixo de 15 dias', 'var(--atencao)')}
      ${kpi('Estoque excessivo', k.excesso, 'cobertura acima do limite', 'var(--roxo)')}
      ${kpi('Baixo giro', k.baixoGiro, 'com estoque e pouca saída', '#8a96a5')}
    </div>

    <div class="grade grade-2">
      ${lista('Possível ruptura — os que mais vendem', 'Produtos sem estoque ou com cobertura abaixo do prazo de reposição + segurança.', r.listas.ruptura, 'Nenhum produto com risco de ruptura.')}
      ${lista('Parados com estoque', 'Sem vendas recentes, mesmo com estoque. Confira exposição, preço e validade.', r.listas.paradosComEstoque, 'Nenhum produto parado.')}
    </div>
    <div class="painel" style="margin-top:16px">
      ${listaConteudo('Maior excesso de estoque', 'Produtos com mais dias de estoque.', r.listas.excesso, 'Nenhum produto com excesso.')}
    </div>

    <div class="painel" style="margin-top:16px">
      <h2>Distribuição do giro</h2>
      ${distribuicao(r.giros)}
      <p class="nota" style="margin:8px 0 0">O giro de cada produto é comparado com os demais do mesmo grupo (ex.: arroz com arroz). Os critérios ficam em Configurações.</p>
    </div>

    <p class="nota" style="margin-top:16px">Sincronização: estoque ${haQuanto(s.tarefas.saldos?.ultimoSucesso)}, vendas de hoje ${haQuanto(s.tarefas.vendas?.ultimoSucesso)}, cadastro ${haQuanto(s.tarefas.catalogo?.ultimoSucesso)}.
      Histórico de vendas desde ${h.de ? h.de.split('-').reverse().join('/') : '—'}.</p>`;
}

function kpi(rotulo, valor, det, cor) {
  return `<div class="kpi" style="--cor:${cor}"><div class="rotulo">${esc(rotulo)}</div><div class="valor">${num(valor || 0, 0)}</div><div class="det">${esc(det)}</div></div>`;
}

function lista(titulo, sub, itens, vazio) {
  return `<section class="painel">${listaConteudo(titulo, sub, itens, vazio)}</section>`;
}

function listaConteudo(titulo, sub, itens, vazio) {
  return `<h2 style="margin-bottom:2px">${esc(titulo)}</h2><p class="nota" style="margin:0 0 6px">${esc(sub)}</p>
    ${itens.length ? `<div class="lista-prod">${itens.map((p) => `
      <a class="item-prod" href="#/produto/${p.id}">
        <div style="min-width:0"><div class="desc">${esc(p.descricao)}</div>
          <div class="meta">Estoque ${qtd(p.estoque, p.unidade)} · ${p.demandaDiaria ? `${qtd(p.demandaDiaria, p.unidade)}/dia` : 'sem vendas'}${p.coberturaDias !== null ? ` · ${p.coberturaDias < 1 ? "menos de 1" : num(p.coberturaDias, 0)} dia(s)` : ''}</div></div>
        <div class="dir">${seloSituacao(p.situacao)}${seloGiro(p.giro)}</div>
      </a>`).join('')}</div>` : `<div class="vazio">${esc(vazio)}</div>`}`;
}

const ORDEM_GIRO = [
  ['MUITO_ALTO', 'Muito alto', '#0b5d57'], ['ALTO', 'Alto', '#2a9d8f'], ['MODERADO', 'Moderado', '#7cc4b8'],
  ['BAIXO', 'Baixo', '#f0b54a'], ['MUITO_BAIXO', 'Muito baixo', '#e07a5f'], ['SEM_VENDAS', 'Sem vendas (90d)', '#b8c2cc'], ['SEM_DADOS', 'Sem dados', '#dde3e9'],
];
function distribuicao(giros) {
  const total = ORDEM_GIRO.reduce((s, [c]) => s + (giros[c] || 0), 0) || 1;
  return `<div style="display:flex;height:14px;border-radius:99px;overflow:hidden;background:var(--fundo)">
      ${ORDEM_GIRO.map(([c, , cor]) => (giros[c] ? `<div title="${giros[c]}" style="width:${(giros[c] / total) * 100}%;background:${cor}"></div>` : '')).join('')}</div>
    <div class="legenda">${ORDEM_GIRO.filter(([c]) => giros[c]).map(([c, nome, cor]) => `<span><i style="background:${cor}"></i>${nome}: <b>${num(giros[c], 0)}</b></span>`).join('')}</div>`;
}
