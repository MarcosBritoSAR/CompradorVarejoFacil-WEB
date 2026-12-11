// Login dos usuários na interface web com o usuário e a senha do próprio Varejo Fácil.
// O servidor confere a senha no VF (POST /auth) e pergunta quem é o dono do token
// (GET /v1/eumesmo, a mesma chamada do sistema web do VF, já usada no Gestor de Estoque).
// A senha não é guardada; o token do usuário é descartado logo depois.
import { autenticar, ErroVarejo } from './cliente.mjs';

export async function identificarUsuario(config, usuario, senha) {
  const login = String(usuario || '').trim();
  if (!login || !senha) throw new ErroVarejo('Informe usuário e senha do Varejo Fácil.', 400);

  if (config.modoTeste) {
    // Somente com MODO_TESTE=1 (testes automáticos): usuário "teste<id>" e senha "teste".
    const m = login.match(/^teste(\d+)$/i);
    if (!m || senha !== 'teste') throw new ErroVarejo('Usuário ou senha do Varejo Fácil inválidos.', 401);
    return { id: Number(m[1]), nome: `Teste ${m[1]}` };
  }

  const auth = await autenticar(config.varejoApiUrl, login, senha);
  const headers = { accept: 'application/json' };
  if (auth.access) headers.authorization = auth.access;
  if (auth.cookie) headers.cookie = auth.cookie;
  let r;
  try {
    r = await fetch(`${config.varejoApiUrl}/v1/eumesmo`, { headers, signal: AbortSignal.timeout(15000) });
  } catch {
    throw new ErroVarejo('O servidor não conseguiu falar com o Varejo Fácil para conferir seu login.', 503);
  }
  if (!r.ok) throw new ErroVarejo(`O Varejo Fácil respondeu HTTP ${r.status} ao conferir o login.`, 503);
  const dados = await r.json().catch(() => null);
  if (!dados || !Number.isFinite(Number(dados.id))) throw new ErroVarejo('Resposta inesperada do Varejo Fácil ao conferir o login.', 503);
  return { id: Number(dados.id), nome: String(dados.nome || dados.username || login) };
}
