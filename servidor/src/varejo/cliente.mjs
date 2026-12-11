// ÚNICO ponto de integração com a API do Varejo Fácil (somente leitura).
// Mesmo protocolo dos apps anteriores (app de consulta: diagnostico-api.mjs / VarejoApi.kt):
//   POST /auth {username, password} -> accessToken no corpo (ou header authorization) + cookie.
//   As chamadas mandam o token no header "authorization".
// Acrescenta: novo login automático quando o token expira (401), novas tentativas em falhas
// de rede/5xx com espera crescente, limite de chamadas simultâneas e paginação (máx. 500 por página).

export class ErroVarejo extends Error {
  constructor(mensagem, status = 502, detalhe = null) {
    super(mensagem);
    this.status = status;
    this.detalhe = detalhe;
  }
}

export const TAMANHO_PAGINA = 500;

function tokenDe(obj, nomes) {
  for (const n of nomes) if (typeof obj?.[n] === 'string' && obj[n]) return obj[n];
  for (const k of ['data', 'tokens', 'resultado']) for (const n of nomes) if (typeof obj?.[k]?.[n] === 'string' && obj[k][n]) return obj[k][n];
  return null;
}

/** Faz o login no VF e devolve { access, cookie }. Lança ErroVarejo(401) se usuário/senha forem recusados. */
export async function autenticar(baseUrl, usuario, senha, { timeoutMs = 20000 } = {}) {
  let r;
  try {
    r = await fetch(`${baseUrl}/auth`, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ username: usuario, password: senha }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ErroVarejo('Não foi possível falar com o Varejo Fácil. Verifique a internet do computador do servidor.', 503);
  }
  const texto = await r.text();
  if (r.status === 401 || r.status === 403 || r.status === 400) throw new ErroVarejo('Usuário ou senha do Varejo Fácil inválidos.', 401);
  if (!r.ok) throw new ErroVarejo(`O Varejo Fácil respondeu HTTP ${r.status} ao login.`, 502);
  let corpo = null;
  try { corpo = texto ? JSON.parse(texto) : null; } catch { /* não é JSON */ }
  const cookie = (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  const access = r.headers.get('authorization') || tokenDe(corpo, ['accessToken', 'acessToken', 'access_token', 'token']);
  if (!access && !cookie) throw new ErroVarejo('Resposta inesperada do Varejo Fácil no login.', 502);
  return { access, cookie };
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export class ClienteVarejo {
  /**
   * @param {{baseUrl:string, usuario:string, senha:string, maxSimultaneas?:number, log?:Console}} op
   */
  constructor({ baseUrl, usuario, senha, maxSimultaneas = 3, log = console }) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.usuario = usuario;
    this.senha = senha;
    this.auth = null;
    this.loginEmAndamento = null;
    this.maxSimultaneas = maxSimultaneas;
    this.ativas = 0;
    this.fila = [];
    this.log = log;
    this.chamadas = 0;
  }

  get configurado() { return Boolean(this.usuario && this.senha); }

  async garantirLogin(forcar = false) {
    if (!this.configurado) throw new ErroVarejo('Conta de sincronização não configurada (VAREJO_USUARIO e VAREJO_SENHA no arquivo .env do servidor).', 503);
    if (this.auth && !forcar) return this.auth;
    if (!this.loginEmAndamento) {
      this.loginEmAndamento = autenticar(this.baseUrl, this.usuario, this.senha)
        .then((a) => { this.auth = a; return a; })
        .finally(() => { this.loginEmAndamento = null; });
    }
    return this.loginEmAndamento;
  }

  async #vaga() {
    if (this.ativas < this.maxSimultaneas) { this.ativas++; return; }
    await new Promise((resolve) => this.fila.push(resolve));
    this.ativas++;
  }

  #liberar() {
    this.ativas--;
    const proximo = this.fila.shift();
    if (proximo) proximo();
  }

  /** GET com JSON. params vira query string. */
  async get(caminho, params = {}, { tentativas = 4, timeoutMs = 60000 } = {}) {
    const url = new URL(this.baseUrl + caminho);
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    await this.#vaga();
    try {
      let relogou = false;
      for (let tentativa = 1; ; tentativa++) {
        const auth = await this.garantirLogin();
        const headers = { accept: 'application/json' };
        if (auth.access) headers.authorization = auth.access;
        if (auth.cookie) headers.cookie = auth.cookie;
        let r;
        try {
          this.chamadas++;
          r = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
        } catch (e) {
          if (tentativa >= tentativas) throw new ErroVarejo(`Falha de rede ao consultar o Varejo Fácil (${caminho}).`, 503, String(e?.message || e));
          await esperar(1000 * 2 ** (tentativa - 1));
          continue;
        }
        if (r.status === 401 && !relogou) {
          relogou = true;
          await this.garantirLogin(true);
          tentativa--;
          continue;
        }
        const texto = await r.text();
        if (r.status === 429 || r.status >= 500) {
          if (tentativa >= tentativas) throw new ErroVarejo(`O Varejo Fácil respondeu HTTP ${r.status} (${caminho}).`, 502, texto.slice(0, 300));
          await esperar(1500 * 2 ** (tentativa - 1));
          continue;
        }
        if (r.status === 404) return null;
        if (!r.ok) throw new ErroVarejo(`O Varejo Fácil respondeu HTTP ${r.status} (${caminho}).`, r.status === 403 ? 403 : 502, texto.slice(0, 300));
        try { return texto ? JSON.parse(texto) : null; } catch { throw new ErroVarejo(`Resposta inválida do Varejo Fácil (${caminho}).`, 502); }
      }
    } finally {
      this.#liberar();
    }
  }

  /**
   * Percorre todas as páginas de uma lista (start/count/total do VF).
   * onPagina(itens, {start,total}) é chamado a cada página; devolve o total de itens lidos.
   */
  async paginar(caminho, params, onPagina, { tamanho = TAMANHO_PAGINA } = {}) {
    let start = 0;
    let total = Infinity;
    let lidos = 0;
    while (start < total) {
      const r = await this.get(caminho, { ...params, start, count: tamanho });
      const itens = Array.isArray(r) ? r : (r?.items ?? []);
      total = Array.isArray(r) ? itens.length : Number(r?.total ?? itens.length);
      if (!itens.length) break;
      await onPagina(itens, { start, total });
      lidos += itens.length;
      start += itens.length;
      if (Array.isArray(r)) break;
    }
    return lidos;
  }

  async listarTodos(caminho, params = {}) {
    const todos = [];
    await this.paginar(caminho, params, (itens) => { todos.push(...itens); });
    return todos;
  }
}
