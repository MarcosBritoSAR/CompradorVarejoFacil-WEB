// Funções comuns do acesso pela internet (Cloudflare Tunnel): achar o programa cloudflared e as pastas.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

export function pastaTunel(config) {
  const p = path.join(config.pastaDados, 'tunel');
  fs.mkdirSync(p, { recursive: true });
  return p;
}

/** Caminho do cloudflared.exe, ou null se não estiver instalado. */
export function acharCloudflared(config) {
  const candidatos = [
    path.join(config.pastaDados, 'tunel', 'cloudflared.exe'),
    'C:/Program Files (x86)/cloudflared/cloudflared.exe',
    'C:/Program Files/cloudflared/cloudflared.exe',
    path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe'),
  ];
  for (const c of candidatos) if (fs.existsSync(c)) return c;
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['cloudflared'], { encoding: 'utf8' });
  const achado = r.status === 0 ? String(r.stdout).split(/\r?\n/).map((s) => s.trim()).find(Boolean) : null;
  return achado || null;
}

/** Endereço do servidor do Comprador Fácil visto do próprio computador (o túnel entrega os pedidos aqui). */
export function enderecoOrigem(config) {
  const temCertificado = fs.existsSync(path.join(config.pastaCertificado, 'certificado.pem'));
  return `${temCertificado ? 'https' : 'http'}://localhost:${config.porta}`;
}

export function gravarEndereco(config, dados) {
  const arq = path.join(pastaTunel(config), 'endereco.json');
  if (!dados) { try { fs.unlinkSync(arq); } catch { /* */ } return; }
  fs.writeFileSync(arq, JSON.stringify(dados, null, 2));
}
