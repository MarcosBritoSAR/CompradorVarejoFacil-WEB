// Módulos das Etapas 2 e 3 (ainda não implementados).
import { ICONES } from '../util.js';

const TEXTOS = {
  setor: {
    titulo: 'Análise por setor',
    etapa: 'Etapa 2',
    itens: ['Escolha de seção, grupo ou subgrupo', 'Ranking dos mais vendidos (quantidade, média diária, mensal e valor)', 'Relatório de baixo giro, só com estoque positivo', 'Estoque excessivo, filtros e ordenação'],
    icone: ICONES.setor,
  },
  compras: {
    titulo: 'Recomendação de compras',
    etapa: 'Etapa 3',
    itens: ['Agrupamento de produtos equivalentes (com revisão e aprovação)', 'Demanda consolidada da família e situação de cada SKU', 'Quantidade recomendada com prazo, segurança, embalagem e mínimo de compra', 'Relatório de compras por setor, com ajuste manual'],
    icone: ICONES.compras,
  },
};

export function telaEmBreve(el, qual) {
  const t = TEXTOS[qual];
  el.innerHTML = `<div class="painel em-breve">
    <div class="icone">${t.icone.replace('<svg', '<svg width="28" height="28"')}</div>
    <h1>${t.titulo}</h1>
    <p class="sub" style="margin:4px 0 8px">Disponível na ${t.etapa}. Os dados que ela usa já estão sendo coletados e analisados.</p>
    <ul>${t.itens.map((i) => `<li>${i}</li>`).join('')}</ul>
  </div>`;
}
