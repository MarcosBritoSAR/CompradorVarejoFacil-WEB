// Endereço fixo e gratuito de internet pelo Tailscale Funnel (https://NOME.SUA-REDE.ts.net).
// Rodar uma vez, no servidor da loja, depois de instalar o Tailscale e entrar na conta
// (configurar-tailscale.bat faz tudo). O Funnel fica gravado no próprio Tailscale (--bg):
// volta sozinho quando o computador reinicia, sem janela aberta e sem rodar nada de novo.
// Uso: node src/tailscale.mjs            -> liga o Funnel e grava o endereço
//      node src/tailscale.mjs desligar   -> desliga o Funnel
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { carregarConfig } from './config.mjs';
import { enderecoOrigem, gravarEndereco } from './cloudflared.mjs';

const config = carregarConfig();
const sair = (msg) => { console.error(`\n${msg}`); process.exit(1); };

function acharTailscale() {
  const candidatos = [
    'C:/Program Files/Tailscale/tailscale.exe',
    'C:/Program Files (x86)/Tailscale/tailscale.exe',
  ];
  for (const c of candidatos) if (fs.existsSync(c)) return c;
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['tailscale'], { encoding: 'utf8' });
  return r.status === 0 ? String(r.stdout).split(/\r?\n/).map((s) => s.trim()).find(Boolean) || null : null;
}

const exe = acharTailscale();
if (!exe) sair('O Tailscale não está instalado. Rode antes o instalar-tailscale.bat.');
const rodar = (args) => {
  const r = spawnSync(exe, args, { encoding: 'utf8', timeout: 60_000 });
  return { ok: r.status === 0, saida: `${r.stdout || ''}${r.stderr || ''}`.trim() };
};

if (process.argv[2] === 'desligar') {
  const r = rodar(['funnel', 'reset']);
  gravarEndereco(config, null);
  console.log(r.ok ? 'Acesso pela internet (Tailscale Funnel) desligado.' : r.saida);
  process.exit(r.ok ? 0 : 1);
}

// 1. Precisa estar conectado à conta Tailscale.
const st = rodar(['status', '--json']);
let status;
try { status = JSON.parse(st.saida); } catch { sair(`Não consegui ler o estado do Tailscale:\n${st.saida}`); }
if (status.BackendState !== 'Running') {
  sair('O Tailscale ainda não está conectado. Rode no Prompt de Comando:\n'
    + '  "C:\\Program Files\\Tailscale\\tailscale.exe" up --unattended --hostname=comprador-facil\n'
    + 'abra o link que aparecer, entre na conta e rode este arquivo de novo.');
}
const host = String(status.Self?.DNSName || '').replace(/\.$/, '');
if (!host.endsWith('.ts.net')) sair('O Tailscale não informou o endereço deste computador (MagicDNS desligado?).');

// 2. Ligar o Funnel na porta 443 apontando para o servidor do app (persistente: --bg).
const origem = enderecoOrigem(config);
const alvo = origem.startsWith('https') ? origem.replace('https://', 'https+insecure://') : origem;
console.log(`Ligando o Funnel: https://${host}  ->  ${origem}`);
const r = rodar(['funnel', '--bg', '--yes', alvo]);
if (!r.ok) {
  // Na primeira vez o Tailscale pede para liberar HTTPS/Funnel na conta: ele mostra um link.
  sair(`${r.saida}\n\nSe apareceu um link acima, abra, clique em liberar e rode este arquivo de novo.`);
}

const url = `https://${host}`;
gravarEndereco(config, { url, tipo: 'fixo', provedor: 'tailscale', desde: new Date().toISOString() });
console.log(`\nPronto. Endereço fixo de internet: ${url}`);
console.log('Ele continua valendo depois de reiniciar o computador. O app mostra em Configurações.');
console.log(`(arquivo: ${path.join(config.pastaDados, 'tunel', 'endereco.json')})`);
