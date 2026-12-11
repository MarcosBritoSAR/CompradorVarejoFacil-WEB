// Módulo 2 — Análise por setor: seção, grupo ou subgrupo, com ranking, baixo giro, excesso e ruptura.
import { api, esc, num, qtd, dinheiro, data, seloGiro, seloSituacao, carregando } from '../util.js';
import { relatorioPdf, entregarArquivo, nomeArquivo } from '../pdf.js';

const RELATORIOS = [
  ['ranking', 'Mais vendidos'], ['baixo-giro', 'Baixo giro'], ['excesso', 'Excesso'], ['ruptura', 'Ruptura'], ['todos', 'Todos'],
];
const TENDENCIA = { ALTA: '↑ alta', QUEDA: '↓ queda', ESTAVEL: '→ estável' };
let arvore = null; // seções → grupos → subgrupos (carregada uma vez)

function lerEstado() {
  const q = new URLSearchParams((location.hash.split('?')[1]) || '');
  return {
    secao: q.get('secao') || '', grupo: q.get('grupo') || '', subgrupo: q.get('subgrupo') || '',
    relatorio: q.get('relatorio') || 'ranking', periodo: q.get('periodo') || '30',
    ordem: q.get('ordem') || '', direcao: q.get('direcao') || '', busca: q.get('busca') || '',
  };
}
function irPara(estado) {
  const q = new URLSearchParams(Object.entries(estado).filter(([, v]) => v !== '' && v !== null && v !== undefined));
  location.hash = `#/setor?${q}`;
}

export async function telaSetor(el, { ainda }) {
  const e = lerEstado();
  el.innerHTML = carregando();
  if (!arvore) arvore = await api('/api/setores');
  const qs = new URLSearchParams(Object.entries(e).filter(([, v]) => v !== ''));
  const r = await api(`/api/setor?${qs}`);
  if (!ainda()) return;

  const secao = arvore.find((s) => String(s.id) === e.secao);
  const grupo = secao?.grupos.find((g) => String(g.id) === e.grupo);
  const opc = (lista, sel, todos) => `<option value="">${todos}</option>${lista.map((x) => `<option value="${x.id}" ${String(x.id) === sel ? 'selected' : ''}>${esc(x.descricao)} (${num(x.produtos, 0)})</option>`).join('')}`;
  const rs = r.resumo;
  const p = r.periodo.dias;

  el.innerHTML = `
    <h1>Análise por setor</h1>
    <p class="sub">${esc(r.setor)} · vendas de ${data(r.periodo.inicio)} a ${data(r.periodo.fim)} (${p} dias)</p>

    <section class="painel filtros-setor">
      <div class="campo"><label for="f-secao">Seção</label><select class="entrada" id="f-secao">${opc(arvore, e.secao, 'Todas as seções')}</select></div>
      <div class="campo"><label for="f-grupo">Grupo</label><select class="entrada" id="f-grupo" ${secao ? '' : 'disabled'}>${opc(secao?.grupos || [], e.grupo, 'Todos os grupos')}</select></div>
      <div class="campo"><label for="f-subgrupo">Subgrupo</label><select class="entrada" id="f-subgrupo" ${grupo ? '' : 'disabled'}>${opc(grupo?.subgrupos || [], e.subgrupo, 'Todos os subgrupos')}</select></div>
      <div class="campo"><label for="f-periodo">Período</label><select class="entrada" id="f-periodo">${[7, 15, 30, 60, 90].map((d) => `<option value="${d}" ${String(d) === String(p) ? 'selected' : ''}>Últimos ${d} dias</option>`).join('')}</select></div>
      <form class="campo" id="f-busca-form"><label for="f-busca">Filtrar produto</label><input class="entrada" id="f-busca" value="${esc(e.busca)}" placeholder="Descrição ou código" enterkeyhint="search"></form>
    </section>

    <div class="kpis" style="margin-top:16px">
      ${kpi('Produtos', num(rs.produtos, 0), `${num(rs.comVenda, 0)} venderam no período`, 'var(--primaria)')}
      ${kpi(`Vendido em ${p} dias`, dinheiro(rs.valorVendido), 'valor de venda', 'var(--ok)')}
      ${kpi('Valor em estoque', dinheiro(rs.valorEstoque), rs.semCusto ? `pelo custo · ${num(rs.semCusto, 0)} sem custo` : 'pelo custo', 'var(--info)')}
      ${kpi('Possível ruptura', num(rs.ruptura, 0), 'sem estoque ou acabando', 'var(--perigo)')}
      ${kpi('Baixo giro', num(rs.baixoGiro, 0), `${dinheiro(rs.valorEstoqueBaixoGiro)} parados`, '#8a96a5')}
    </div>

    ${rs.partes.length > 1 ? `<section class="painel" style="margin-top:16px">
      <h2>Comparação: ${esc(rs.nivelPartes)}</h2>
      <div class="rolagem"><table class="tabela">
        <thead><tr><th>${esc(rs.nivelPartes.replace(/s$/, ''))}</th><th class="dir">Vendido (R$)</th><th class="dir">Part.</th><th class="dir">Produtos</th><th class="dir">Ruptura</th><th class="dir">Baixo giro</th><th class="dir">Excesso</th><th class="dir">Estoque (R$)</th></tr></thead>
        <tbody>${rs.partes.map((x) => `<tr class="${x.id !== null ? 'clicavel' : ''}" data-parte="${x.id ?? ''}">
          <td>${esc(x.descricao)}<div class="barra-part"><div style="width:${Math.min(100, x.participacao)}%"></div></div></td>
          <td class="dir num">${dinheiro(x.valor)}</td><td class="dir num">${num(x.participacao, 1)}%</td><td class="dir num">${num(x.produtos, 0)}</td>
          <td class="dir num">${x.ruptura ? `<span class="t-perigo">${num(x.ruptura, 0)}</span>` : '0'}</td><td class="dir num">${num(x.baixoGiro, 0)}</td><td class="dir num">${num(x.excesso, 0)}</td>
          <td class="dir num">${dinheiro(x.valorEstoque)}</td></tr>`).join('')}</tbody>
      </table></div>
      <p class="nota" style="margin:8px 0 0">Toque numa linha para ver só ela.</p>
    </section>` : ''}

    <section class="painel" style="margin-top:16px">
      <div class="linha" style="margin-bottom:10px">
        <div class="abas rolagem-abas">${RELATORIOS.map(([k, n]) => `<button data-rel="${k}" class="${k === r.filtros.relatorio ? 'ativo' : ''}">${n}</button>`).join('')}</div>
        <span class="espaco"></span>
        <a class="btn btn-peq" href="/api/setor.csv?${qs}" download>Exportar (Excel)</a>
        <button class="btn btn-peq" id="exportar-pdf" ${r.linhas.length ? '' : 'disabled'}>Exportar (PDF)</button>
      </div>
      <p class="nota" style="margin:0 0 8px">${explicacao(r.filtros.relatorio)} ${num(r.total, 0)} produto(s)${r.limitado ? `; mostrando os primeiros ${num(r.linhas.length, 0)} (a exportação traz todos)` : ''}.</p>
      ${r.linhas.length ? tabela(r) : '<div class="vazio">Nenhum produto neste relatório.</div>'}
    </section>`;

  const muda = (campos) => irPara({ ...e, ordem: '', direcao: '', ...campos });
  el.querySelector('#f-secao').addEventListener('change', (ev) => muda({ secao: ev.target.value, grupo: '', subgrupo: '' }));
  el.querySelector('#f-grupo').addEventListener('change', (ev) => muda({ grupo: ev.target.value, subgrupo: '' }));
  el.querySelector('#f-subgrupo').addEventListener('change', (ev) => muda({ subgrupo: ev.target.value }));
  el.querySelector('#f-periodo').addEventListener('change', (ev) => irPara({ ...e, periodo: ev.target.value }));
  el.querySelector('#f-busca-form').addEventListener('submit', (ev) => { ev.preventDefault(); irPara({ ...e, busca: el.querySelector('#f-busca').value.trim() }); });
  el.querySelectorAll('[data-rel]').forEach((b) => b.addEventListener('click', () => muda({ relatorio: b.dataset.rel })));
  el.querySelectorAll('[data-parte]').forEach((tr) => tr.addEventListener('click', () => {
    const id = tr.dataset.parte;
    if (rs.nivelPartes === 'Seções') muda({ secao: id, grupo: '', subgrupo: '' });
    else if (rs.nivelPartes === 'Grupos') muda({ grupo: id, subgrupo: '' });
    else if (id) muda({ subgrupo: id });
  }));
  el.querySelectorAll('[data-ordem]').forEach((th) => th.addEventListener('click', () => {
    const o = th.dataset.ordem;
    const direcao = r.filtros.ordem === o ? (r.filtros.direcao === 'asc' ? 'desc' : 'asc') : (o === 'descricao' ? 'asc' : 'desc');
    irPara({ ...e, ordem: o, direcao });
  }));
  el.querySelector('#exportar-pdf').addEventListener('click', () => pdfSetor(r));
  el.querySelectorAll('tr[data-produto]').forEach((tr) => tr.addEventListener('click', () => { location.hash = `#/produto/${tr.dataset.produto}`; }));
}

function explicacao(rel) {
  return {
    ranking: 'Produtos que mais venderam no período, com curva ABC pelo valor.',
    'baixo-giro': 'Produtos com estoque e giro baixo, muito baixo ou sem vendas, do menor para o maior giro.',
    excesso: 'Produtos com mais estoque do que o limite de dias configurado, ou parados com estoque.',
    ruptura: 'Produtos que vendem e estão sem estoque ou com estoque abaixo do prazo de reposição + segurança.',
    todos: 'Todos os produtos do setor com venda em 90 dias ou estoque.',
  }[rel];
}

function tabela(r) {
  const f = r.filtros;
  const p = r.periodo.dias;
  const th = (chave, rot, dir = true) => {
    const ativo = f.ordem === chave;
    return `<th class="${dir ? 'dir ' : ''}ordenavel${ativo ? ' ativo' : ''}" data-ordem="${chave}">${rot}${ativo ? (f.direcao === 'asc' ? ' ▲' : ' ▼') : ''}</th>`;
  };
  return `<div class="rolagem"><table class="tabela tabela-setor">
    <thead><tr>${f.relatorio === 'ranking' ? '<th>#</th>' : ''}${th('descricao', 'Produto', false)}${th('quantidade', `Vendido ${p}d`)}${th('valor', `R$ ${p}d`)}
      ${th('mediaDiaria', 'Média/dia')}${th('mediaMensal', 'Média/mês')}${th('estoque', 'Estoque')}${th('cobertura', 'Cobertura')}${th('valorEstoque', 'Estoque R$')}${th('giro', 'Giro', false)}<th>Situação</th></tr></thead>
    <tbody>${r.linhas.map((l, i) => `<tr class="clicavel" data-produto="${l.id}">
      ${f.relatorio === 'ranking' ? `<td class="num nota">${i + 1}</td>` : ''}
      <td class="col-prod"><div class="desc">${esc(l.descricao)}</div><div class="nota">${esc(l.codigo)}${l.abc ? ` · curva <b>${l.abc}</b>` : ''}${l.tendencia && TENDENCIA[l.tendencia] ? ` · ${TENDENCIA[l.tendencia]}` : ''}${f.secao === '' || f.secao === null ? ` · ${esc(l.secao || '')}` : ''}${l.ultimaVenda && !(l.quantidade > 0) ? ` · última venda ${data(l.ultimaVenda)}` : ''}</div></td>
      <td class="dir num">${qtd(l.quantidade, l.unidade)}</td>
      <td class="dir num">${dinheiro(l.valor)}</td>
      <td class="dir num">${l.mediaDiaria === null ? '—' : num(l.mediaDiaria, 2)}</td>
      <td class="dir num">${l.mediaMensal === null ? '—' : num(l.mediaMensal, 1)}</td>
      <td class="dir num ${l.estoque < 0 ? 't-perigo' : ''}">${qtd(l.estoque, l.unidade)}</td>
      <td class="dir num">${l.coberturaDias === null ? '—' : l.coberturaDias < 1 ? '&lt; 1 dia' : `${num(l.coberturaDias, 0)} dias`}</td>
      <td class="dir num">${l.valorEstoque === null ? '—' : dinheiro(l.valorEstoque)}</td>
      <td>${seloGiro(l.giro)}</td>
      <td>${seloSituacao(l.situacao)}</td>
    </tr>`).join('')}</tbody></table></div>`;
}

function kpi(rotulo, valor, det, cor) {
  return `<div class="kpi" style="--cor:${cor}"><div class="rotulo">${esc(rotulo)}</div><div class="valor${String(valor).includes("R$") ? " texto" : ""}">${valor}</div><div class="det">${esc(det)}</div></div>`;
}

export function limparCacheSetores() { arvore = null; }

function pdfSetor(r) {
  const f = r.filtros;
  const p = r.periodo.dias;
  const nomeRel = RELATORIOS.find(([k]) => k === f.relatorio)?.[1] || '';
  const un = (u) => String(u || 'un').trim().toLowerCase();
  const colunas = [
    ...(f.relatorio === 'ranking' ? [{ titulo: '#', larg: 4, alinhar: 'dir' }] : []),
    { titulo: 'Código', larg: 8 }, { titulo: 'Produto', larg: 31 }, { titulo: `Vendido ${p}d`, larg: 10, alinhar: 'dir' }, { titulo: `R$ ${p}d`, larg: 11, alinhar: 'dir' },
    { titulo: 'Média/dia', larg: 8, alinhar: 'dir' }, { titulo: 'Estoque', larg: 10, alinhar: 'dir' }, { titulo: 'Cobertura', larg: 8, alinhar: 'dir' },
    { titulo: 'Estoque R$', larg: 11, alinhar: 'dir' }, { titulo: 'ABC', larg: 4, alinhar: 'centro' }, { titulo: 'Giro', larg: 11 }, { titulo: 'Situação', larg: 15 },
  ];
  const linhas = r.linhas.map((l, i) => [
    ...(f.relatorio === 'ranking' ? [String(i + 1)] : []),
    l.codigo || '', l.descricao, `${num(l.quantidade, 2)} ${un(l.unidade)}`, dinheiro(l.valor), l.mediaDiaria === null ? '-' : num(l.mediaDiaria, 2),
    `${num(l.estoque, 2)} ${un(l.unidade)}`, l.coberturaDias === null ? '-' : l.coberturaDias < 1 ? '< 1 dia' : `${num(l.coberturaDias, 0)} dias`,
    l.valorEstoque === null ? '-' : dinheiro(l.valorEstoque), l.abc || '', l.giro?.nome || '', l.situacao?.nome || '',
  ]);
  const rs = r.resumo;
  const agora = new Date();
  const blob = relatorioPdf({
    paisagem: true,
    titulo: `Análise por setor: ${nomeRel}`,
    info: [
      `${r.setor} · vendas de ${data(r.periodo.inicio)} a ${data(r.periodo.fim)} (${p} dias)${f.busca ? ` · filtro: ${f.busca}` : ''}`,
      `${num(rs.produtos, 0)} produtos · vendido ${dinheiro(rs.valorVendido)} · estoque ${dinheiro(rs.valorEstoque)} · ruptura ${num(rs.ruptura, 0)} · baixo giro ${num(rs.baixoGiro, 0)}`,
      r.limitado ? `Mostrando os primeiros ${num(r.linhas.length, 0)} de ${num(r.total, 0)} produtos (a exportação para o Excel traz todos).` : '',
    ],
    colunas, blocos: [{ linhas }],
    rodape: `Comprador Fácil · gerado em ${agora.toLocaleDateString('pt-BR')} às ${agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
  });
  entregarArquivo(blob, `setor-${nomeArquivo(r.setor)}-${nomeArquivo(nomeRel)}-${agora.toISOString().slice(0, 10)}.pdf`);
}
