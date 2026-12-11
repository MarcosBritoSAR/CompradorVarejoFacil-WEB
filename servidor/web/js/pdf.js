// Gerador de PDF simples, sem bibliotecas: texto (Helvetica), linhas e retângulos, várias páginas.
// Usa as fontes padrão do PDF (não embute nada), com codificação WinAnsi: cobre todos os acentos do português.
// Coordenadas em pontos (1 pt = 1/72 pol.), com origem no canto SUPERIOR esquerdo.

// Larguras da Helvetica e Helvetica-Bold (milésimos do tamanho da fonte), caracteres 32 a 126.
const LARG_N = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const LARG_B = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

const TROCAS = { '–': '-', '—': '-', '‘': "'", '’': "'", '“': '"', '”': '"', '…': '...', '•': '-', '→': '->', '▲': '', '▼': '', ' ': ' ', ' ': ' ' };

/** Deixa o texto só com caracteres que a fonte padrão tem (Latin-1). */
function limpar(s) {
  let r = '';
  for (const c of String(s ?? '')) {
    if (TROCAS[c] !== undefined) { r += TROCAS[c]; continue; }
    const k = c.charCodeAt(0);
    if (k >= 32 && k <= 126) r += c;
    else if (k >= 160 && k <= 255) r += c;
    else { const base = c.normalize('NFD').replace(/[̀-ͯ]/g, ''); r += /^[\x20-\x7e]+$/.test(base) ? base : '?'; }
  }
  return r;
}

function larguraCaractere(c, negrito) {
  const k = c.charCodeAt(0);
  const t = negrito ? LARG_B : LARG_N;
  if (k >= 32 && k <= 126) return t[k - 32];
  const base = c.normalize('NFD')[0];
  const kb = base.charCodeAt(0);
  return kb >= 32 && kb <= 126 ? t[kb - 32] : 556;
}

const escapar = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const n2 = (x) => (Math.round(x * 100) / 100).toString();
function corPdf(c) {
  const h = c.replace('#', '');
  return [0, 2, 4].map((i) => n2(parseInt(h.slice(i, i + 2), 16) / 255)).join(' ');
}

export class Pdf {
  constructor({ paisagem = false } = {}) {
    this.W = paisagem ? 842 : 595;
    this.H = paisagem ? 595 : 842;
    this.paginas = [];
    this.novaPagina();
  }

  novaPagina() { this.atual = []; this.paginas.push(this.atual); }

  largura(texto, tam = 9, negrito = false) {
    let w = 0;
    for (const c of limpar(texto)) w += larguraCaractere(c, negrito);
    return (w * tam) / 1000;
  }

  /** Corta o texto com "..." para caber na largura. */
  cortar(texto, max, tam = 9, negrito = false) {
    let t = limpar(texto);
    if (this.largura(t, tam, negrito) <= max) return t;
    while (t.length && this.largura(t + '...', tam, negrito) > max) t = t.slice(0, -1);
    return t.trimEnd() + '...';
  }

  /** Quebra o texto em linhas que cabem na largura. */
  quebrar(texto, max, tam = 9, negrito = false) {
    const linhas = [];
    let linha = '';
    for (const p of limpar(texto).split(/\s+/).filter(Boolean)) {
      const tenta = linha ? `${linha} ${p}` : p;
      if (this.largura(tenta, tam, negrito) <= max || !linha) linha = tenta;
      else { linhas.push(linha); linha = p; }
    }
    if (linha) linhas.push(linha);
    return linhas.map((l) => this.cortar(l, max, tam, negrito));
  }

  texto(x, y, texto, { tam = 9, negrito = false, alinhar = 'esq', cor = '#1f2933', pagina } = {}) {
    const t = limpar(texto);
    const w = this.largura(t, tam, negrito);
    const x0 = alinhar === 'dir' ? x - w : alinhar === 'centro' ? x - w / 2 : x;
    (pagina || this.atual).push(`BT ${corPdf(cor)} rg /${negrito ? 'F2' : 'F1'} ${tam} Tf ${n2(x0)} ${n2(this.H - y - tam * 0.8)} Td (${escapar(t)}) Tj ET`);
  }

  linha(x1, y1, x2, y2, { cor = '#cbd2d9', esp = 0.5 } = {}) {
    this.atual.push(`${corPdf(cor)} RG ${esp} w ${n2(x1)} ${n2(this.H - y1)} m ${n2(x2)} ${n2(this.H - y2)} l S`);
  }

  retangulo(x, y, w, h, { preenchimento = '#f0f4f8' } = {}) {
    this.atual.push(`${corPdf(preenchimento)} rg ${n2(x)} ${n2(this.H - y - h)} ${n2(w)} ${n2(h)} re f`);
  }

  /** Monta o arquivo. */
  gerar() {
    const objs = [];
    const add = (s) => { objs.push(s); return objs.length; };
    add('<< /Type /Catalog /Pages 2 0 R >>');
    add(''); // páginas: preenchido no fim
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const kids = [];
    for (const p of this.paginas) {
      const conteudo = p.join('\n');
      const c = add(`<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.W} ${this.H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${c} 0 R >>`));
    }
    objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
    const pos = [];
    objs.forEach((o, i) => { pos.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${pos.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return new Blob([bytes], { type: 'application/pdf' });
  }
}

/**
 * Relatório em tabela, com quebra de página automática, cabeçalho da tabela repetido e "Página x de y".
 * colunas: [{ titulo, larg (proporção), alinhar: 'esq'|'dir'|'centro' }]
 * blocos: [{ titulo?, subtitulo?, linhas: [[...]], total?: [...], novaPagina?: bool }]
 * topo(pdf, y) desenha o cabeçalho da primeira página de cada bloco e devolve o novo y.
 */
export function relatorioPdf({ paisagem = false, titulo, info = [], colunas, blocos, rodape = '', obs = '' }) {
  const pdf = new Pdf({ paisagem });
  const M = 36;
  const L = pdf.W - 2 * M;
  const soma = colunas.reduce((a, c) => a + c.larg, 0);
  const cols = []; let x = M;
  for (const c of colunas) { const w = (c.larg / soma) * L; cols.push({ ...c, x, w }); x += w; }
  const TAM = 8.5, ALT = 15, BASE = pdf.H - 40;
  let y = 0;

  const cabecalhoPagina = (bloco, primeira) => {
    y = M;
    if (primeira) {
      pdf.texto(M, y, titulo, { tam: 15, negrito: true });
      y += 20;
      for (const t of info.filter(Boolean)) { pdf.texto(M, y, t, { tam: 9, cor: '#52606d' }); y += 12; }
      if (bloco?.titulo) { y += 4; pdf.texto(M, y, bloco.titulo, { tam: 12, negrito: true }); y += 15; }
      for (const t of bloco?.subtitulo || []) { pdf.texto(M, y, t, { tam: 9, cor: '#52606d' }); y += 12; }
      y += 6;
    } else {
      pdf.texto(M, y, `${titulo}${bloco?.titulo ? ` - ${bloco.titulo}` : ''} (continuação)`, { tam: 9, negrito: true, cor: '#52606d' });
      y += 16;
    }
    pdf.retangulo(M, y, L, ALT + 2, { preenchimento: '#e4e7eb' });
    for (const c of cols) pdf.texto(posX(c), y + 4, pdf.cortar(c.titulo, c.w - 6, TAM, true), { tam: TAM, negrito: true, alinhar: c.alinhar || 'esq' });
    y += ALT + 2;
  };
  const posX = (c) => (c.alinhar === 'dir' ? c.x + c.w - 3 : c.alinhar === 'centro' ? c.x + c.w / 2 : c.x + 3);
  const linhaTabela = (valores, { negrito = false, fundo = null } = {}) => {
    if (fundo) pdf.retangulo(M, y, L, ALT, { preenchimento: fundo });
    cols.forEach((c, i) => pdf.texto(posX(c), y + 3.5, pdf.cortar(valores[i] ?? '', c.w - 6, TAM, negrito), { tam: TAM, negrito, alinhar: c.alinhar || 'esq' }));
    y += ALT;
    pdf.linha(M, y, M + L, y, { cor: '#e4e7eb' });
  };

  blocos.forEach((b, bi) => {
    if (bi > 0) { if (b.novaPagina !== false) pdf.novaPagina(); }
    cabecalhoPagina(b, true);
    b.linhas.forEach((l, i) => {
      if (y + ALT > BASE) { pdf.novaPagina(); cabecalhoPagina(b, false); }
      linhaTabela(l, { fundo: i % 2 ? '#f7f9fb' : null });
    });
    if (b.total) {
      if (y + ALT > BASE) { pdf.novaPagina(); cabecalhoPagina(b, false); }
      linhaTabela(b.total, { negrito: true, fundo: '#e4e7eb' });
    }
    const textoFinal = [b.obs, obs].filter(Boolean).join('\n');
    if (textoFinal) {
      const linhas = textoFinal.split('\n').flatMap((t) => pdf.quebrar(t, L, 9));
      if (y + 14 + linhas.length * 12 > BASE) { pdf.novaPagina(); y = M; }
      y += 14;
      for (const t of linhas) { pdf.texto(M, y, t, { tam: 9 }); y += 12; }
    }
  });

  const total = pdf.paginas.length;
  pdf.paginas.forEach((p, i) => {
    pdf.atual = p;
    pdf.linha(M, pdf.H - 30, pdf.W - M, pdf.H - 30, { cor: '#cbd2d9' });
    if (rodape) pdf.texto(M, pdf.H - 26, rodape, { tam: 7.5, cor: '#7b8794' });
    pdf.texto(pdf.W - M, pdf.H - 26, `Página ${i + 1} de ${total}`, { tam: 7.5, cor: '#7b8794', alinhar: 'dir' });
  });
  return pdf.gerar();
}

/** Entrega o arquivo: no celular abre o "Compartilhar" (WhatsApp, e-mail...); no computador, baixa. */
export async function entregarArquivo(blob, nome) {
  const arquivo = new File([blob], nome, { type: blob.type });
  const toque = matchMedia('(pointer: coarse)').matches;
  if (toque && navigator.canShare?.({ files: [arquivo] })) {
    try { await navigator.share({ files: [arquivo], title: nome }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

/** Nome de arquivo sem acentos nem símbolos. */
export const nomeArquivo = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 50);
