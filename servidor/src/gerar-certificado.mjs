// Gera um certificado HTTPS próprio para a rede da loja (o navegador só libera a câmera em página segura).
// Usa o OpenSSL que vem com o Git para Windows. Inclui localhost e todos os IPs deste computador.
// Uso: node src/gerar-certificado.mjs [IP extra] ...
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { carregarConfig } from './config.mjs';

const config = carregarConfig();
const candidatos = [
  'openssl',
  'C:/Program Files/Git/usr/bin/openssl.exe',
  'C:/Program Files/Git/mingw64/bin/openssl.exe',
  'C:/Program Files (x86)/Git/usr/bin/openssl.exe',
];
let openssl = null;
for (const c of candidatos) {
  try { execFileSync(c, ['version'], { stdio: 'ignore' }); openssl = c; break; } catch { /* tenta o próximo */ }
}
if (!openssl) {
  console.error('OpenSSL não encontrado. Instale o Git para Windows (https://git-scm.com) e rode de novo.');
  process.exit(1);
}

const ips = new Set(['127.0.0.1', ...process.argv.slice(2)]);
for (const ifs of Object.values(os.networkInterfaces())) for (const i of ifs || []) if (i.family === 'IPv4') ips.add(i.address);
const san = ['DNS:localhost', `DNS:${os.hostname()}`, ...[...ips].map((ip) => `IP:${ip}`)].join(',');

fs.mkdirSync(config.pastaCertificado, { recursive: true });
const chave = path.join(config.pastaCertificado, 'chave.pem');
const cert = path.join(config.pastaCertificado, 'certificado.pem');
execFileSync(openssl, [
  'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '1825',
  '-keyout', chave, '-out', cert,
  '-subj', '/CN=Comprador Facil (rede da loja)',
  '-addext', `subjectAltName=${san}`,
  '-addext', 'basicConstraints=critical,CA:FALSE',
  '-addext', 'extendedKeyUsage=serverAuth',
], { stdio: 'inherit' });
console.log(`Certificado gerado (válido por 5 anos) para: ${san}`);
console.log('Reinicie o servidor. No primeiro acesso de cada aparelho, o navegador avisa que o certificado não é reconhecido:');
console.log('toque em "Avançado" > "Continuar para o site". Isso é esperado (certificado próprio da loja).');
