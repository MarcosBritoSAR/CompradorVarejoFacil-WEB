// Configura o endereço fixo de internet (túnel nomeado da Cloudflare). Rodar uma vez, no servidor da loja.
// Precisa de: conta gratuita na Cloudflare e um domínio da loja já adicionado a essa conta.
// Uso: node src/configurar-tunel.mjs app.seudominio.com.br
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { carregarConfig } from './config.mjs';
import { acharCloudflared, enderecoOrigem, pastaTunel } from './cloudflared.mjs';

const NOME = 'comprador-facil';
const config = carregarConfig();
const host = String(process.argv[2] || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');

function sair(msg) { console.error(`\n${msg}`); process.exit(1); }

if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) sair('Informe o endereço completo, por exemplo: comprador.supermercadoexemplo.com.br');
const exe = acharCloudflared(config);
if (!exe) sair('O programa cloudflared não está instalado. Rode antes o instalar-cloudflared.bat.');

const rodar = (args, interativo = false) => {
  const r = spawnSync(exe, args, { encoding: 'utf8', stdio: interativo ? 'inherit' : 'pipe' });
  return { ok: r.status === 0, saida: `${r.stdout || ''}${r.stderr || ''}` };
};
const pastaCf = path.join(os.homedir(), '.cloudflared');

// 1. Autorizar este computador na conta Cloudflare (abre o navegador; escolha o domínio da loja).
if (!fs.existsSync(path.join(pastaCf, 'cert.pem'))) {
  console.log('1/4  Vai abrir o navegador. Entre na conta Cloudflare da loja e autorize o domínio.');
  if (!rodar(['tunnel', 'login'], true).ok) sair('A autorização na Cloudflare não foi concluída.');
} else {
  console.log('1/4  Este computador já está autorizado na Cloudflare.');
}

// 2. Criar o túnel (ou reaproveitar se já existir).
console.log('2/4  Criando o túnel...');
let id = null;
const lista = rodar(['tunnel', 'list', '--output', 'json']);
try { id = (JSON.parse(lista.saida.slice(lista.saida.indexOf('['))) || []).find((t) => t.name === NOME)?.id || null; } catch { /* */ }
if (!id) {
  const r = rodar(['tunnel', 'create', NOME]);
  id = (r.saida.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/) || [])[0];
  if (!r.ok || !id) sair(`Não foi possível criar o túnel:\n${r.saida}`);
}
const credOrigem = path.join(pastaCf, `${id}.json`);
const credDestino = path.join(pastaTunel(config), 'credenciais.json');
if (fs.existsSync(credOrigem)) fs.copyFileSync(credOrigem, credDestino);
if (!fs.existsSync(credDestino)) {
  sair(`O túnel "${NOME}" já existe, mas as credenciais dele não estão neste computador.\n` +
    `Apague o túnel no painel da Cloudflare (Zero Trust > Networks > Tunnels) e rode este script de novo.`);
}

// 3. Apontar o endereço para o túnel (cria o registro DNS na Cloudflare).
console.log(`3/4  Apontando ${host} para o túnel...`);
const dns = rodar(['tunnel', 'route', 'dns', '--overwrite-dns', id, host]);
if (!dns.ok) sair(`Não foi possível criar o endereço ${host}:\n${dns.saida}`);

// 4. Gravar a configuração usada pelo iniciar-tunel.bat.
const yml = [
  `tunnel: ${id}`,
  `credentials-file: ${credDestino.replace(/\\/g, '/')}`,
  'ingress:',
  `  - hostname: ${host}`,
  `    service: ${enderecoOrigem(config)}`,
  '    originRequest:',
  '      noTLSVerify: true',
  '  - service: http_status:404',
  '',
].join('\n');
fs.writeFileSync(path.join(pastaTunel(config), 'config.yml'), yml);
console.log('4/4  Configuração gravada.');
console.log(`\nPronto. Rode o iniciar-tunel.bat e o app ficará em https://${host}`);
