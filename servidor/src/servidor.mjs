// Início do servidor: node src/servidor.mjs  (ou dois cliques em iniciar-servidor.bat)
import { carregarConfig } from './config.mjs';
import { criarAplicacao, VERSAO } from './http.mjs';

const [maior, menor] = process.versions.node.split('.').map(Number);
if (maior < 22 || (maior === 22 && menor < 13)) {
  console.error(`Este servidor precisa do Node.js 22.13 ou mais novo (instalado: ${process.versions.node}). Baixe em https://nodejs.org (versão LTS).`);
  process.exit(1);
}

const config = carregarConfig();
const log = {
  info: (m) => console.log(`${new Date().toLocaleString('pt-BR')} ${m}`),
  error: (m) => console.error(`${new Date().toLocaleString('pt-BR')} ERRO ${m}`),
};
if (!config.varejoUsuario || !config.varejoSenha) {
  console.warn('ATENÇÃO: conta de sincronização não configurada (VAREJO_USUARIO e VAREJO_SENHA no arquivo .env). Sem ela os dados não são atualizados.');
}
const app = criarAplicacao(config, { log });
await app.ouvir();
console.log(`Comprador Fácil – servidor v${VERSAO}`);
console.log(`Banco de dados: ${config.arquivoBanco}`);
console.log(app.https ? 'HTTPS ativo (câmera liberada nos celulares).' : 'Sem certificado: HTTP simples. Para usar a câmera nos celulares, rode gerar-certificado.bat.');
console.log('Abra no navegador (computador ou celular na mesma rede):');
console.log(`   ${app.https ? 'https' : 'http'}://localhost:${config.porta}`);
for (const e of app.enderecos()) console.log(`   ${e}`);

let saindo = false;
async function sair(sinal) {
  if (saindo) return;
  saindo = true;
  console.log(`\nEncerrando (${sinal})...`);
  await app.fechar();
  process.exit(0);
}
process.on('SIGINT', () => sair('SIGINT'));
process.on('SIGTERM', () => sair('SIGTERM'));
