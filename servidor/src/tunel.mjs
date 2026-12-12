// Liga o acesso pela internet (Cloudflare Tunnel) e o mantém ligado.
// - Com endereço fixo configurado (dados/tunel/config.yml, criado por configurar-endereco-fixo.bat):
//   usa o túnel nomeado da conta Cloudflare da loja. O endereço nunca muda.
// - Sem ele: usa um "quick tunnel" gratuito (*.trycloudflare.com), que não precisa de conta,
//   mas ganha um endereço novo toda vez que liga.
// O endereço em uso fica em dados/tunel/endereco.json e aparece em Configurações no app.
// O túnel não abre nenhuma porta no roteador: o computador é que se conecta à Cloudflare.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { carregarConfig } from './config.mjs';
import { acharCloudflared, enderecoOrigem, gravarEndereco, pastaTunel } from './cloudflared.mjs';

const config = carregarConfig();
try {
  const atual = JSON.parse(fs.readFileSync(path.join(pastaTunel(config), 'endereco.json'), 'utf8'));
  if (atual?.provedor === 'tailscale') {
    console.log(`O acesso pela internet já é feito pelo Tailscale (${atual.url}). Este túnel não é necessário.`);
    process.exit(0);
  }
} catch { /* sem endereço gravado */ }
const exe = acharCloudflared(config);
if (!exe) {
  console.error('O programa cloudflared não está instalado neste computador.');
  console.error('Rode antes o arquivo instalar-cloudflared.bat (na pasta servidor).');
  process.exit(1);
}

const arqConfig = path.join(pastaTunel(config), 'config.yml');
const fixo = fs.existsSync(arqConfig);
const origem = enderecoOrigem(config);
const hostFixo = fixo ? (fs.readFileSync(arqConfig, 'utf8').match(/hostname:\s*(\S+)/) || [])[1] : null;

const args = fixo
  ? ['tunnel', '--no-autoupdate', '--config', arqConfig, 'run']
  : ['tunnel', '--no-autoupdate', '--url', origem, ...(origem.startsWith('https') ? ['--no-tls-verify'] : [])];

console.log(`Comprador Fácil: acesso pela internet (${fixo ? `endereço fixo ${hostFixo}` : 'endereço temporário'}).`);
console.log(`O servidor do app precisa estar ligado em ${origem}. Deixe esta janela aberta (pode minimizar).`);

let espera = 5;
let parando = false;

function ligar() {
  const filho = spawn(exe, args, { windowsHide: true });
  const inicio = Date.now();
  let conectado = false;

  const ler = (dados) => {
    const texto = String(dados);
    if (!fixo) {
      const m = texto.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (m) {
        gravarEndereco(config, { url: m[0], tipo: 'temporario', desde: new Date().toISOString() });
        console.log(`\n  Endereço de internet agora: ${m[0]}`);
        console.log('  (muda sempre que o túnel ou o computador reiniciar; o app mostra o atual em Configurações)\n');
      }
    }
    if (/Registered tunnel connection/i.test(texto) && !conectado) {
      conectado = true;
      if (fixo) {
        gravarEndereco(config, { url: `https://${hostFixo}`, tipo: 'fixo', desde: new Date().toISOString() });
        console.log(`Conectado. Endereço: https://${hostFixo}`);
      }
    }
    if (/ERR|error/i.test(texto) && !/Registered/i.test(texto)) process.stderr.write(texto);
  };
  filho.stdout.on('data', ler);
  filho.stderr.on('data', ler);

  filho.on('exit', (codigo) => {
    gravarEndereco(config, null);
    if (parando) return;
    // Se ficou de pé por um bom tempo, volta a tentar logo; se caiu na hora, espera cada vez mais (até 5 min).
    espera = Date.now() - inicio > 120_000 ? 5 : Math.min(espera * 2, 300);
    console.log(`O túnel parou (código ${codigo}). Tentando de novo em ${espera} s...`);
    setTimeout(ligar, espera * 1000);
  });

  const parar = () => { parando = true; gravarEndereco(config, null); filho.kill(); setTimeout(() => process.exit(0), 500); };
  process.removeAllListeners('SIGINT');
  process.removeAllListeners('SIGTERM');
  process.on('SIGINT', parar);
  process.on('SIGTERM', parar);
}

ligar();
