// Cópia segura do banco (histórico de vendas, fotos diárias do estoque, configurações).
// Pode rodar COM O SERVIDOR LIGADO: usa "VACUUM INTO", que gera uma cópia consistente
// num arquivo único, sem interromper a sincronização.
// Uso: node src/copiar-banco.mjs [arquivo de destino]
//      (padrão: dados/copias/comprador-AAAA-MM-DD-HHMM.db)
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { carregarConfig } from './config.mjs';

const config = carregarConfig();
if (!fs.existsSync(config.arquivoBanco)) {
  console.error(`Banco não encontrado: ${config.arquivoBanco}`);
  process.exit(1);
}
const carimbo = new Date().toISOString().slice(0, 16).replace('T', '-').replace(':', '');
const destino = path.resolve(process.argv[2] || path.join(config.pastaDados, 'copias', `comprador-${carimbo}.db`));
if (fs.existsSync(destino)) {
  console.error(`O arquivo de destino já existe: ${destino}`);
  process.exit(1);
}
fs.mkdirSync(path.dirname(destino), { recursive: true });

const db = new DatabaseSync(config.arquivoBanco, { readOnly: true });
db.exec('PRAGMA busy_timeout = 30000');
const t0 = Date.now();
db.prepare('VACUUM INTO ?').run(destino);
db.close();

// Confere a cópia
const copia = new DatabaseSync(destino, { readOnly: true });
const ok = copia.prepare('PRAGMA integrity_check').get();
const dias = copia.prepare('SELECT COUNT(*) AS n, MIN(data) AS de, MAX(data) AS ate FROM vendas_dias WHERE completo = 1').get();
const produtos = copia.prepare('SELECT COUNT(*) AS n FROM produtos').get().n;
const fotos = copia.prepare('SELECT COUNT(DISTINCT data) AS n FROM estoque_diario').get().n;
copia.close();

const mb = (fs.statSync(destino).size / 1048576).toFixed(1);
console.log(`Cópia criada em ${((Date.now() - t0) / 1000).toFixed(1)} s: ${destino} (${mb} MB)`);
console.log(`Integridade: ${Object.values(ok)[0]}`);
console.log(`Conteúdo: ${produtos} produtos, ${dias.n} dias de vendas (${dias.de || '—'} a ${dias.ate || '—'}), ${fotos} dia(s) de foto do estoque.`);
console.log('Para usar no outro computador: renomeie para comprador.db e coloque em servidor\\dados\\ (com o servidor de lá desligado).');
