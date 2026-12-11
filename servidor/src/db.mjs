// Banco local (SQLite embutido no Node.js, arquivo único em dados/comprador.db).
// Guarda a cópia do catálogo do Varejo Fácil, os saldos, as vendas consolidadas por dia,
// a foto diária do estoque, as configurações e o resultado das análises.
// Padrão de migrações herdado do servidor do Gestor de Estoque.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const MIGRACOES = [
  // v1 — Etapa 1
  `
  CREATE TABLE produtos (
    id INTEGER PRIMARY KEY,
    descricao TEXT NOT NULL,
    descricao_reduzida TEXT,
    busca TEXT NOT NULL,              -- descrição normalizada (sem acento, maiúscula) para pesquisa
    codigo_interno TEXT,
    secao_id INTEGER,
    grupo_id INTEGER,
    subgrupo_id INTEGER,
    unidade TEXT,
    familia_id INTEGER,
    marca_id INTEGER,
    fornecedor_id INTEGER,
    peso_liquido REAL,
    itens_embalagem REAL,
    fora_de_linha INTEGER NOT NULL DEFAULT 0,
    controla_estoque INTEGER NOT NULL DEFAULT 1,
    estoque_minimo REAL,
    estoque_maximo REAL,
    dias_seguranca INTEGER,
    data_inclusao TEXT,
    data_alteracao TEXT,
    atualizado_em TEXT NOT NULL
  );
  CREATE INDEX ix_produtos_grupo ON produtos(secao_id, grupo_id);
  CREATE INDEX ix_produtos_busca ON produtos(busca);

  CREATE TABLE codigos (
    codigo TEXT PRIMARY KEY,
    codigo_norm TEXT NOT NULL,        -- sem zeros à esquerda (EAN lido 789... = cadastrado 0789...)
    produto_id INTEGER NOT NULL,
    tipo TEXT,
    fator REAL
  );
  CREATE INDEX ix_codigos_produto ON codigos(produto_id);
  CREATE INDEX ix_codigos_norm ON codigos(codigo_norm);

  CREATE TABLE secoes (id INTEGER PRIMARY KEY, descricao TEXT NOT NULL);
  CREATE TABLE grupos (secao_id INTEGER NOT NULL, id INTEGER NOT NULL, descricao TEXT NOT NULL, PRIMARY KEY (secao_id, id));
  CREATE TABLE subgrupos (secao_id INTEGER NOT NULL, grupo_id INTEGER NOT NULL, id INTEGER NOT NULL, descricao TEXT NOT NULL, PRIMARY KEY (secao_id, grupo_id, id));
  CREATE TABLE locais (id INTEGER PRIMARY KEY, descricao TEXT NOT NULL);
  CREATE TABLE familias (id INTEGER PRIMARY KEY, descricao TEXT NOT NULL, produtos_json TEXT NOT NULL);

  CREATE TABLE precos (
    produto_id INTEGER PRIMARY KEY,
    preco_venda REAL,
    preco_oferta REAL,
    custo REAL,
    atualizado_em TEXT NOT NULL
  );

  CREATE TABLE saldos (
    produto_id INTEGER NOT NULL,
    local_id INTEGER NOT NULL,
    saldo REAL NOT NULL,
    atualizado_vf TEXT,
    sincronizado_em TEXT NOT NULL,
    PRIMARY KEY (produto_id, local_id)
  );

  -- Foto diária do estoque vendável (o VF só guarda o saldo atual).
  CREATE TABLE estoque_diario (
    produto_id INTEGER NOT NULL,
    data TEXT NOT NULL,
    saldo_min REAL NOT NULL,
    saldo_max REAL NOT NULL,
    saldo_ultimo REAL NOT NULL,
    leituras INTEGER NOT NULL,
    PRIMARY KEY (produto_id, data)
  );

  -- Vendas consolidadas dos cupons fiscais (sem cupons cancelados e sem itens cancelados).
  CREATE TABLE vendas_diarias (
    produto_id INTEGER NOT NULL,
    data TEXT NOT NULL,
    quantidade REAL NOT NULL,
    valor REAL NOT NULL,
    quantidade_oferta REAL NOT NULL,
    valor_oferta REAL NOT NULL,
    cupons INTEGER NOT NULL,
    PRIMARY KEY (produto_id, data)
  );
  CREATE INDEX ix_vendas_data ON vendas_diarias(data);

  -- Controle dos dias de venda já baixados.
  CREATE TABLE vendas_dias (
    data TEXT PRIMARY KEY,
    cupons INTEGER NOT NULL,
    cupons_cancelados INTEGER NOT NULL,
    itens INTEGER NOT NULL,
    itens_cancelados INTEGER NOT NULL,
    valor REAL NOT NULL,
    completo INTEGER NOT NULL,       -- 1 = dia encerrado e baixado depois de terminar
    sincronizado_em TEXT NOT NULL
  );

  CREATE TABLE config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL, alterado_em TEXT NOT NULL, alterado_por TEXT);

  -- Resultado da análise de cada produto (cache; recalculado após as sincronizações).
  CREATE TABLE analises (
    produto_id INTEGER PRIMARY KEY,
    secao_id INTEGER,
    grupo_id INTEGER,
    estoque REAL,
    demanda_diaria REAL,
    vendido_30 REAL,
    vendido_90 REAL,
    valor_90 REAL,
    cobertura_dias REAL,
    giro TEXT NOT NULL,
    situacao TEXT NOT NULL,
    baixo_giro INTEGER NOT NULL,
    precisa_repor INTEGER NOT NULL,
    confianca TEXT NOT NULL,
    tendencia TEXT,
    json TEXT NOT NULL,
    calculado_em TEXT NOT NULL
  );
  CREATE INDEX ix_analises_grupo ON analises(secao_id, grupo_id);

  CREATE TABLE sincronizacao (
    tarefa TEXT PRIMARY KEY,
    inicio TEXT,
    fim TEXT,
    ok INTEGER,
    mensagem TEXT,
    ultimo_sucesso TEXT
  );

  CREATE TABLE sessoes (
    token_hash TEXT PRIMARY KEY,
    usuario_id INTEGER NOT NULL,
    usuario_nome TEXT NOT NULL,
    admin INTEGER NOT NULL,
    criada_em TEXT NOT NULL,
    expira_em TEXT NOT NULL
  );
  `,
  // v2 — Etapa 3 (compras)
  `
  CREATE TABLE fornecedores (
    id INTEGER PRIMARY KEY,
    nome TEXT,
    fantasia TEXT,
    prazo_entrega INTEGER,            -- dias, do cadastro do VF (costuma vir 0 = não informado)
    atualizado_em TEXT NOT NULL
  );

  -- Itens das notas fiscais de entrada (compras efetivadas). Dão o fornecedor de cada produto,
  -- a embalagem em que ele é comprado (itens na unidade) e o último custo.
  CREATE TABLE compras_itens (
    nota_id INTEGER NOT NULL,
    item_id INTEGER NOT NULL,
    produto_id INTEGER NOT NULL,
    fornecedor_id INTEGER,
    data TEXT NOT NULL,
    numero_nota TEXT,
    unidade TEXT,
    itens_unidade REAL,
    quantidade REAL,
    quantidade_total REAL,
    custo_unitario REAL,
    PRIMARY KEY (nota_id, item_id)
  );
  CREATE INDEX ix_compras_produto ON compras_itens(produto_id, data);

  -- Pedidos de compra do VF (para descontar o que já foi pedido e não chegou).
  CREATE TABLE pedidos_itens (
    pedido_id INTEGER NOT NULL,
    item_id INTEGER NOT NULL,
    produto_id INTEGER NOT NULL,
    fornecedor_id INTEGER,
    status TEXT,
    status_item TEXT,
    data_emissao TEXT,
    data_entrega TEXT,
    quantidade_total REAL,
    quantidade_atendida REAL,
    quantidade_cancelada REAL,
    PRIMARY KEY (pedido_id, item_id)
  );
  CREATE INDEX ix_pedidos_produto ON pedidos_itens(produto_id);

  -- Famílias de compra (produtos equivalentes cuja demanda é somada). Ficam só aqui: o VF não é alterado.
  -- origem: VF (família do cadastro), SUGERIDA (automática), MANUAL. status: APROVADA, SUGERIDA, REVISAR, REJEITADA.
  CREATE TABLE familias_compra (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    origem TEXT NOT NULL,
    vf_id INTEGER,
    status TEXT NOT NULL,
    motivo TEXT,
    assinatura TEXT,                  -- ids dos produtos em ordem (para não repetir sugestão rejeitada)
    editada INTEGER NOT NULL DEFAULT 0,
    criada_em TEXT NOT NULL,
    alterada_em TEXT NOT NULL,
    alterada_por TEXT
  );
  CREATE UNIQUE INDEX ux_familias_vf ON familias_compra(vf_id) WHERE vf_id IS NOT NULL;
  CREATE TABLE familia_itens (
    familia_id INTEGER NOT NULL,
    produto_id INTEGER NOT NULL,
    PRIMARY KEY (familia_id, produto_id)
  );
  CREATE INDEX ix_familia_itens_produto ON familia_itens(produto_id);

  -- Parâmetros de compra por fornecedor ou por produto (vazio = usa o padrão).
  CREATE TABLE parametros_compra (
    tipo TEXT NOT NULL,               -- FORNECEDOR ou PRODUTO
    ref_id INTEGER NOT NULL,
    prazo_entrega REAL,
    dias_seguranca REAL,
    cobertura_alvo REAL,
    multiplo REAL,
    minimo REAL,
    alterado_em TEXT NOT NULL,
    alterado_por TEXT,
    PRIMARY KEY (tipo, ref_id)
  );
  `,
];

export function abrirBanco(arquivo) {
  if (arquivo !== ':memory:') fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const db = new DatabaseSync(arquivo);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA synchronous = NORMAL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('CREATE TABLE IF NOT EXISTS versao_esquema (versao INTEGER NOT NULL)');
  const atual = db.prepare('SELECT versao FROM versao_esquema').get()?.versao ?? 0;
  for (let v = atual; v < MIGRACOES.length; v++) {
    transacao(db, () => {
      db.exec(MIGRACOES[v]);
      db.exec('DELETE FROM versao_esquema');
      db.prepare('INSERT INTO versao_esquema (versao) VALUES (?)').run(v + 1);
    });
  }
  return db;
}

/** Executa fn numa transação (BEGIN IMMEDIATE). Desfaz tudo em caso de erro. */
export function transacao(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* já desfeita */ }
    throw e;
  }
}
