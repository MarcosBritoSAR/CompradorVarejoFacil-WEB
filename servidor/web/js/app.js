// Interface do Comprador Fácil: login, navegação e roteamento (#/rota).
import { api, esc, ICONES, erroHtml } from './util.js';
import { telaVisaoGeral } from './telas/visao.js';
import { telaConsulta } from './telas/consulta.js';
import { telaProduto } from './telas/produto.js';
import { telaConfiguracoes } from './telas/configuracoes.js';
import { telaSetor } from './telas/setor.js';
import { telaCompras } from './telas/compras.js';

const raiz = document.getElementById('raiz');
let usuario = null;

const MENU = [
  { rota: 'visao', nome: 'Visão geral', curto: 'Visão', icone: ICONES.visao },
  { rota: 'consulta', nome: 'Consulta individual', curto: 'Consulta', icone: ICONES.consulta },
  { rota: 'setor', nome: 'Análise por setor', curto: 'Setor', icone: ICONES.setor },
  { rota: 'compras', nome: 'Recomendação de compras', curto: 'Compras', icone: ICONES.compras },
  { rota: 'config', nome: 'Configurações', curto: 'Ajustes', icone: ICONES.config },
];

function telaLogin(mensagem = '') {
  raiz.innerHTML = `
    <div class="tela-login">
      <form class="cartao-login" id="form-login" autocomplete="on">
        <div class="marca"><div class="marca-icone">CF</div>Comprador Fácil</div>
        <p class="sub" style="margin:0">Entre com seu usuário do Varejo Fácil.</p>
        ${mensagem ? `<div class="erro">${esc(mensagem)}</div>` : ''}
        <div class="campo"><label for="u">Usuário</label><input class="entrada" id="u" name="username" autocomplete="username" autocapitalize="none" required></div>
        <div class="campo"><label for="s">Senha</label><input class="entrada" id="s" name="password" type="password" autocomplete="current-password" required></div>
        <button class="btn btn-primario" type="submit">Entrar</button>
        <p class="nota" style="margin:0">A senha é conferida no Varejo Fácil e não fica guardada.</p>
      </form>
    </div>`;
  const form = document.getElementById('form-login');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = form.querySelector('button');
    btn.disabled = true;
    btn.textContent = 'Entrando…';
    try {
      usuario = await api('/api/login', { metodo: 'POST', corpo: { usuario: form.u.value, senha: form.s.value } });
      montarCasca();
      rotear();
    } catch (e) {
      telaLogin(e.message);
    }
  });
  document.getElementById('u').focus();
}

function montarCasca() {
  raiz.innerHTML = `
    <header class="topo"><div class="topo-int">
      <a class="marca" href="#/visao" style="text-decoration:none;color:inherit"><div class="marca-icone">CF</div><span>Comprador Fácil</span></a>
      <nav class="nav" id="nav">
        ${MENU.map((m) => `<a href="#/${m.rota}" data-rota="${m.rota}">${m.icone}<span class="rotulo-longo">${m.nome}</span><span class="rotulo-curto">${m.curto}</span></a>`).join('')}
      </nav>
      <div class="usuario"><span class="nome">${esc(usuario.nome)}</span><button class="btn btn-peq" id="sair">Sair</button></div>
    </div></header>
    <main class="principal" id="conteudo"></main>`;
  document.getElementById('sair').addEventListener('click', async () => {
    await api('/api/logout', { metodo: 'POST', corpo: {} }).catch(() => {});
    usuario = null;
    telaLogin();
  });
  mostrarBotaoInstalar();
}

let geracao = 0;
async function rotear() {
  if (!usuario) return;
  const [, rotaBruta = 'visao', ...resto] = (location.hash || '#/visao').split('?')[0].split('/');
  const rota = rotaBruta || 'visao';
  const conteudo = document.getElementById('conteudo');
  document.querySelectorAll('#nav a').forEach((a) => {
    const r = a.dataset.rota;
    a.classList.toggle('ativo', r === rota || (rota === 'produto' && r === 'consulta'));
  });
  const minha = ++geracao;
  const ainda = () => minha === geracao; // evita que uma tela antiga sobrescreva a nova
  window.scrollTo(0, 0);
  try {
    if (rota === 'visao') await telaVisaoGeral(conteudo, { usuario, ainda });
    else if (rota === 'consulta') await telaConsulta(conteudo, { termo: decodeURIComponent(resto.join('/') || ''), ainda });
    else if (rota === 'produto') await telaProduto(conteudo, { id: resto[0], ainda });
    else if (rota === 'setor') await telaSetor(conteudo, { ainda });
    else if (rota === 'compras') await telaCompras(conteudo, { sub: resto[0] || '', ainda });
    else if (rota === 'config') await telaConfiguracoes(conteudo, { usuario, ainda });
    else location.hash = '#/visao';
  } catch (e) {
    if (ainda()) conteudo.innerHTML = erroHtml(e);
  }
}

window.addEventListener('hashchange', rotear);
window.addEventListener('sessao-expirada', () => { if (usuario) { usuario = null; telaLogin('Sua sessão expirou. Entre novamente.'); } });

// ---------------------------------------------------------------- PWA (instalar como aplicativo)
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* sem service worker o app funciona igual, só não instala */ });
}
let pedidoInstalacao = null;
window.addEventListener('beforeinstallprompt', (ev) => {
  ev.preventDefault();
  pedidoInstalacao = ev;
  mostrarBotaoInstalar();
});
window.addEventListener('appinstalled', () => { pedidoInstalacao = null; document.getElementById('instalar')?.remove(); });
function mostrarBotaoInstalar() {
  const area = document.querySelector('.usuario');
  if (!pedidoInstalacao || !area || document.getElementById('instalar')) return;
  const b = document.createElement('button');
  b.id = 'instalar';
  b.className = 'btn btn-peq btn-primario';
  b.textContent = 'Instalar app';
  b.addEventListener('click', async () => {
    pedidoInstalacao.prompt();
    await pedidoInstalacao.userChoice.catch(() => null);
    pedidoInstalacao = null;
    b.remove();
  });
  area.prepend(b);
}
window.addEventListener('hashchange', mostrarBotaoInstalar);

(async () => {
  try {
    usuario = await api('/api/eu');
    montarCasca();
    rotear();
  } catch {
    telaLogin();
  }
})();
