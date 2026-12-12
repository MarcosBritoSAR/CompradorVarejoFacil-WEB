// Módulo 3 — Recomendação de compras, revisão das famílias e parâmetros por fornecedor.
import { api, esc, num, qtd, dinheiro, data, seloGiro, carregando, erroHtml } from '../util.js';
import { relatorioPdf, entregarArquivo, nomeArquivo } from '../pdf.js';

const ABAS = [['', 'Recomendação'], ['familias', 'Famílias'], ['fornecedores', 'Fornecedores']];
const URG = { URGENTE: ['s-perigo', 'Urgente'], ALTA: ['s-atencao', 'Comprar logo'], NORMAL: ['s-info', 'Repor'] };
const AJUSTES = 'cf-ajustes-compra';

const lerAjustes = () => { try { return JSON.parse(localStorage.getItem(AJUSTES) || '{}'); } catch { return {}; } };
const gravarAjustes = (a) => localStorage.setItem(AJUSTES, JSON.stringify(a));
const estado = (sub) => new URLSearchParams((location.hash.split('?')[1]) || '');
function irPara(sub, params) {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));
  location.hash = `#/compras${sub ? `/${sub}` : ''}${[...q].length ? `?${q}` : ''}`;
}

export async function telaCompras(el, { sub = '', ainda }) {
  el.innerHTML = carregando();
  const cab = `<h1>Recomendação de compras</h1>
    <div class="abas rolagem-abas" style="margin:4px 0 16px">${ABAS.map(([k, n]) => `<button data-aba="${k}" class="${k === sub ? 'ativo' : ''}">${n}</button>`).join('')}</div>`;
  const ligarAbas = () => el.querySelectorAll('[data-aba]').forEach((b) => b.addEventListener('click', () => irPara(b.dataset.aba, {})));
  if (sub === 'familias') await telaFamilias(el, cab, ainda);
  else if (sub === 'fornecedores') await telaFornecedores(el, cab, ainda);
  else await telaRecomendacao(el, cab, ainda);
  ligarAbas();
}

// ================================================================ recomendação
async function telaRecomendacao(el, cab, ainda) {
  const q = estado();
  const filtros = { secao: q.get('secao') || '', grupo: q.get('grupo') || '', fornecedor: q.get('fornecedor') || '', busca: q.get('busca') || '', mostrar: q.get('mostrar') || 'comprar' };
  const qs = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v !== ''));
  const [r, setores, forn] = await Promise.all([api(`/api/compras/recomendacao?${qs}`), api('/api/setores'), api('/api/compras/fornecedores')]);
  if (!ainda()) return;
  const secao = setores.find((s) => String(s.id) === filtros.secao);
  const ajustes = lerAjustes();
  const rs = r.resumo;
  const opc = (lista, sel, todos, nome = (x) => x.descricao) => `<option value="">${todos}</option>${lista.map((x) => `<option value="${x.id}" ${String(x.id) === sel ? 'selected' : ''}>${esc(nome(x))}</option>`).join('')}`;
  const semDados = !r.dadosCompras.notas?.n;

  el.innerHTML = `${cab}
    <p class="sub" style="margin-top:-6px">Quanto comprar para cobrir <b>${num(r.parametros.coberturaAlvoDias, 0)} dias</b> de venda depois que a mercadoria chegar
      (prazo padrão ${num(r.parametros.prazoReposicaoDias, 0)} dias + ${num(r.parametros.diasSeguranca, 0)} de segurança). Estimativa pelo histórico: confira antes de pedir.</p>
    ${semDados ? `<div class="aviso" style="margin-bottom:12px">Ainda não baixei as notas de entrada do Varejo Fácil. Sem elas, fornecedor e embalagem ficam desconhecidos. ${r.sincronizacao?.mensagem === 'Em andamento…' ? 'A sincronização está em andamento.' : ''}</div>` : ''}

    <section class="painel filtros-compra">
      <div class="filtros-topo"><h2>Filtros</h2>${Object.values(filtros).some((v) => v && v !== 'comprar') ? '<button class="link" id="c-limpar">Limpar filtros</button>' : ''}</div>
      <div class="grade-filtros">
        <div class="campo f-forn"><label for="c-forn">Fornecedor <span class="dica">(da última compra)</span></label>
          <div class="combo" id="combo-forn">
            <input class="entrada" id="c-forn" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="combo-lista" enterkeyhint="search"
              placeholder="Digite o nome do fornecedor" value="${esc(forn.fornecedores.find((f) => String(f.id) === filtros.fornecedor)?.nome || '')}">
            ${filtros.fornecedor ? '<button class="combo-limpar" id="c-forn-limpar" aria-label="Tirar o filtro de fornecedor">×</button>' : ''}
            <ul class="combo-lista" id="combo-lista" role="listbox" hidden></ul>
          </div></div>
        <form class="campo f-busca" id="c-busca-form"><label for="c-busca">Produto</label><input class="entrada" id="c-busca" value="${esc(filtros.busca)}" placeholder="Descrição ou código" enterkeyhint="search"></form>
        <div class="campo"><label for="c-secao">Seção</label><select class="entrada" id="c-secao">${opc(setores, filtros.secao, 'Todas as seções')}</select></div>
        <div class="campo"><label for="c-grupo">Grupo</label><select class="entrada" id="c-grupo" ${secao ? '' : 'disabled'}>${opc(secao?.grupos || [], filtros.grupo, secao ? 'Todos os grupos' : 'Escolha a seção')}</select></div>
        <div class="campo"><label for="c-mostrar">Mostrar</label><select class="entrada" id="c-mostrar"><option value="comprar">Só o que precisa comprar</option><option value="todos" ${filtros.mostrar === 'todos' ? 'selected' : ''}>Tudo que vende</option></select></div>
      </div>
    </section>

    <div class="kpis" style="margin-top:16px">
      ${kpi('Itens a comprar', num(rs.skus, 0), `${num(rs.unidades, 0)} linhas · ${num(rs.familias, 0)} famílias`, 'var(--primaria)')}
      ${kpi('Valor estimado', dinheiro(rs.valor), 'pelo custo do VF', 'var(--info)')}
      ${kpi('Urgentes', num(rs.urgentes, 0), 'acabam antes de a compra chegar', 'var(--perigo)')}
      ${kpi('Fornecedores', num(rs.porFornecedor.filter((f) => f.id).length, 0), 'com itens sugeridos', 'var(--ok)')}
    </div>

    ${rs.porFornecedor.length ? `<section class="painel" style="margin-top:16px"><h2>Por fornecedor</h2><div class="chips">
      ${rs.porFornecedor.slice(0, 14).map((f) => `<button class="chip ${String(f.id) === filtros.fornecedor ? 'ativo' : ''}" data-forn="${f.id ?? ''}" ${f.id ? '' : 'disabled'}>${esc(f.nome)} <b>${dinheiro(f.valor)}</b> <span class="nota">${f.itens} itens</span></button>`).join('')}
    </div></section>` : ''}

    <section class="painel" style="margin-top:16px">
      <div class="linha" style="margin-bottom:8px"><h2 style="margin:0">Sugestões</h2><span class="espaco"></span>
        <button class="btn btn-peq" id="limpar-ajustes" ${Object.keys(ajustes).length ? '' : 'disabled'}>Desfazer ajustes</button>
        <button class="btn btn-peq" id="exportar">Exportar (Excel)</button>
        <button class="btn btn-peq btn-primario" id="abrir-pedido">Pedido (PDF)</button></div>
      <div id="form-pedido"></div>
      <p class="nota" style="margin:0 0 10px">${num(r.total, 0)} linha(s)${r.limitado ? '; mostrando as 400 mais urgentes (a exportação também)' : ''}. Mude a quantidade no campo para ajustar o pedido: o ajuste fica guardado neste aparelho e vai para a exportação.</p>
      <div id="lista-compras">${r.unidades.length ? r.unidades.map((u) => cartao(u, ajustes)).join('') : '<div class="vazio">Nada a comprar com estes filtros.</div>'}</div>
    </section>`;

  const muda = (campos) => irPara('', { ...filtros, ...campos });
  el.querySelector('#c-secao').addEventListener('change', (ev) => muda({ secao: ev.target.value, grupo: '' }));
  el.querySelector('#c-grupo').addEventListener('change', (ev) => muda({ grupo: ev.target.value }));
  ligarBuscaFornecedor(el, forn.fornecedores, rs.porFornecedor, filtros.fornecedor, (id) => muda({ fornecedor: id }));
  el.querySelector('#c-limpar')?.addEventListener('click', () => irPara('', {}));
  el.querySelector('#c-mostrar').addEventListener('change', (ev) => muda({ mostrar: ev.target.value }));
  el.querySelector('#c-busca-form').addEventListener('submit', (ev) => { ev.preventDefault(); muda({ busca: el.querySelector('#c-busca').value.trim() }); });
  el.querySelectorAll('[data-forn]').forEach((b) => b.addEventListener('click', () => muda({ fornecedor: String(b.dataset.forn) === filtros.fornecedor ? '' : b.dataset.forn })));

  el.querySelectorAll('input[data-qtd]').forEach((inp) => inp.addEventListener('change', () => {
    const a = lerAjustes();
    const v = Number(String(inp.value).replace(',', '.'));
    if (!Number.isFinite(v) || v < 0 || v === Number(inp.dataset.sugestao)) delete a[inp.dataset.qtd];
    else a[inp.dataset.qtd] = v;
    gravarAjustes(a);
    inp.classList.toggle('ajustado', inp.dataset.qtd in a);
    const caixaValor = el.querySelector(`[data-valor="${inp.dataset.qtd}"]`);
    if (caixaValor) caixaValor.innerHTML = textoValor(Number(caixaValor.dataset.custo) || null, inp.dataset.qtd in a ? a[inp.dataset.qtd] : Number(inp.dataset.sugestao));
    el.querySelector('#limpar-ajustes').disabled = !Object.keys(a).length;
  }));
  el.querySelector('#limpar-ajustes').addEventListener('click', () => { gravarAjustes({}); telaCompras(el, { sub: '', ainda }); });
  el.querySelector('#exportar').addEventListener('click', () => exportar(r.unidades, lerAjustes()));
  el.querySelector('#abrir-pedido').addEventListener('click', () => formPedido(el.querySelector('#form-pedido'), r, filtros, forn));
  el.querySelectorAll('[data-param]').forEach((b) => b.addEventListener('click', () => abrirParametros(el, b, r.unidades, () => telaCompras(el, { sub: '', ainda }))));
}

function cartao(u, ajustes) {
  const [cls, nomeUrg] = URG[u.urgencia];
  return `<article class="cartao-compra">
    <header>
      <div style="min-width:0"><div class="titulo">${u.tipo === 'PRODUTO' ? `<a href="#/produto/${u.skus[0].id}">${esc(u.nome)}</a>` : esc(u.nome)}</div>
        <div class="nota">${u.tipo === 'FAMILIA' ? `<span class="selo s-roxo">Família · ${u.skus.length} itens</span> ` : ''}${u.conferirEstoque ? '<span class="selo s-atencao">Conferir estoque</span> ' : ''}${u.confiancaBaixa ? '<span class="selo s-neutro">Pouco histórico</span> ' : ''}
          Vende ${qtd(u.demandaDiaria, u.unidade)}/dia · estoque ${qtd(u.estoque, u.unidade)} · ${u.coberturaDias === null ? '' : u.coberturaDias < 1 ? 'acaba em menos de 1 dia' : `dura ~${num(u.coberturaDias, 0)} dias`}</div></div>
      <div class="dir"><span class="selo ${cls}">${nomeUrg}</span><div class="total">${u.sugestao > 0 ? qtd(u.sugestao, u.unidade) : '—'}</div><div class="nota">${u.valor ? dinheiro(u.valor) : u.semCusto ? 'sem custo' : ''}</div></div>
    </header>
    <div class="skus">${u.skus.map((s) => linhaSku(s, ajustes, u.tipo === 'PRODUTO')).join('')}</div>
  </article>`;
}

function linhaSku(s, ajustes, sozinho = false) {
  const aj = ajustes[s.id];
  const par = s.parametros;
  const info = [
    s.fornecedor ? esc(s.fornecedor.nome) : 'fornecedor desconhecido',
    s.ultimaCompra ? `última compra ${data(s.ultimaCompra.data)}: ${s.ultimaCompra.itensUnidade > 1 ? `${num(s.ultimaCompra.quantidade, 2)} emb. c/${num(s.ultimaCompra.itensUnidade, 0)} = ` : ''}${qtd(s.ultimaCompra.total, s.unidade)}` : null,
    `prazo ${num(par.prazo, 0)}d + seg. ${num(par.seguranca, 0)}d + alvo ${num(par.alvo, 0)}d`,
    par.multiplo > 1 ? `múltiplo ${num(par.multiplo, 0)}` : null,
    par.minimo > 0 ? `mínimo ${num(par.minimo, 0)}` : null,
  ].filter(Boolean).join(' · ');
  return `<div class="sku">
    <div class="sku-desc">
      ${sozinho ? "" : `<a href="#/produto/${s.id}" class="desc">${esc(s.descricao)}</a>`}
      <div class="nota">${esc(s.codigo)} · ${qtd(s.demandaDiaria, s.unidade)}/dia · estoque ${qtd(s.estoque, s.unidade)}${s.pedidos > 0 ? ` · pedido ${qtd(s.pedidos, s.unidade)}` : ''} · ${s.coberturaDias === null ? '' : `cobre ${num(s.coberturaDias, 0)}d`}${s.coberturaDepois !== null && s.sugestao > 0 ? ` → ${num(s.coberturaDepois, 0)}d` : ''} ${seloGiro(s.giro)}</div>
      <div class="nota">${info} <button class="link" data-param="${s.id}">${par.doProduto ? 'parâmetros (personalizados)' : 'parâmetros'}</button></div>
      ${linhaCustos(s)}
      ${s.avisos.length ? `<div class="avisos-sku">${s.avisos.map((a) => `<span>${esc(a)}</span>`).join('')}</div>` : ''}
      <div class="param-form" id="param-${s.id}"></div>
    </div>
    <div class="sku-qtd">
      <input class="entrada ${aj !== undefined ? 'ajustado' : ''}" data-qtd="${s.id}" data-sugestao="${s.sugestao}" inputmode="decimal" value="${aj !== undefined ? aj : s.sugestao}" aria-label="Quantidade a comprar">
      <div class="nota">${esc((s.unidade || 'un').toLowerCase())}${s.embalagens ? ` · ${num(s.embalagens, 1)} emb.` : ''}</div>
      <div class="sku-valor" data-valor="${s.id}" data-custo="${s.custo || ''}">${textoValor(s.custo, aj !== undefined ? aj : s.sugestao)}</div>
    </div>
  </div>`;
}

async function abrirParametros(el, botao, unidades, recarregar) {
  const id = Number(botao.dataset.param);
  const alvo = el.querySelector(`#param-${id}`);
  if (alvo.innerHTML) { alvo.innerHTML = ''; return; }
  const sku = unidades.flatMap((u) => u.skus).find((s) => s.id === id);
  const atual = await api(`/api/compras/parametros/${id}`);
  const v = (c) => (atual?.[c] ?? '') === null ? '' : String(atual?.[c] ?? '').replace('.', ',');
  const o = sku.parametros.origem;
  alvo.innerHTML = `<form class="form-param">
    <p class="nota" style="margin:0 0 6px">Só para este produto. Em branco = usa o do fornecedor ou o padrão (hoje: prazo ${num(sku.parametros.prazo, 0)}d, ${esc(o.prazo)}; múltiplo ${num(sku.parametros.multiplo, 0)}, ${esc(o.multiplo)}).</p>
    <div class="grade-param">
      <label>Prazo de entrega (dias)<input class="entrada" name="prazoEntrega" value="${v('prazo_entrega')}" inputmode="decimal"></label>
      <label>Dias de segurança<input class="entrada" name="diasSeguranca" value="${v('dias_seguranca')}" inputmode="decimal"></label>
      <label>Cobertura alvo (dias)<input class="entrada" name="coberturaAlvo" value="${v('cobertura_alvo')}" inputmode="decimal"></label>
      <label>Múltiplo de compra<input class="entrada" name="multiplo" value="${v('multiplo')}" inputmode="decimal"></label>
      <label>Compra mínima<input class="entrada" name="minimo" value="${v('minimo')}" inputmode="decimal"></label>
    </div>
    <div class="linha" style="margin-top:8px"><button class="btn btn-peq btn-primario" type="submit">Salvar e recalcular</button><span class="msg"></span></div>
  </form>`;
  alvo.querySelector('form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target;
    try {
      await api('/api/compras/parametros', { metodo: 'POST', corpo: { tipo: 'PRODUTO', refId: id, ...Object.fromEntries(new FormData(f)) } });
      recarregar();
    } catch (e) { f.querySelector('.msg').innerHTML = `<span class="selo s-perigo">${esc(e.message)}</span>`; }
  });
}

function exportar(unidades, ajustes) {
  const n = (x, c = 2) => (x === null || x === undefined ? '' : Number(x).toFixed(c).replace('.', ','));
  const campo = (s) => { const t = String(s ?? ''); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const cab = ['Urgência', 'Família', 'Código', 'Descrição', 'Unidade', 'Fornecedor', 'Venda/dia', 'Estoque', 'Pedido aberto', 'Cobertura (dias)', 'Sugestão', 'Quantidade final', 'Ajustado', 'Múltiplo', 'Embalagens', 'Custo VF (R$)', 'Valor (R$)', 'Último custo nota (R$)', 'Data último custo', 'Fornecedor último custo', 'Custo anterior (R$)', 'Data custo anterior', 'Variação (%)', 'Avisos'];
  const linhas = [];
  for (const u of unidades) for (const s of u.skus) {
    const final = s.id in ajustes ? ajustes[s.id] : s.sugestao;
    if (!(final > 0) && !(s.sugestao > 0)) continue;
    linhas.push([URG[u.urgencia][1], u.tipo === 'FAMILIA' ? u.nome : '', s.codigo, s.descricao, s.unidade, s.fornecedor?.nome || '', n(s.demandaDiaria, 3), n(s.estoque, 3), n(s.pedidos, 3),
      n(s.coberturaDias, 0), n(s.sugestao, 3), n(final, 3), s.id in ajustes ? 'sim' : '', n(s.parametros.multiplo, 0), s.parametros.multiplo > 1 ? n(final / s.parametros.multiplo, 2) : '',
      n(s.custo), s.custo ? n(s.custo * final) : '',
      n(s.custos?.ultimo?.valor, 4), s.custos?.ultimo ? data(s.custos.ultimo.data) : '', s.custos?.ultimo?.fornecedor || '',
      n(s.custos?.compras?.[1]?.valor, 4), s.custos?.compras?.[1] ? data(s.custos.compras[1].data) : '', n(s.custos?.variacao, 1),
      [...s.avisos, ...(s.custos?.compras?.some((c) => c.conferir) ? ['Custo de nota muito diferente do VF (conferir se é preço da caixa).'] : [])].join(' ')].map(campo).join(';'));
  }
  const blob = new Blob(['﻿' + [cab.join(';'), ...linhas].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `compras-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ================================================================ famílias
const STATUS = [['SUGERIDA', 'Sugeridas'], ['REVISAR', 'Para revisar'], ['APROVADA', 'Aprovadas'], ['REJEITADA', 'Rejeitadas']];

async function telaFamilias(el, cab, ainda) {
  const q = estado();
  const filtros = { status: q.get('status') || 'SUGERIDA', busca: q.get('busca') || '', pagina: q.get('pagina') || '0' };
  const r = await api(`/api/compras/familias?${new URLSearchParams(filtros)}`);
  if (!ainda()) return;
  const paginas = Math.ceil(r.total / r.porPagina);
  el.innerHTML = `${cab}
    <p class="sub" style="margin-top:-6px">Produtos equivalentes (mesmo produto em outra marca, sabor ou cor, no mesmo tamanho) têm a venda somada na recomendação:
      a falta de um costuma passar a venda para o outro. Só as famílias <b>aprovadas</b> entram no cálculo. Nada é alterado no Varejo Fácil.</p>
    <section class="painel">
      <div class="linha" style="gap:8px;flex-wrap:wrap">
        <div class="abas rolagem-abas">${STATUS.map(([k, n]) => `<button data-st="${k}" class="${k === r.status ? 'ativo' : ''}">${n} <span class="nota">${num(r.contagem[k] || 0, 0)}</span></button>`).join('')}</div>
        <span class="espaco"></span>
        <form id="f-busca" class="linha" style="gap:6px"><input class="entrada" name="busca" value="${esc(filtros.busca)}" placeholder="Procurar família ou produto" style="min-width:200px"></form>
        <button class="btn btn-peq" id="nova">Nova família</button>
        <button class="btn btn-peq" id="refazer" title="Procura de novo produtos parecidos que ainda não estão em família">Refazer sugestões</button>
      </div>
      <div id="nova-form"></div>
      <div id="msg-fam"></div>
    </section>
    <div id="lista-fam">${r.familias.length ? r.familias.map(cartaoFamilia).join('') : '<div class="painel vazio" style="margin-top:16px">Nenhuma família aqui.</div>'}</div>
    ${paginas > 1 ? `<div class="linha" style="margin-top:12px;justify-content:center">${Number(filtros.pagina) > 0 ? '<button class="btn btn-peq" data-pag="-1">Anteriores</button>' : ''}
      <span class="nota">Página ${Number(filtros.pagina) + 1} de ${paginas}</span>${Number(filtros.pagina) + 1 < paginas ? '<button class="btn btn-peq" data-pag="1">Próximas</button>' : ''}</div>` : ''}`;

  const recarregar = () => telaCompras(el, { sub: 'familias', ainda });
  const msg = (t, erro) => { el.querySelector('#msg-fam').innerHTML = `<div class="${erro ? 'erro' : 'aviso'}" style="margin-top:10px">${esc(t)}</div>`; };
  el.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', () => irPara('familias', { status: b.dataset.st })));
  el.querySelector('#f-busca').addEventListener('submit', (ev) => { ev.preventDefault(); irPara('familias', { ...filtros, pagina: '', busca: ev.target.busca.value.trim() }); });
  el.querySelectorAll('[data-pag]').forEach((b) => b.addEventListener('click', () => irPara('familias', { ...filtros, pagina: String(Number(filtros.pagina) + Number(b.dataset.pag)) })));
  el.querySelector('#refazer').addEventListener('click', async (ev) => {
    ev.target.disabled = true;
    try { const x = await api('/api/compras/familias-atualizar', { metodo: 'POST', corpo: {} }); msg(`Pronto: ${x.sugestoes} sugestões novas.`); setTimeout(recarregar, 900); } catch (e) { msg(e.message, true); }
  });
  el.querySelector('#nova').addEventListener('click', () => formNovaFamilia(el.querySelector('#nova-form'), recarregar));

  el.querySelectorAll('[data-acao]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.closest('[data-fam]').dataset.fam;
    b.disabled = true;
    try {
      let corpo = { acao: b.dataset.acao };
      if (b.dataset.acao === 'remover') corpo = { acao: 'itens', remover: [Number(b.dataset.produto)] };
      if (b.dataset.acao === 'renomear') {
        const nome = prompt('Novo nome da família:', b.dataset.nome);
        if (!nome) { b.disabled = false; return; }
        corpo = { acao: 'renomear', nome };
      }
      const x = await api(`/api/compras/familias/${id}`, { metodo: 'POST', corpo });
      if (x.mensagem) msg(x.mensagem);
      if (x.problemas?.length) msg(`Atenção: ${x.problemas.join('; ')}.`, true);
      setTimeout(recarregar, x.mensagem || x.problemas?.length ? 900 : 0);
    } catch (e) { msg(e.message, true); b.disabled = false; }
  }));
  el.querySelectorAll('[data-adicionar]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.adicionar;
    seletorProdutos(el.querySelector(`#add-${id}`), async (produto) => {
      try { await api(`/api/compras/familias/${id}`, { metodo: 'POST', corpo: { acao: 'itens', adicionar: [produto.id] } }); recarregar(); } catch (e) { msg(e.message, true); }
    });
  }));
}

function cartaoFamilia(f) {
  const acoes = {
    SUGERIDA: [['aprovar', 'Aprovar', 'btn-primario'], ['rejeitar', 'Rejeitar', '']],
    REVISAR: [['aprovar', 'Aprovar', 'btn-primario'], ['rejeitar', 'Rejeitar', '']],
    APROVADA: [['revisar', 'Tirar do cálculo', '']],
    REJEITADA: [['revisar', 'Reabrir', '']],
  }[f.status];
  return `<article class="painel cartao-familia" data-fam="${f.id}" style="margin-top:12px">
    <div class="linha" style="align-items:flex-start;gap:8px">
      <div style="min-width:0;flex:1"><h3 style="margin:0">${esc(f.nome)}</h3>
        <div class="nota">${esc(f.origemNome)}${f.alteradaPor ? ` · alterada por ${esc(f.alteradaPor.replace(/^\d+ /, ''))}` : ''}</div>
        ${f.motivo ? `<div class="nota" style="margin-top:2px">${esc(f.motivo)}</div>` : ''}</div>
      <div class="linha" style="gap:6px">${acoes.map(([a, n, c]) => `<button class="btn btn-peq ${c}" data-acao="${a}">${n}</button>`).join('')}
        <button class="btn btn-peq" data-acao="renomear" data-nome="${esc(f.nome)}">Renomear</button></div>
    </div>
    <div class="rolagem"><table class="tabela" style="margin-top:8px">
      <thead><tr><th>Produto</th><th>Tamanho</th><th class="dir">Vendido 90d</th><th class="dir">Estoque</th><th>Giro</th><th></th></tr></thead>
      <tbody>${f.itens.map((p) => `<tr><td><a href="#/produto/${p.id}">${esc(p.descricao)}</a><div class="nota">${esc(p.codigo)}${p.foraDeLinha ? ' · fora de linha' : ''}</div></td>
        <td>${esc(p.apresentacao || '—')}</td><td class="dir num">${qtd(p.vendido90 || 0, p.unidade)}</td><td class="dir num">${qtd(p.estoque, p.unidade)}</td>
        <td>${p.giro ? seloGiro(p.giro) : ''}</td><td class="dir"><button class="btn btn-peq" data-acao="remover" data-produto="${p.id}" title="Tirar da família">Tirar</button></td></tr>`).join('')}</tbody>
    </table></div>
    <div class="linha" style="margin-top:8px"><button class="link" data-adicionar="${f.id}">+ adicionar produto</button></div>
    <div id="add-${f.id}"></div>
  </article>`;
}

function seletorProdutos(alvo, aoEscolher) {
  alvo.innerHTML = `<form class="linha" style="gap:6px;margin-top:6px"><input class="entrada" name="t" placeholder="Descrição, código ou código de barras" style="flex:1"><button class="btn btn-peq">Buscar</button></form><div class="res"></div>`;
  const form = alvo.querySelector('form');
  form.t.focus();
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const res = alvo.querySelector('.res');
    res.innerHTML = carregando('Buscando…');
    try {
      const r = await api(`/api/produtos?busca=${encodeURIComponent(form.t.value.trim())}`);
      res.innerHTML = r.resultados.length ? `<div class="lista-prod">${r.resultados.slice(0, 12).map((p) => `<button type="button" class="item-prod" data-id="${p.id}" style="text-align:left;background:none;border:0;width:100%">
        <div><div class="desc">${esc(p.descricao)}</div><div class="meta">${esc(p.codigo || p.id)} · estoque ${qtd(p.estoque, p.unidade)}</div></div></button>`).join('')}</div>` : '<div class="vazio">Nada encontrado.</div>';
      res.querySelectorAll('[data-id]').forEach((b) => b.addEventListener('click', () => aoEscolher(r.resultados.find((p) => String(p.id) === b.dataset.id))));
    } catch (e) { res.innerHTML = erroHtml(e); }
  });
}

function formNovaFamilia(alvo, recarregar) {
  if (alvo.innerHTML) { alvo.innerHTML = ''; return; }
  const escolhidos = new Map();
  alvo.innerHTML = `<div class="painel" style="margin-top:12px;background:var(--fundo)">
    <h3 style="margin-top:0">Nova família</h3>
    <label class="campo">Nome<input class="entrada" id="nf-nome" placeholder="Ex.: ARROZ BRANCO T1 5KG"></label>
    <div id="nf-itens" class="nota">Nenhum produto escolhido.</div>
    <div id="nf-busca"></div>
    <div class="linha" style="margin-top:8px"><button class="btn btn-peq btn-primario" id="nf-criar">Criar</button><span id="nf-msg"></span></div></div>`;
  const desenhar = () => {
    alvo.querySelector('#nf-itens').innerHTML = escolhidos.size ? [...escolhidos.values()].map((p) => `<span class="chip">${esc(p.descricao)}</span>`).join(' ') : 'Nenhum produto escolhido.';
  };
  seletorProdutos(alvo.querySelector('#nf-busca'), (p) => { escolhidos.set(p.id, p); desenhar(); });
  alvo.querySelector('#nf-criar').addEventListener('click', async () => {
    try {
      const x = await api('/api/compras/familias', { metodo: 'POST', corpo: { nome: alvo.querySelector('#nf-nome').value, produtos: [...escolhidos.keys()] } });
      alvo.querySelector('#nf-msg').innerHTML = `<span class="selo s-ok">${esc(x.mensagem)}</span>`;
      setTimeout(() => irPara('familias', { status: 'REVISAR' }), 900);
    } catch (e) { alvo.querySelector('#nf-msg').innerHTML = `<span class="selo s-perigo">${esc(e.message)}</span>`; }
  });
}

// ================================================================ fornecedores
async function telaFornecedores(el, cab, ainda) {
  const r = await api('/api/compras/fornecedores');
  if (!ainda()) return;
  const v = (x) => (x === null || x === undefined ? '' : String(x).replace('.', ','));
  el.innerHTML = `${cab}
    <p class="sub" style="margin-top:-6px">Prazo de entrega, segurança e cobertura alvo de cada fornecedor. Em branco = usa o padrão
      (prazo ${num(r.padroes.prazo, 0)} dias, segurança ${num(r.padroes.seguranca, 0)}, cobertura ${num(r.padroes.alvo, 0)}), ou o prazo do cadastro do VF quando houver.
      O fornecedor de cada produto é o da última nota de entrada.</p>
    <section class="painel"><div class="rolagem"><table class="tabela">
      <thead><tr><th>Fornecedor</th><th class="dir">Produtos</th><th class="dir">Notas</th><th>Última compra</th><th>Prazo (dias)</th><th>Segurança</th><th>Cobertura alvo</th><th></th></tr></thead>
      <tbody>${r.fornecedores.map((f) => `<tr data-f="${f.id}">
        <td><b>${esc(f.nome)}</b>${f.razao !== f.nome ? `<div class="nota">${esc(f.razao)}</div>` : ''}${f.prazo_entrega > 0 ? `<div class="nota">Prazo no VF: ${f.prazo_entrega} dias</div>` : ''}</td>
        <td class="dir num">${num(f.produtos, 0)}</td><td class="dir num">${num(f.notas, 0)}</td><td>${data(f.ultimaCompra)}</td>
        <td><input class="entrada entrada-curta" name="prazoEntrega" value="${v(f.parametros.prazo)}" inputmode="decimal" placeholder="${f.prazo_entrega > 0 ? f.prazo_entrega : r.padroes.prazo}"></td>
        <td><input class="entrada entrada-curta" name="diasSeguranca" value="${v(f.parametros.seguranca)}" inputmode="decimal" placeholder="${r.padroes.seguranca}"></td>
        <td><input class="entrada entrada-curta" name="coberturaAlvo" value="${v(f.parametros.alvo)}" inputmode="decimal" placeholder="${r.padroes.alvo}"></td>
        <td><button class="btn btn-peq" data-salvar="${f.id}">Salvar</button><span class="msg"></span></td></tr>`).join('')}</tbody>
    </table></div>${r.fornecedores.length ? '' : '<div class="vazio">Nenhuma nota de entrada baixada ainda.</div>'}</section>`;
  el.querySelectorAll('[data-salvar]').forEach((b) => b.addEventListener('click', async () => {
    const tr = b.closest('tr');
    const corpo = { tipo: 'FORNECEDOR', refId: Number(b.dataset.salvar) };
    tr.querySelectorAll('input').forEach((i) => { corpo[i.name] = i.value; });
    const m = tr.querySelector('.msg');
    try { await api('/api/compras/parametros', { metodo: 'POST', corpo }); m.innerHTML = ' <span class="selo s-ok">Salvo</span>'; } catch (e) { m.innerHTML = ` <span class="selo s-perigo">${esc(e.message)}</span>`; }
  }));
}

function kpi(rotulo, valor, det, cor) {
  return `<div class="kpi" style="--cor:${cor}"><div class="rotulo">${esc(rotulo)}</div><div class="valor${String(valor).includes('R$') ? ' texto' : ''}">${valor}</div><div class="det">${esc(det)}</div></div>`;
}

// ================================================================ pedido em PDF (para mandar ao fornecedor)
const OPC_PEDIDO = 'cf-pedido-pdf';
const lerOpcPedido = () => { try { return JSON.parse(localStorage.getItem(OPC_PEDIDO) || '{}'); } catch { return {}; } };

function formPedido(alvo, r, filtros, forn) {
  if (alvo.innerHTML) { alvo.innerHTML = ''; return; }
  const o = lerOpcPedido();
  const nomeForn = filtros.fornecedor ? (forn.fornecedores.find((f) => String(f.id) === filtros.fornecedor)?.nome || '') : '';
  alvo.innerHTML = `<form class="form-param" style="margin-bottom:12px">
    <p class="nota" style="margin:0 0 8px">${nomeForn
      ? `Pedido para <b>${esc(nomeForn)}</b>, com as quantidades da tela (já com os seus ajustes). Leva só produto, código de barras, embalagem e quantidade: giro, estoque e avisos ficam de fora.`
      : 'Sem fornecedor escolhido: sai um pedido por fornecedor, cada um numa página. Para mandar a um fornecedor só, escolha ele no filtro acima.'}
      ${r.limitado && !nomeForn ? '<br><b>A lista tem só as 400 linhas mais urgentes.</b> Filtre por fornecedor para ter o pedido completo.' : ''}</p>
    <div class="grade-param">
      <label>Nome da loja (no topo do pedido)<input class="entrada" name="loja" value="${esc(o.loja || '')}" placeholder="Ex.: Supermercado ..."></label>
      <label>Observação (no fim do pedido)<input class="entrada" name="obs" value="${esc(o.obs || '')}" placeholder="Ex.: entregar até sexta"></label>
    </div>
    <label class="check-linha"><input type="checkbox" name="precos" ${o.precos ? 'checked' : ''}> Mostrar o custo (último custo do VF) e o total</label>
    <div class="linha" style="margin-top:8px"><button class="btn btn-peq btn-primario" type="submit">Gerar PDF</button><span class="msg"></span></div>
  </form>`;
  alvo.querySelector('form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target;
    const opc = { loja: f.loja.value.trim(), obs: f.obs.value.trim(), precos: f.precos.checked };
    localStorage.setItem(OPC_PEDIDO, JSON.stringify(opc));
    const msg = f.querySelector('.msg');
    try {
      const res = montarPedido(r.unidades, lerAjustes(), filtros.fornecedor, opc);
      if (!res) { msg.innerHTML = '<span class="selo s-atencao">Nenhum item com quantidade para pedir.</span>'; return; }
      await entregarArquivo(res.blob, res.nome);
      msg.innerHTML = `<span class="selo s-ok">PDF pronto: ${res.itens} itens${res.fornecedores > 1 ? `, ${res.fornecedores} fornecedores` : ''}.</span>`;
    } catch (e) { msg.innerHTML = `<span class="selo s-perigo">${esc(e.message)}</span>`; }
  });
}

export function montarPedido(unidades, ajustes, fornecedorId, opc) {
  const grupos = new Map();
  for (const u of unidades) for (const s of u.skus) {
    const final = s.id in ajustes ? Number(ajustes[s.id]) : s.sugestao;
    if (!(final > 0)) continue;
    const id = s.fornecedor?.id ?? 0;
    if (fornecedorId && String(id) !== String(fornecedorId)) continue;
    if (!grupos.has(id)) grupos.set(id, { nome: s.fornecedor?.nome || 'Fornecedor não identificado', itens: [] });
    grupos.get(id).itens.push({ s, final });
  }
  if (!grupos.size) return null;
  const ordem = [...grupos.entries()].sort(([a, x], [b, y]) => (a === 0) - (b === 0) || x.nome.localeCompare(y.nome, 'pt-BR'));
  const hoje = new Date();
  const dataHoje = hoje.toLocaleDateString('pt-BR');
  const un = (u) => String(u || 'UN').trim().toUpperCase();
  const colunas = [
    { titulo: '#', larg: 4, alinhar: 'dir' }, { titulo: 'Cód. de barras', larg: 15 }, { titulo: 'Produto', larg: opc.precos ? 35 : 45 },
    { titulo: 'Embalagem', larg: 12 }, { titulo: 'Qtd. emb.', larg: 11, alinhar: 'dir' }, { titulo: 'Qtd. unid.', larg: 11, alinhar: 'dir' },
    ...(opc.precos ? [{ titulo: 'Custo unit.', larg: 11, alinhar: 'dir' }, { titulo: 'Total', larg: 12, alinhar: 'dir' }] : []),
  ];
  let itens = 0;
  const blocos = ordem.map(([, g]) => {
    g.itens.sort((a, b) => a.s.descricao.localeCompare(b.s.descricao, 'pt-BR'));
    let total = 0;
    const linhas = g.itens.map(({ s, final }, i) => {
      const m = s.parametros.multiplo > 1 ? s.parametros.multiplo : 1;
      const uc = s.ultimaCompra;
      const nomeEmb = uc && uc.itensUnidade === m && un(uc.unidade) !== un(s.unidade) ? un(uc.unidade) : 'EMB';
      const valor = s.custo ? s.custo * final : 0;
      total += valor;
      return [String(i + 1), s.ean || '', s.descricao, m > 1 ? `${nomeEmb} c/${num(m, 0)}` : un(s.unidade),
        m > 1 ? num(final / m, 2) : '', `${num(final, 3)} ${un(s.unidade).toLowerCase()}`,
        ...(opc.precos ? [s.custo ? dinheiro(s.custo) : '', valor ? dinheiro(valor) : ''] : [])];
    });
    itens += linhas.length;
    return {
      titulo: `Fornecedor: ${g.nome}`,
      subtitulo: [`Data: ${dataHoje} · ${linhas.length} ${linhas.length === 1 ? 'item' : 'itens'}`],
      linhas,
      total: opc.precos ? ['', '', 'Total do pedido', '', '', '', '', dinheiro(total)] : null,
      obs: opc.obs ? `Observação: ${opc.obs}` : '',
    };
  });
  const blob = relatorioPdf({
    titulo: 'Pedido de compra', info: [opc.loja], colunas, blocos,
    rodape: `Gerado em ${dataHoje} às ${hoje.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}${opc.loja ? ` · ${opc.loja}` : ''}`,
  });
  const dia = hoje.toISOString().slice(0, 10);
  const nome = ordem.length === 1 ? `pedido-${nomeArquivo(ordem[0][1].nome)}-${dia}.pdf` : `pedidos-${dia}.pdf`;
  return { blob, nome, itens, fornecedores: ordem.length };
}

// ================================================================ busca de fornecedor pelo nome
const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

function ligarBuscaFornecedor(el, fornecedores, porFornecedor, selecionado, escolher) {
  const inp = el.querySelector('#c-forn');
  const lista = el.querySelector('#combo-lista');
  const sugerido = new Map((porFornecedor || []).filter((f) => f.id).map((f) => [f.id, f]));
  const todos = [...fornecedores].sort((a, b) => (sugerido.has(b.id) - sugerido.has(a.id)) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const nomeAtual = inp.value;
  let itens = [];
  let ativo = -1;

  const desenhar = () => {
    const termos = semAcento(inp.value === nomeAtual ? '' : inp.value).split(/\s+/).filter(Boolean);
    itens = todos.filter((f) => termos.every((t) => semAcento(`${f.nome} ${f.razao || ''}`).includes(t))).slice(0, 30);
    ativo = itens.length ? 0 : -1;
    lista.innerHTML = (termos.length ? '' : '<li role="option" data-id="" class="combo-todos">Todos os fornecedores</li>')
      + (itens.length ? itens.map((f, i) => {
        const sg = sugerido.get(f.id);
        return `<li role="option" data-id="${f.id}" class="${String(f.id) === selecionado ? 'escolhido' : ''}">
          <span class="nome">${esc(f.nome)}</span>
          <span class="nota">${sg ? `<b>${dinheiro(sg.valor)}</b> sugeridos · ` : ''}${num(f.produtos, 0)} produtos · última compra ${data(f.ultimaCompra)}${f.razao && f.razao !== f.nome ? ` · ${esc(f.razao)}` : ''}</span></li>`;
      }).join('') : '<li class="combo-vazio">Nenhum fornecedor com esse nome.</li>');
    marcar();
    lista.hidden = false;
    inp.setAttribute('aria-expanded', 'true');
  };
  const marcar = () => lista.querySelectorAll('li[data-id]:not(.combo-todos)').forEach((li, i) => li.classList.toggle('ativo', i === ativo));
  const fechar = () => { lista.hidden = true; inp.setAttribute('aria-expanded', 'false'); };

  inp.addEventListener('focus', () => { inp.select(); desenhar(); });
  inp.addEventListener('input', desenhar);
  inp.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (!itens.length) return;
      ativo = (ativo + (ev.key === 'ArrowDown' ? 1 : -1) + itens.length) % itens.length;
      marcar();
      lista.querySelector('li.ativo')?.scrollIntoView({ block: 'nearest' });
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      if (!inp.value.trim()) escolher('');
      else if (ativo >= 0) escolher(String(itens[ativo].id));
    } else if (ev.key === 'Escape') { inp.value = nomeAtual; fechar(); inp.blur(); }
  });
  // mousedown (e não click) para escolher antes de o campo perder o foco
  lista.addEventListener('mousedown', (ev) => {
    const li = ev.target.closest('li[data-id]');
    if (!li) return;
    ev.preventDefault();
    escolher(li.dataset.id);
  });
  inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== inp) { inp.value = nomeAtual; fechar(); } }, 150));
  el.querySelector('#c-forn-limpar')?.addEventListener('click', () => escolher(''));
}

// ================================================================ custos
function textoValor(custo, quantidade) {
  if (!custo) return '<span class="nota">sem custo no VF</span>';
  return `<span class="nota">${dinheiro(custo)}/un</span> <b>${dinheiro(custo * (Number(quantidade) || 0))}</b>`;
}

function linhaCustos(s) {
  const c = s.custos;
  if (!c || (!c.vf && !c.compras.length)) return '<div class="custos-sku"><span class="nota">Sem custo no VF nem nas notas de entrada.</span></div>';
  const partes = [];
  if (c.vf) partes.push(`<span>Custo VF <b>${dinheiro(c.vf)}</b></span>`);
  if (c.compras.length) {
    partes.push(`<span>Últimas compras: ${c.compras.map((x, i) => `<span class="${x.conferir ? 't-atencao' : ''}" title="${esc([x.fornecedor, x.nota ? `NF ${x.nota}` : ''].filter(Boolean).join(' · '))}${x.conferir ? ' · muito diferente do custo do VF: confira se é o preço da caixa' : ''}">${i === 0 ? '<b>' : ''}${dinheiro(x.valor)}${i === 0 ? '</b>' : ''} em ${data(x.data)}${x.conferir ? ' ⚠' : ''}</span>`).join(' · ')}</span>`);
  }
  if (c.variacao !== null && Math.abs(c.variacao) >= 0.5) {
    partes.push(`<span class="selo ${c.variacao > 0 ? 's-perigo' : 's-ok'}">última compra ${num(Math.abs(c.variacao), 1)}% ${c.variacao > 0 ? 'mais cara' : 'mais barata'}</span>`);
  }
  return `<div class="custos-sku">${partes.join('')}</div>`;
}
