// Configurações: parâmetros das análises e estado da sincronização.
import { api, esc, num, dataHora, haQuanto, carregando, erroHtml } from '../util.js';

const GRUPOS = [
  ['Estoque e situação', ['locaisVendaveis', 'secoesIgnoradas', 'prazoReposicaoDias', 'diasSeguranca', 'diasAtencao', 'diasExcesso']],
  ['Demanda e tendência', ['pesoJanela30', 'pesoJanela60', 'pesoJanela90', 'tendenciaAlta', 'tendenciaBaixa', 'tendenciaMinDiasComVenda', 'pesoVendasOferta', 'alertaOfertaPct']],
  ['Falta de mercadoria e irregularidade', ['detectarFaltaHistorica', 'faltaMinDias', 'faltaFatorIntervalo', 'faltaMinFrequencia', 'cvIrregular', 'esporadicoPct', 'produtoNovoDias']],
  ['Classificação do giro', ['giroBase', 'giroPercentilMuitoAlto', 'giroPercentilAlto', 'giroPercentilModerado', 'giroPercentilBaixo', 'giroMinProdutosComparacao', 'giroAbsMuitoAlto', 'giroAbsAlto', 'giroAbsModerado', 'giroAbsBaixo']],
  ['Recomendação de compras', ['coberturaAlvoDias', 'considerarPedidosAbertos', 'pedidosValidadeDias', 'comprasHistoricoDias']],
];
const NOMES_TAREFA = { compras: 'Compras (fornecedores, notas de entrada, pedidos)', catalogo: 'Cadastro (produtos, códigos, preços)', saldos: 'Estoque', vendas: 'Vendas de hoje e ontem', historico: 'Histórico de vendas', analise: 'Análise dos produtos' };

export async function telaConfiguracoes(el, { ainda }) {
  el.innerHTML = carregando();
  const [cfg, sinc] = await Promise.all([api('/api/configuracoes'), api('/api/sincronizacao')]);
  if (!ainda()) return;
  const v = cfg.valores;
  const ro = cfg.podeAlterar ? '' : 'disabled';

  const campo = (chave) => {
    const val = v[chave];
    const pad = cfg.padroes[chave];
    let input;
    if (typeof pad === 'boolean') input = `<select class="entrada" name="${chave}" ${ro}><option value="true" ${val ? 'selected' : ''}>Sim</option><option value="false" ${!val ? 'selected' : ''}>Não</option></select>`;
    else if (chave === 'giroBase') input = `<select class="entrada" name="${chave}" ${ro}><option value="quantidade" ${val === 'quantidade' ? 'selected' : ''}>Quantidade</option><option value="valor" ${val === 'valor' ? 'selected' : ''}>Valor (R$)</option></select>`;
    else input = `<input class="entrada" name="${chave}" value="${esc(Array.isArray(val) ? val.join(',') : String(val).replace('.', ','))}" inputmode="decimal" ${ro}>`;
    const difere = JSON.stringify(val) !== JSON.stringify(pad);
    return `<label for="${chave}">${esc(cfg.descricoes[chave])}${difere ? ` <span class="nota">(padrão: ${esc(Array.isArray(pad) ? pad.join(',') : String(pad))})</span>` : ''}</label>${input}`;
  };

  el.innerHTML = `
    <h1>Configurações</h1>
    <p class="sub">Parâmetros das análises. ${cfg.podeAlterar ? 'As mudanças recalculam todos os produtos.' : 'Somente administradores podem alterar.'}</p>

    <section class="painel">
      <div class="linha" style="margin-bottom:12px"><h2 style="margin:0">Sincronização com o Varejo Fácil</h2><span class="espaco"></span>
        ${cfg.podeAlterar ? `<button class="btn btn-peq" data-sinc="saldos">Atualizar estoque</button><button class="btn btn-peq" data-sinc="vendas">Atualizar vendas</button><button class="btn btn-peq" data-sinc="catalogo">Atualizar cadastro</button>` : ''}</div>
      ${statusSinc(sinc)}
      <p class="nota" style="margin:10px 0 0">Automático: estoque a cada ${cfg.servidor.sincSaldosMin} min, vendas a cada ${cfg.servidor.sincVendasMin} min, cadastro a cada ${num(cfg.servidor.sincCatalogoMin / 60, 0)} h. Histórico configurado: ${cfg.servidor.diasHistorico} dias.
      Locais de estoque: ${cfg.locais.map((l) => `${l.id} ${esc(l.descricao)}`).join(' · ') || '—'}.</p>
      <div id="msg-sinc"></div>
    </section>

    ${'enderecoInternet' in cfg ? `<section class="painel" style="margin-top:16px">
      <h2>Acesso pela internet</h2>
      ${cfg.enderecoInternet?.url
        ? `<p style="margin:0"><a href="${esc(cfg.enderecoInternet.url)}" target="_blank" rel="noopener">${esc(cfg.enderecoInternet.url)}</a>
           <span class="selo ${cfg.enderecoInternet.tipo === 'fixo' ? 's-ok' : 's-atencao'}">${cfg.enderecoInternet.tipo === 'fixo' ? 'endereço fixo' : 'temporário'}</span></p>
           <p class="nota" style="margin:8px 0 0">${cfg.enderecoInternet.tipo === 'fixo' ? 'Este endereço não muda.' : 'Este endereço muda sempre que o túnel ou o servidor reinicia. Para um endereço fixo, veja o guia de migração.'} Ligado desde ${esc(dataHora(cfg.enderecoInternet.desde))}.</p>`
        : '<p class="nota" style="margin:0">Desligado. Para acessar fora da loja, rode o <b>iniciar-tunel.bat</b> no servidor.</p>'}
    </section>` : ''}

    <form id="form-cfg">
      ${GRUPOS.map(([titulo, chaves]) => `<section class="painel" style="margin-top:16px"><h2>${esc(titulo)}</h2><div class="cfg-grupo">${chaves.map(campo).join('')}</div></section>`).join('')}
      ${cfg.podeAlterar ? `<div class="linha" style="margin-top:16px"><button class="btn btn-primario" type="submit">Salvar e recalcular</button><button class="btn" type="button" id="restaurar">Restaurar padrões</button><span id="msg-cfg"></span></div>` : ''}
    </form>`;

  el.querySelectorAll('[data-sinc]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      const r = await api(`/api/sincronizacao/${b.dataset.sinc}`, { metodo: 'POST', corpo: {} });
      el.querySelector('#msg-sinc').innerHTML = `<p class="nota">${esc(r.mensagem)}</p>`;
    } catch (e) { el.querySelector('#msg-sinc').innerHTML = erroHtml(e); }
  }));

  const form = el.querySelector('#form-cfg');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const valores = {};
    for (const [chave, valor] of new FormData(form)) valores[chave] = valor;
    const msg = el.querySelector('#msg-cfg');
    try {
      await api('/api/configuracoes', { metodo: 'POST', corpo: { valores } });
      msg.innerHTML = '<span class="selo s-ok">Salvo. O recálculo leva alguns segundos.</span>';
    } catch (e) { msg.innerHTML = `<span class="selo s-perigo">${esc(e.message)}</span>`; }
  });
  el.querySelector('#restaurar')?.addEventListener('click', async () => {
    if (!confirm('Voltar todos os parâmetros aos valores padrão?')) return;
    await api('/api/configuracoes/restaurar', { metodo: 'POST', corpo: {} });
    telaConfiguracoes(el, { ainda });
  });
}

function statusSinc(s) {
  const linhas = Object.entries(NOMES_TAREFA).map(([t, nome]) => {
    const x = s.tarefas[t];
    let estado = '<span class="selo s-neutro">Ainda não rodou</span>';
    if (s.emAndamento === t) estado = '<span class="selo s-info">Em andamento</span>';
    else if (x?.ok === true) estado = '<span class="selo s-ok">OK</span>';
    else if (x?.ok === false) estado = `<span class="selo s-perigo" title="${esc(x.mensagem)}">Falhou</span>`;
    return `<tr><td>${esc(nome)}</td><td>${estado}</td><td class="nota">${x?.ultimoSucesso ? `${haQuanto(x.ultimoSucesso)} (${dataHora(x.ultimoSucesso)})` : '—'}</td></tr>
      ${x?.ok === false ? `<tr><td colspan="3" class="nota" style="color:var(--perigo)">${esc(x.mensagem)}</td></tr>` : ''}`;
  }).join('');
  const h = s.historico;
  return `<table class="tabela status-sinc"><thead><tr><th>Dados</th><th>Situação</th><th>Último sucesso</th></tr></thead><tbody>${linhas}</tbody></table>
    <p class="nota" style="margin:10px 0 0">Histórico de vendas: ${num(h.diasBaixados, 0)} dias baixados${h.de ? ` (${h.de.split('-').reverse().join('/')} a ${h.ate.split('-').reverse().join('/')})` : ''}, ${num(h.cupons, 0)} cupons.${h.diasPendentes ? ` Faltam ${h.diasPendentes} dias.` : ''}</p>`;
}
