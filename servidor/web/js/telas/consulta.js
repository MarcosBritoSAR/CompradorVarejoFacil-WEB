// Consulta individual: pesquisa por descrição, código interno ou código de barras (digitado, leitor ou câmera).
import { api, esc, qtd, num, seloGiro, seloSituacao, ICONES, carregando, erroHtml } from '../util.js';
import { lerCodigo, leitorDisponivel } from '../leitor.js';

export async function telaConsulta(el, { termo = '', ainda }) {
  const camera = leitorDisponivel();
  el.innerHTML = `
    <h1>Consulta individual</h1>
    <p class="sub">Pesquise por descrição, código interno ou código de barras. A análise completa abre ao escolher o produto.</p>
    <form class="busca" id="form-busca">
      <input class="entrada" id="termo" type="search" inputmode="search" enterkeyhint="search" autocomplete="off"
        placeholder="Ex.: arroz 5kg, 6477 ou 7896444190451" value="${esc(termo)}">
      <button class="btn btn-primario" type="submit">${ICONES.consulta}<span class="rotulo">Pesquisar</span></button>
      <button class="btn" type="button" id="btn-camera" title="Ler com a câmera">${ICONES.camera}<span class="rotulo">Câmera</span></button>
    </form>
    ${camera.ok ? '' : `<p class="nota" style="margin-top:8px">${esc(camera.motivo)}</p>`}
    <div id="resultados" style="margin-top:18px"></div>`;

  const form = el.querySelector('#form-busca');
  const campo = el.querySelector('#termo');
  const res = el.querySelector('#resultados');

  const pesquisar = async (t, { abrirUnico = false } = {}) => {
    t = String(t || '').trim();
    if (t.length < 2) { res.innerHTML = ''; return; }
    history.replaceState(null, '', `#/consulta/${encodeURIComponent(t)}`);
    res.innerHTML = carregando('Pesquisando…');
    try {
      const r = await api(`/api/produtos?busca=${encodeURIComponent(t)}`);
      if (!ainda()) return;
      if (abrirUnico && r.resultados.length === 1 && r.resultados[0].exato) {
        location.hash = `#/produto/${r.resultados[0].id}`;
        return;
      }
      if (!r.resultados.length) {
        res.innerHTML = `<div class="painel vazio">Nenhum produto encontrado para <b>${esc(t)}</b>.${r.tipo === 'CODIGO' ? '<br>Confira o código ou pesquise pela descrição.' : ''}</div>`;
        return;
      }
      res.innerHTML = `<div class="painel" style="padding:6px 14px">
        <div class="nota" style="padding:8px 4px">${r.resultados.length}${r.resultados.length === 60 ? '+' : ''} produto(s). Os mais vendidos aparecem primeiro.</div>
        <div class="lista-prod">${r.resultados.map(item).join('')}</div></div>`;
    } catch (e) {
      if (ainda()) res.innerHTML = erroHtml(e);
    }
  };

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    campo.blur();
    pesquisar(campo.value, { abrirUnico: /^\d+$/.test(campo.value.trim()) });
  });
  el.querySelector('#btn-camera').addEventListener('click', async () => {
    const codigo = await lerCodigo();
    if (codigo) { campo.value = codigo; pesquisar(codigo, { abrirUnico: true }); }
  });

  if (termo) pesquisar(termo);
  else if (matchMedia('(pointer: fine)').matches) campo.focus(); // no computador, já deixa pronto para o leitor USB
}

function item(p) {
  return `<a class="item-prod" href="#/produto/${p.id}">
    <div style="min-width:0">
      <div class="desc">${esc(p.descricao)}</div>
      <div class="meta">Cód. ${p.id}${p.codigo ? ` · ${esc(p.codigo)}` : ''}${p.foraDeLinha ? ' · fora de linha' : ''}</div>
      <div class="meta">Estoque ${qtd(p.estoque, p.unidade)} · vendeu ${qtd(p.vendido30 ?? 0, p.unidade)} em 30 dias${p.coberturaDias !== null && p.coberturaDias !== undefined ? ` · dura ~${p.coberturaDias < 1 ? "menos de 1" : num(p.coberturaDias, 0)} dia(s)` : ''}</div>
    </div>
    <div class="dir">${seloSituacao(p.situacao)}${seloGiro(p.giro)}</div>
  </a>`;
}
