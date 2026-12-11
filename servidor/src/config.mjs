// Configuração do servidor. Lida do arquivo ".env" (ao lado da pasta src) e de variáveis de ambiente.
// Padrão herdado do servidor do Gestor de Estoque. Nenhuma senha fica no código-fonte.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function lerEnv(arquivo) {
  const valores = {};
  if (!fs.existsSync(arquivo)) return valores;
  for (const linha of fs.readFileSync(arquivo, 'utf8').split(/\r?\n/)) {
    const limpa = linha.trim();
    if (!limpa || limpa.startsWith('#')) continue;
    const i = limpa.indexOf('=');
    if (i < 0) continue;
    const chave = limpa.slice(0, i).trim();
    let valor = limpa.slice(i + 1).trim();
    if ((valor.startsWith('"') && valor.endsWith('"')) || (valor.startsWith("'") && valor.endsWith("'"))) valor = valor.slice(1, -1);
    valores[chave] = valor;
  }
  return valores;
}

export function carregarConfig(sobrescrever = {}) {
  const env = { ...lerEnv(path.join(RAIZ, '.env')), ...process.env, ...sobrescrever };
  const numero = (v, padrao) => (v === undefined || v === '' ? padrao : Number(v));
  const lista = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean).map(Number).filter(Number.isFinite);
  const pastaDados = path.resolve(RAIZ, env.PASTA_DADOS || 'dados');
  return {
    raiz: RAIZ,
    porta: numero(env.PORTA, 3020),
    host: env.HOST || '0.0.0.0',
    varejoApiUrl: String(env.VAREJO_API_URL || 'https://supermercadocarnaubais.varejofacil.com/api').replace(/\/+$/, ''),
    lojaId: numero(env.LOJA_ID, 1),
    varejoUsuario: env.VAREJO_USUARIO || '',
    varejoSenha: env.VAREJO_SENHA || '',
    usuariosPermitidos: lista(env.USUARIOS_PERMITIDOS),
    adminIds: lista(env.ADMIN_VAREJO_USUARIO_IDS),
    diasHistorico: numero(env.DIAS_HISTORICO, 365),
    sincSaldosMin: numero(env.SINC_SALDOS_MIN, 15),
    sincVendasMin: numero(env.SINC_VENDAS_MIN, 15),
    sincCatalogoMin: numero(env.SINC_CATALOGO_MIN, 360),
    fuso: env.FUSO || 'America/Fortaleza',
    pastaDados,
    arquivoBanco: path.join(pastaDados, 'comprador.db'),
    pastaCertificado: path.join(pastaDados, 'certificado'),
    sessaoHoras: numero(env.SESSAO_HORAS, 12),
    sincronizacaoAtiva: env.SINCRONIZACAO !== '0',
    modoTeste: env.MODO_TESTE === '1',
  };
}
