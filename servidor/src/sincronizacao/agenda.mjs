// Agenda da sincronização automática. Uma tarefa por vez, para não sobrecarregar a API do VF.
//  - catálogo: a cada SINC_CATALOGO_MIN (completo 1x por dia; nos outros, só os produtos alterados)
//  - saldos:   a cada SINC_SALDOS_MIN (locais vendáveis; todos os locais 1x por dia)
//  - vendas:   hoje e ontem a cada SINC_VENDAS_MIN
//  - histórico: quando não há outra tarefa, baixa os dias antigos que faltam (carga inicial)
//  - compras:  fornecedores, notas de entrada e pedidos de compra, junto com o catálogo (e refaz as famílias sugeridas)
//  - análise:  recalcula todos os produtos depois de qualquer mudança
import { sincronizarCatalogo } from './catalogo.mjs';
import { sincronizarSaldos } from './saldos.mjs';
import { sincronizarVendasRecentes, sincronizarHistorico, diasPendentes } from './vendas.mjs';
import { sincronizarCompras } from './compras.mjs';
import { analisarTodos } from '../analise/motor.mjs';
import { atualizarFamilias } from '../compras/agrupamento.mjs';
import { agoraIso } from '../util.mjs';

const MIN = 60_000;

export class Agenda {
  constructor(ctx) {
    this.ctx = ctx; // { db, vf, config, log }
    this.ocupado = null;
    this.timer = null;
    this.parar = false;
    this.pedidos = new Set();
    this.ultimaAnalise = null;
  }

  registro(tarefa) {
    return this.ctx.db.prepare('SELECT * FROM sincronizacao WHERE tarefa = ?').get(tarefa) || null;
  }

  #marcar(tarefa, campos) {
    const atual = this.registro(tarefa) || { tarefa };
    const n = { ...atual, ...campos };
    this.ctx.db.prepare(`INSERT INTO sincronizacao (tarefa, inicio, fim, ok, mensagem, ultimo_sucesso) VALUES (?,?,?,?,?,?)
      ON CONFLICT(tarefa) DO UPDATE SET inicio=excluded.inicio, fim=excluded.fim, ok=excluded.ok, mensagem=excluded.mensagem, ultimo_sucesso=excluded.ultimo_sucesso`)
      .run(tarefa, n.inicio ?? null, n.fim ?? null, n.ok ?? null, n.mensagem ?? null, n.ultimo_sucesso ?? null);
  }

  async executar(tarefa, fn) {
    this.ocupado = tarefa;
    const inicio = agoraIso();
    this.#marcar(tarefa, { inicio, fim: null, mensagem: 'Em andamento…' });
    try {
      const r = await fn();
      this.#marcar(tarefa, { fim: agoraIso(), ok: 1, mensagem: JSON.stringify(r), ultimo_sucesso: inicio });
      return r;
    } catch (e) {
      this.ctx.log.error?.(`[${tarefa}] ${e.message}${e.detalhe ? ` — ${e.detalhe}` : ''}`);
      this.#marcar(tarefa, { fim: agoraIso(), ok: 0, mensagem: e.message });
      return null;
    } finally {
      this.ocupado = null;
    }
  }

  #vencida(tarefa, minutos) {
    const r = this.registro(tarefa);
    if (!r?.ultimo_sucesso) return true;
    // depois de uma falha, espera pelo menos 2 minutos antes de tentar de novo
    if (r.ok === 0 && Date.now() - Date.parse(r.fim || 0) < 2 * MIN) return false;
    return Date.now() - Date.parse(r.ultimo_sucesso) >= minutos * MIN;
  }

  analisar() {
    return this.executar('analise', async () => {
      const r = analisarTodos(this.ctx.db, this.ctx.config);
      this.ultimaAnalise = r;
      return r;
    });
  }

  async ciclo() {
    if (this.ocupado || this.parar) return;
    const { config } = this.ctx;
    const pedido = (t) => this.pedidos.delete(t);
    let mudou = false;

    if (pedido('catalogo') || this.#vencida('catalogo', config.sincCatalogoMin)) {
      const completo = this.#vencida('catalogo_completo', 24 * 60);
      const ant = this.registro('catalogo')?.ultimo_sucesso || null;
      const r = await this.executar('catalogo', () => sincronizarCatalogo(this.ctx, { completo, desde: ant }));
      if (r && completo) this.#marcar('catalogo_completo', { inicio: agoraIso(), fim: agoraIso(), ok: 1, mensagem: 'ok', ultimo_sucesso: agoraIso() });
      mudou ||= !!r;
      if (!r) return; // sem catálogo não adianta seguir
    }
    if (this.parar) return;
    if (pedido('saldos') || this.#vencida('saldos', config.sincSaldosMin)) {
      const todos = this.#vencida('saldos_todos', 24 * 60);
      const r = await this.executar('saldos', () => sincronizarSaldos(this.ctx, { todosLocais: todos }));
      if (r && todos) this.#marcar('saldos_todos', { inicio: agoraIso(), fim: agoraIso(), ok: 1, mensagem: 'ok', ultimo_sucesso: agoraIso() });
      mudou ||= !!r;
    }
    if (this.parar) return;
    if (pedido('vendas') || this.#vencida('vendas', config.sincVendasMin)) {
      mudou ||= !!(await this.executar('vendas', () => sincronizarVendasRecentes(this.ctx)));
    }
    if (this.parar) return;
    if (!mudou && diasPendentes(this.ctx.db, config).length) {
      mudou ||= !!(await this.executar('historico', () => sincronizarHistorico(this.ctx, { limite: 8, paralelo: 2, deveParar: () => this.parar })));
    }
    if (mudou || pedido('analise') || !this.registro('analise')?.ultimo_sucesso) await this.analisar();
    if (pedido('familias')) await this.executar('familias', async () => atualizarFamilias(this.ctx.db));
    if (this.parar) return;
    if (pedido('compras') || this.#vencida('compras', config.sincCatalogoMin)) {
      const completa = this.#vencida('compras_completa', 24 * 60);
      const r = await this.executar('compras', async () => ({ ...(await sincronizarCompras(this.ctx, { completa })), familias: atualizarFamilias(this.ctx.db) }));
      if (r && completa) this.#marcar('compras_completa', { inicio: agoraIso(), fim: agoraIso(), ok: 1, mensagem: 'ok', ultimo_sucesso: agoraIso() });
    }
  }

  iniciar(intervaloMs = 20_000) {
    this.pedidos.add('familias'); // refaz as famílias com as configurações atuais ao ligar
    const rodar = async () => {
      try { await this.ciclo(); } catch (e) { this.ctx.log.error?.(`[agenda] ${e.stack || e}`); }
      if (!this.parar) this.timer = setTimeout(rodar, intervaloMs);
    };
    this.timer = setTimeout(rodar, 1000);
  }

  pedir(tarefa) { this.pedidos.add(tarefa); }

  parar_() {
    this.parar = true;
    if (this.timer) clearTimeout(this.timer);
  }

  status() {
    const db = this.ctx.db;
    const tarefas = db.prepare('SELECT * FROM sincronizacao').all();
    const dias = db.prepare('SELECT COUNT(*) AS n, MIN(data) AS de, MAX(data) AS ate, SUM(cupons) AS cupons FROM vendas_dias WHERE completo = 1').get();
    const pendentes = diasPendentes(db, this.ctx.config).length;
    return {
      emAndamento: this.ocupado,
      contaConfigurada: this.ctx.vf.configurado,
      tarefas: Object.fromEntries(tarefas.map((t) => [t.tarefa, { inicio: t.inicio, fim: t.fim, ok: t.ok === null ? null : !!t.ok, mensagem: t.mensagem, ultimoSucesso: t.ultimo_sucesso }])),
      historico: { diasBaixados: dias.n, de: dias.de, ate: dias.ate, cupons: dias.cupons || 0, diasPendentes: pendentes, diasConfigurados: this.ctx.config.diasHistorico },
      produtos: db.prepare('SELECT COUNT(*) AS n FROM produtos').get().n,
    };
  }
}
