// Servidor web: API JSON (/api/...) e interface (pasta web/). HTTPS quando houver certificado.
// Estrutura de rotas herdada do servidor do Gestor de Estoque.
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { abrirBanco } from './db.mjs';
import { ClienteVarejo, ErroVarejo } from './varejo/cliente.mjs';
import { identificarUsuario } from './varejo/identidade.mjs';
import { Agenda } from './sincronizacao/agenda.mjs';
import { buscarProdutos, fichaProduto } from './modulos/produto.mjs';
import { visaoGeral } from './modulos/visao-geral.mjs';
import { arvoreSetores, relatorioSetor, csvSetor } from './modulos/setor.mjs';
import { recomendarCompras, listarFornecedores, gravarParametrosCompra } from './compras/recomendacao.mjs';
import { listarFamilias, acaoFamilia, criarFamilia, ErroFamilia } from './compras/familias.mjs';
import { atualizarFamilias } from './compras/agrupamento.mjs';
import { lerParametros, gravarParametros, PADROES, DESCRICOES } from './analise/parametros.mjs';
import { agoraIso } from './util.mjs';
import { LimitadorTentativas, origemDoPedido } from './limitador.mjs';

export const VERSAO = '0.2.2';

export class ErroHttp extends Error {
  constructor(mensagem, status = 400) { super(mensagem); this.status = status; }
}

// Cabeçalhos de segurança em todas as respostas (a página não pode ser embutida em outro site etc.).
const SEGURANCA = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'permissions-policy': 'camera=(self), microphone=(), geolocation=()',
};

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};

export function enderecosLocais(porta, protocolo = 'http') {
  const lista = [];
  for (const ifs of Object.values(os.networkInterfaces())) {
    for (const i of ifs || []) if (i.family === 'IPv4' && !i.internal) lista.push(`${protocolo}://${i.address}:${porta}`);
  }
  return lista;
}

function lerCorpo(req, limite = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let tamanho = 0;
    const partes = [];
    req.on('data', (c) => {
      tamanho += c.length;
      if (tamanho > limite) { reject(new ErroHttp('Requisição grande demais.', 413)); req.destroy(); return; }
      partes.push(c);
    });
    req.on('end', () => {
      if (!partes.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(partes).toString('utf8'))); } catch { reject(new ErroHttp('JSON inválido.')); }
    });
    req.on('error', reject);
  });
}

function enviar(res, status, corpo, cabecalhos = {}) {
  const texto = JSON.stringify(corpo);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(texto), ...SEGURANCA, ...cabecalhos });
  res.end(texto);
}

function enviarArquivo(res, texto, nome, tipo = 'text/csv; charset=utf-8') {
  const corpo = Buffer.from(texto, 'utf8');
  res.writeHead(200, { 'content-type': tipo, 'content-length': corpo.length, 'cache-control': 'no-store',
    'content-disposition': `attachment; filename="${nome.replace(/[^\w.-]/g, '_')}"`, ...SEGURANCA });
  res.end(corpo);
}

function cookies(req) {
  const r = {};
  for (const parte of String(req.headers.cookie || '').split(';')) {
    const i = parte.indexOf('=');
    if (i > 0) r[parte.slice(0, i).trim()] = decodeURIComponent(parte.slice(i + 1).trim());
  }
  return r;
}

const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');

export function criarAplicacao(config, { log = console, vf = null, iniciarAgenda = true } = {}) {
  const db = abrirBanco(config.arquivoBanco);
  vf ||= new ClienteVarejo({ baseUrl: config.varejoApiUrl, usuario: config.varejoUsuario, senha: config.varejoSenha, log });
  const ctx = { db, vf, config, log };
  const agenda = new Agenda(ctx);
  const pastaWeb = path.join(config.raiz, 'web');
  const certificado = carregarCertificado(config);
  const limitador = new LimitadorTentativas();

  // ------------------------------------------------------------ sessões
  function criarSessao(usuario) {
    const token = crypto.randomBytes(32).toString('base64url');
    const admin = config.adminIds.includes(usuario.id) ? 1 : 0;
    const expira = new Date(Date.now() + config.sessaoHoras * 3600_000).toISOString();
    db.prepare('DELETE FROM sessoes WHERE expira_em < ?').run(agoraIso());
    db.prepare('INSERT INTO sessoes (token_hash, usuario_id, usuario_nome, admin, criada_em, expira_em) VALUES (?,?,?,?,?,?)')
      .run(hash(token), usuario.id, usuario.nome, admin, agoraIso(), expira);
    return { token, admin: !!admin, expira };
  }
  function obterSessao(req) {
    const token = cookies(req).cf_sessao;
    if (!token) return null;
    const s = db.prepare('SELECT * FROM sessoes WHERE token_hash = ?').get(hash(token));
    if (!s || s.expira_em < agoraIso()) return null;
    return s;
  }
  const cookieSessao = (token, maxAge) => `cf_sessao=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${certificado ? '; Secure' : ''}`;

  // ------------------------------------------------------------ rotas
  const rotas = [];
  const rota = (metodo, padrao, opcoes, fn) => {
    const nomes = [];
    const re = new RegExp('^' + padrao.replace(/:(\w+)/g, (_, n) => { nomes.push(n); return '([^/]+)'; }) + '$');
    rotas.push({ metodo, re, nomes, ...opcoes, fn });
  };
  const exigirAdmin = (sessao) => { if (!sessao.admin) throw new ErroHttp('Só administradores podem fazer isso.', 403); };

  rota('GET', '/api/saude', { publica: true }, () => ({ ok: true, versao: VERSAO, horario: agoraIso() }));

  rota('POST', '/api/login', { publica: true }, async ({ req, corpo, res }) => {
    const origem = origemDoPedido(req);
    const nome = String(corpo.usuario || '').slice(0, 100);
    const resta = limitador.bloqueado(origem.ip, nome);
    if (resta) {
      log.warn?.(`Login bloqueado (muitas tentativas): usuário "${nome}" de ${origem.ip}`);
      throw new ErroHttp(`Muitas tentativas erradas. Tente de novo em ${resta} minuto${resta > 1 ? 's' : ''}.`, 429);
    }
    // O modo de teste aceita uma senha conhecida: nunca pode valer para quem vem pela internet.
    if (config.modoTeste && origem.internet) throw new ErroHttp('Login de teste não é aceito pela internet.', 403);
    let usuario;
    try {
      usuario = await identificarUsuario(config, nome, corpo.senha);
      if (config.usuariosPermitidos.length && !config.usuariosPermitidos.includes(usuario.id) && !config.adminIds.includes(usuario.id)) {
        throw new ErroHttp('Seu usuário do Varejo Fácil não tem acesso ao Comprador Fácil. Fale com o administrador.', 403);
      }
    } catch (e) {
      if (e.status === 401 || e.status === 403) {
        limitador.falhou(origem.ip, nome);
        log.warn?.(`Login recusado: usuário "${nome}" de ${origem.ip}${origem.internet ? ' (internet)' : ''}`);
      }
      throw e;
    }
    limitador.acertou(origem.ip, nome);
    log.info?.(`Login: ${usuario.id} ${usuario.nome} de ${origem.ip}${origem.internet ? ' (internet)' : ''}`);
    const s = criarSessao(usuario);
    enviar(res, 200, { id: usuario.id, nome: usuario.nome, admin: s.admin }, { 'set-cookie': cookieSessao(s.token, config.sessaoHoras * 3600) });
  });

  rota('POST', '/api/logout', { publica: true }, ({ req, res }) => {
    const token = cookies(req).cf_sessao;
    if (token) db.prepare('DELETE FROM sessoes WHERE token_hash = ?').run(hash(token));
    enviar(res, 200, { ok: true }, { 'set-cookie': cookieSessao('', 0) });
  });

  rota('GET', '/api/eu', {}, ({ sessao }) => ({ id: sessao.usuario_id, nome: sessao.usuario_nome, admin: !!sessao.admin, loja: config.lojaId }));

  rota('GET', '/api/visao-geral', {}, () => ({ ...visaoGeral(db), sincronizacao: agenda.status() }));

  rota('GET', '/api/produtos', {}, ({ q }) => buscarProdutos(ctx, q.get('busca')));

  rota('GET', '/api/produtos/:id', {}, async ({ p, q }) => {
    const id = Number(p.id);
    if (!Number.isInteger(id) || id <= 0) throw new ErroHttp('Produto inválido.');
    const r = await fichaProduto(ctx, id, { aoVivo: q.get('aoVivo') !== '0' });
    if (!r) throw new ErroHttp('Produto não encontrado.', 404);
    return r;
  });

  // ---- Etapa 2: análise por setor
  rota('GET', '/api/setores', {}, () => arvoreSetores(db));
  rota('GET', '/api/setor', {}, ({ q }) => relatorioSetor(db, config, q));
  rota('GET', '/api/setor.csv', {}, ({ q, res }) => {
    const r = relatorioSetor(db, config, q, { limite: Infinity });
    enviarArquivo(res, csvSetor(r), `setor-${r.filtros.relatorio}-${r.periodo.fim}.csv`);
  });

  // ---- Etapa 3: compras
  const autor = (sessao) => `${sessao.usuario_id} ${sessao.usuario_nome}`;
  const amigavel = (fn) => { try { return fn(); } catch (e) { if (e instanceof ErroFamilia || e.constructor === Error) throw new ErroHttp(e.message); throw e; } };
  rota('GET', '/api/compras/recomendacao', {}, ({ q }) => ({ ...recomendarCompras(db, config, q), sincronizacao: agenda.registro('compras') }));
  rota('GET', '/api/compras/familias', {}, ({ q }) => listarFamilias(db, q));
  rota('POST', '/api/compras/familias', {}, ({ sessao, corpo }) => amigavel(() => criarFamilia(db, corpo, autor(sessao))));
  rota('POST', '/api/compras/familias/:id', {}, ({ sessao, corpo, p }) => amigavel(() => acaoFamilia(db, Number(p.id), corpo, autor(sessao))));
  rota('POST', '/api/compras/familias-atualizar', {}, () => atualizarFamilias(db));
  rota('GET', '/api/compras/fornecedores', {}, () => listarFornecedores(db));
  rota('POST', '/api/compras/parametros', {}, ({ sessao, corpo }) => amigavel(() => gravarParametrosCompra(db, corpo, autor(sessao))));
  rota('GET', '/api/compras/parametros/:id', {}, ({ p }) => db.prepare("SELECT * FROM parametros_compra WHERE tipo = 'PRODUTO' AND ref_id = ?").get(Number(p.id)) || null);

  rota('GET', '/api/configuracoes', {}, ({ sessao }) => ({
    valores: lerParametros(db), padroes: PADROES, descricoes: DESCRICOES, podeAlterar: !!sessao.admin,
    locais: db.prepare('SELECT id, descricao FROM locais ORDER BY id').all(),
    enderecoInternet: lerEnderecoInternet(config),
    servidor: { lojaId: config.lojaId, diasHistorico: config.diasHistorico, sincSaldosMin: config.sincSaldosMin, sincVendasMin: config.sincVendasMin, sincCatalogoMin: config.sincCatalogoMin },
  }));

  rota('POST', '/api/configuracoes', {}, ({ sessao, corpo }) => {
    exigirAdmin(sessao);
    let valores;
    try { valores = gravarParametros(db, corpo.valores, `${sessao.usuario_id} ${sessao.usuario_nome}`); } catch (e) { throw new ErroHttp(e.message); }
    agenda.pedir('analise');
    if ('locaisVendaveis' in (corpo.valores || {})) agenda.pedir('saldos');
    if ('secoesIgnoradas' in (corpo.valores || {})) agenda.pedir('familias');
    return { ok: true, valores };
  });

  rota('POST', '/api/configuracoes/restaurar', {}, ({ sessao }) => {
    exigirAdmin(sessao);
    db.exec('DELETE FROM config');
    agenda.pedir('analise');
    agenda.pedir('familias');
    return { ok: true, valores: lerParametros(db) };
  });

  rota('GET', '/api/sincronizacao', {}, () => agenda.status());

  rota('POST', '/api/sincronizacao/:tarefa', {}, ({ sessao, p }) => {
    exigirAdmin(sessao);
    if (!['catalogo', 'saldos', 'vendas', 'analise', 'compras'].includes(p.tarefa)) throw new ErroHttp('Tarefa inválida.');
    agenda.pedir(p.tarefa);
    setTimeout(() => agenda.ciclo(), 100);
    return { ok: true, mensagem: 'Sincronização pedida. Acompanhe o andamento nesta tela.' };
  });

  // ------------------------------------------------------------ arquivos da interface
  function servirArquivo(res, caminho) {
    let arquivo = path.normalize(path.join(pastaWeb, caminho));
    if (!arquivo.startsWith(pastaWeb)) { res.writeHead(403); res.end(); return; }
    if (!fs.existsSync(arquivo) || fs.statSync(arquivo).isDirectory()) arquivo = path.join(pastaWeb, 'index.html');
    const conteudo = fs.readFileSync(arquivo);
    res.writeHead(200, {
      'content-type': TIPOS[path.extname(arquivo)] || 'application/octet-stream',
      'content-length': conteudo.length,
      'cache-control': 'no-cache', // sempre confere com o servidor: depois de uma atualização, ninguém fica com tela antiga
      ...SEGURANCA,
    });
    res.end(conteudo);
  }

  async function tratar(req, res) {
    const url = new URL(req.url, 'http://local');
    try {
      if (!url.pathname.startsWith('/api/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') throw new ErroHttp('Método não permitido.', 405);
        servirArquivo(res, decodeURIComponent(url.pathname));
        return;
      }
      const r = rotas.find((x) => x.metodo === req.method && x.re.test(url.pathname));
      if (!r) throw new ErroHttp('Rota não encontrada.', 404);
      const m = url.pathname.match(r.re);
      const p = Object.fromEntries(r.nomes.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
      let sessao = null;
      if (!r.publica) {
        sessao = obterSessao(req);
        if (!sessao) throw new ErroHttp('Sessão expirada. Entre novamente.', 401);
      }
      if (req.method === 'POST' && !String(req.headers['content-type'] || '').includes('application/json')) throw new ErroHttp('Envie JSON.', 415);
      const corpo = req.method === 'POST' ? await lerCorpo(req) : {};
      const resultado = await r.fn({ req, res, sessao, p, q: url.searchParams, corpo });
      if (resultado !== undefined && !res.headersSent) enviar(res, 200, resultado);
    } catch (e) {
      if (e instanceof ErroHttp || e instanceof ErroVarejo) {
        enviar(res, e.status || 400, { erro: e.message });
      } else {
        log.error?.(`Erro inesperado em ${req.method} ${url.pathname}: ${e.stack || e}`);
        enviar(res, 500, { erro: 'Erro interno do servidor.' });
      }
    }
  }

  const servidor = certificado ? https.createServer(certificado, tratar) : http.createServer(tratar);
  servidor.keepAliveTimeout = 30_000;
  // Com HTTPS, uma porta HTTP extra só redireciona para o endereço seguro.
  const redirecionador = certificado ? http.createServer((req, res) => {
    const host = String(req.headers.host || 'localhost').replace(/:\d+$/, '');
    res.writeHead(301, { location: `https://${host}:${config.porta}${req.url}` });
    res.end();
  }) : null;

  return {
    db, vf, agenda, servidor,
    https: !!certificado,
    enderecos: () => enderecosLocais(config.porta, certificado ? 'https' : 'http'),
    ouvir: async () => {
      await new Promise((resolve) => servidor.listen(config.porta, config.host, resolve));
      if (redirecionador) await new Promise((resolve) => redirecionador.listen(config.porta + 1, config.host, resolve).on('error', () => resolve()));
      if (iniciarAgenda && config.sincronizacaoAtiva) agenda.iniciar();
      return servidor.address();
    },
    fechar: () => new Promise((resolve) => {
      agenda.parar_();
      redirecionador?.close();
      servidor.close(() => { try { db.close(); } catch { /* */ } resolve(); });
      servidor.closeAllConnections?.();
    }),
  };
}

// O script do túnel (src/tunel.mjs) grava aqui o endereço de internet em uso.
function lerEnderecoInternet(config) {
  try { return JSON.parse(fs.readFileSync(path.join(config.pastaDados, 'tunel', 'endereco.json'), 'utf8')); } catch { return null; }
}

function carregarCertificado(config) {
  const key = path.join(config.pastaCertificado, 'chave.pem');
  const cert = path.join(config.pastaCertificado, 'certificado.pem');
  if (fs.existsSync(key) && fs.existsSync(cert)) return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
  return null;
}
