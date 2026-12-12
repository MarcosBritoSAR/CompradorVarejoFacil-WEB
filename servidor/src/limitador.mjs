// Limite de tentativas de login: protege contra quem tenta adivinhar senhas pela internet.
// Conta as falhas por endereço de origem e por nome de usuário. Passado o limite dentro da janela,
// novas tentativas ficam bloqueadas por um tempo, mesmo que a senha esteja certa.
export class LimitadorTentativas {
  constructor({ maxPorIp = 10, maxPorUsuario = 5, janelaMin = 15, bloqueioMin = 15, agora = () => Date.now() } = {}) {
    this.maxPorIp = maxPorIp;
    this.maxPorUsuario = maxPorUsuario;
    this.janela = janelaMin * 60_000;
    this.bloqueio = bloqueioMin * 60_000;
    this.agora = agora;
    this.registros = new Map();
  }

  #chaves(ip, usuario) {
    const lista = [[`ip:${ip}`, this.maxPorIp]];
    const u = String(usuario || '').trim().toLowerCase();
    if (u) lista.push([`u:${u}`, this.maxPorUsuario]);
    return lista;
  }

  #limpar(r, t) {
    r.falhas = r.falhas.filter((x) => t - x < this.janela);
  }

  /** Minutos que ainda faltam de bloqueio (0 = pode tentar). */
  bloqueado(ip, usuario) {
    const t = this.agora();
    let resta = 0;
    for (const [chave] of this.#chaves(ip, usuario)) {
      const r = this.registros.get(chave);
      if (r?.ate > t) resta = Math.max(resta, Math.ceil((r.ate - t) / 60_000));
    }
    return resta;
  }

  falhou(ip, usuario) {
    const t = this.agora();
    for (const [chave, max] of this.#chaves(ip, usuario)) {
      const r = this.registros.get(chave) || { falhas: [], ate: 0 };
      this.#limpar(r, t);
      r.falhas.push(t);
      if (r.falhas.length >= max) { r.ate = t + this.bloqueio; r.falhas = []; }
      this.registros.set(chave, r);
    }
    if (this.registros.size > 5000) this.#faxina(t);
  }

  acertou(ip, usuario) {
    for (const [chave] of this.#chaves(ip, usuario)) {
      const r = this.registros.get(chave);
      if (r && !(r.ate > this.agora())) this.registros.delete(chave);
    }
  }

  #faxina(t) {
    for (const [chave, r] of this.registros) {
      this.#limpar(r, t);
      if (!r.falhas.length && !(r.ate > t)) this.registros.delete(chave);
    }
  }
}

/** Endereço de quem fez o pedido. Atrás do túnel de internet (Tailscale Funnel ou Cloudflare Tunnel)
 *  o pedido chega pelo próprio computador (127.0.0.1) e o endereço real vem num cabeçalho.
 *  Os cabeçalhos só valem nesse caso, para ninguém da rede local conseguir falsificá-los.
 *  X-Forwarded-For vem primeiro: o Tailscale sempre o reescreve com o endereço real, mas deixa passar
 *  um CF-Connecting-IP inventado por quem acessa. Vale o último da lista (o que o túnel acrescentou). */
export function origemDoPedido(req) {
  const direto = String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
  const local = direto === '127.0.0.1' || direto === '::1';
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean).pop() || '';
  const cf = String(req.headers['cf-connecting-ip'] || '').trim();
  const real = xff || cf;
  if (local && real) return { ip: real.replace(/^::ffff:/, ''), internet: true };
  return { ip: direto || 'desconhecido', internet: false };
}