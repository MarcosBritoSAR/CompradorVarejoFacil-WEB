// Segurança do login: limite de tentativas, origem pelo túnel e cabeçalhos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LimitadorTentativas, origemDoPedido } from '../src/limitador.mjs';
import { carregarConfig } from '../src/config.mjs';
import { criarAplicacao } from '../src/http.mjs';

test('limitador bloqueia o usuário depois de 5 falhas e libera após o tempo', () => {
  let t = 0;
  const l = new LimitadorTentativas({ agora: () => t });
  for (let i = 0; i < 4; i++) l.falhou('1.1.1.1', 'Ana');
  assert.equal(l.bloqueado('1.1.1.1', 'ana'), 0);
  l.falhou('2.2.2.2', 'ANA');
  assert.equal(l.bloqueado('3.3.3.3', 'ana'), 15, 'bloqueio vale para o usuário vindo de qualquer lugar');
  assert.equal(l.bloqueado('3.3.3.3', 'bia'), 0);
  t += 15 * 60_000 + 1;
  assert.equal(l.bloqueado('3.3.3.3', 'ana'), 0);
});

test('limitador bloqueia o endereço depois de 10 falhas com usuários diferentes', () => {
  const l = new LimitadorTentativas();
  for (let i = 0; i < 10; i++) l.falhou('9.9.9.9', `u${i}`);
  assert.ok(l.bloqueado('9.9.9.9', 'outro') > 0);
  assert.equal(l.bloqueado('8.8.8.8', 'outro'), 0);
});

test('falhas antigas saem da janela e acerto limpa as falhas', () => {
  let t = 0;
  const l = new LimitadorTentativas({ agora: () => t });
  for (let i = 0; i < 4; i++) l.falhou('1.1.1.1', 'ana');
  t += 16 * 60_000;
  l.falhou('1.1.1.1', 'ana');
  assert.equal(l.bloqueado('1.1.1.1', 'ana'), 0);
  l.acertou('1.1.1.1', 'ana');
  for (let i = 0; i < 4; i++) l.falhou('1.1.1.1', 'ana');
  assert.equal(l.bloqueado('1.1.1.1', 'ana'), 0);
});

test('cabeçalhos do túnel (X-Forwarded-For / CF-Connecting-IP) só valem para pedidos vindos do próprio computador (túnel)', () => {
  const req = (remoto, cf) => ({ socket: { remoteAddress: remoto }, headers: cf ? { 'cf-connecting-ip': cf } : {} });
  assert.deepEqual(origemDoPedido(req('127.0.0.1', '200.1.2.3')), { ip: '200.1.2.3', internet: true });
  assert.deepEqual(origemDoPedido(req('::ffff:192.168.0.5', '200.1.2.3')), { ip: '192.168.0.5', internet: false });
  assert.deepEqual(origemDoPedido(req('::1')), { ip: '::1', internet: false });
  // Tailscale: X-Forwarded-For reescrito pelo túnel vale mais que um CF-Connecting-IP inventado
  const ts = { socket: { remoteAddress: '127.0.0.1' }, headers: { 'x-forwarded-for': '9.9.9.9, 177.10.20.30', 'cf-connecting-ip': '5.6.7.8' } };
  assert.deepEqual(origemDoPedido(ts), { ip: '177.10.20.30', internet: true });
  assert.deepEqual(origemDoPedido({ socket: { remoteAddress: '192.168.0.5' }, headers: { 'x-forwarded-for': '1.2.3.4' } }), { ip: '192.168.0.5', internet: false });
});

test('servidor: login bloqueia após falhas, recusa modo teste pela internet e envia cabeçalhos', async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-seg-'));
  const config = carregarConfig({ PASTA_DADOS: pasta, MODO_TESTE: '1', PORTA: '0', HOST: '127.0.0.1', SINCRONIZACAO: '0', ADMIN_VAREJO_USUARIO_IDS: '4', USUARIOS_PERMITIDOS: '' });
  const silencioso = { info() {}, warn() {}, error() {}, log() {} };
  const app = criarAplicacao(config, { log: silencioso, iniciarAgenda: false });
  const { port } = await app.ouvir();
  const login = (usuario, senha, extra = {}) => fetch(`http://127.0.0.1:${port}/api/login`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...extra }, body: JSON.stringify({ usuario, senha }),
  });
  try {
    const ok = await login('teste4', 'teste');
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('x-frame-options'), 'DENY');
    assert.match(ok.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);

    for (let i = 0; i < 5; i++) assert.equal((await login('teste7', 'errada')).status, 401);
    const bloqueado = await login('teste7', 'teste');
    assert.equal(bloqueado.status, 429, 'nem a senha certa entra durante o bloqueio');
    assert.match((await bloqueado.json()).erro, /Tente de novo em 15 minutos/);

    const pelaInternet = await login('teste5', 'teste', { 'cf-connecting-ip': '200.1.2.3' });
    assert.equal(pelaInternet.status, 403);

    const pagina = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(pagina.headers.get('x-frame-options'), 'DENY');
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/visao-geral`)).status, 401);
  } finally {
    await app.fechar();
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});
