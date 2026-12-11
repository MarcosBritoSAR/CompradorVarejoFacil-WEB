# Comprador Fácil — Proposta técnica

Inteligência de estoque e recomendação de compras integrada ao Varejo Fácil (VF).
Escrita em 10/12/2026, antes do código da Etapa 1.

**Projetos usados como referência (somente leitura, nada foi alterado neles):**
- `app-android-consulta-produtos`: diagnóstico da API (`docs/DIAGNOSTICO-API.md`), Swagger (`docs/varejofacil-swagger.yaml`, igual ao enviado no projeto) e o cliente de login/consulta.
- `GESTOR DE ESTOQUE`: servidor Node.js sem dependências com SQLite embutido, leitura do `.env` e conferência de identidade pelo VF (`GET /v1/eumesmo`).

**Teste real da API feito hoje, só com consultas (GET), sem gravar nada:**
- 7.866 produtos, 7.753 códigos de barras, 55.062 saldos (7 locais × produtos).
- 1 loja: CDB SUPERMERCADO.
- 7 seções; os grupos ficam dentro de cada seção; subgrupos quase não são usados.
- 307 famílias de produtos cadastradas no VF.
- Só 1 marca cadastrada.
- 87.120 cupons fiscais desde **13/12/2025**. São cerca de 255 cupons por dia, e um dia completo leva uns 10 s para baixar.

---

## 1. Arquitetura recomendada

```
Celulares e computadores (navegador)
          │  Wi-Fi da loja (https)
          ▼
Servidor Comprador Fácil (PC da loja, Node.js + SQLite)
  ├─ Sincronização periódica com o VF (somente leitura)
  ├─ Banco local: catálogo, saldos, vendas por dia, fotos diárias do estoque,
  │  configurações e, mais tarde, agrupamentos
  ├─ Motor de análise (giro, cobertura, classificação, tendência)
  └─ Interface web responsiva (PWA): Visão geral, Consulta, Setor, Compras, Configurações
          │
          ▼
Varejo Fácil API (https://…varejofacil.com/api)
```

**Por que web + servidor local, e não mais um app Android como os dois anteriores:**

1. **Funciona no computador e no celular.** É um pedido explícito (item 7). Uma página web responsiva atende os dois com o mesmo código.
2. **O histórico de vendas exige um banco próprio.** O VF não tem endpoint de "vendas por produto/período". A única fonte é a lista de cupons fiscais, item a item. O diagnóstico anterior já concluiu que isso é pesado demais para fazer no celular a cada consulta.
   - A solução é o servidor baixar os cupons **uma vez** e consolidar "quantidade vendida por produto por dia".
   - Com isso a consulta individual fica instantânea.
   - As análises por setor e de compras (Etapas 2 e 3) também ficam possíveis, porque precisam das vendas de **todos** os produtos ao mesmo tempo.
3. **Segue o padrão que já funciona na loja:** Node.js ≥ 22.13, sem dependências npm, SQLite embutido (`node:sqlite`), `.env`, porta própria e PC da loja.

**Tecnologias:**
- **Servidor:** Node.js (`node:http`, `node:sqlite`, `fetch`), sem bibliotecas externas.
- **Interface:** HTML + CSS + JavaScript puro (módulos ES), sem etapa de build. Gráficos em SVG desenhados pelo próprio app.
- **Leitor de código de barras:**
  - API nativa `BarcodeDetector` do Chrome no Android, que lê EAN-8, EAN-13 e UPC.
  - Leitor USB ou Bluetooth (funciona como teclado).
  - Digitação manual.
- **HTTPS na rede local:** o navegador só libera a câmera em página segura. O servidor gera um certificado próprio com o OpenSSL, que já vem com o Git para Windows. No primeiro acesso, cada celular aceita o aviso do certificado uma vez.

Porta padrão: **3020**. O Gestor de Estoque usa a 3010, então os dois podem rodar no mesmo PC.

## 2. Aproveitamento dos componentes existentes

| Componente | Origem | Como entra no novo app |
| --- | --- | --- |
| Login no VF (`POST /auth`, `accessToken`, cookie, `/auth/refresh`) | `ferramentas/diagnostico-api.mjs` e `VarejoApi.kt` do app de consulta | Mesmo protocolo em `servidor/src/varejo/cliente.mjs`, mais renovação automática do token, nova tentativa em falha de rede e paginação |
| Conferência de identidade (`GET /v1/eumesmo`) | `servidor/src/varejo.mjs` do Gestor | Mesma lógica para o login dos usuários na interface web |
| Leitura do `.env` e migrações do SQLite | `servidor/src/config.mjs` e `db.mjs` do Gestor | Mesmo padrão |
| Busca de produto: ID = código interno, EAN com variações de zero à esquerda, `descricao=="*TERMO*"`, `/produtos/consulta/{EAN}` | Diagnóstico de 08/12/2026 e `ProdutoRepository.kt` | Mesmas regras. A busca roda no banco local, que tem o catálogo e todos os códigos auxiliares, e consulta o VF se não achar |
| Saldo (`/v1/estoque/saldos`), preços (`/precos`), seção, grupo e fornecedor | Diagnóstico | Mesmos endpoints, buscados em lote (`count=500`) em vez de produto a produto |

**Sobre não duplicar código:** os apps anteriores são Kotlin/Android. Não dá para importar esse código num servidor web. Por isso o novo app tem **um único módulo de integração**, `varejo/`, com a mesma regra dos anteriores, e nenhuma outra parte do código fala com o VF. Os projetos anteriores não foram tocados.

## 3. Endpoints necessários e disponíveis

Todos foram conferidos no Swagger e testados hoje na conta da loja, só com leituras.

| Dado | Endpoint | Observações do teste |
| --- | --- | --- |
| Login | `POST /auth`; `GET /v1/eumesmo` | ✅ |
| Produtos | `GET /v1/produto/produtos?start&count=500` | ✅ 7.866. Aceita `q=dataAlteracao=ge=AAAA-MM-DD` (sincronização só do que mudou). Máximo de 500 por página; o primeiro lote leva cerca de 6 s |
| Códigos de barras | `GET /v1/produto/codigos-auxiliares` | ✅ 7.753, com `fator` (embalagem) |
| Seções / grupos / subgrupos | `/v1/produto/secoes`, `/secoes/{s}/grupos`, `/secoes/{s}/grupos/{g}/subgrupos` | ✅ O `grupoId` do produto é o número do grupo **dentro da seção** |
| Famílias | `GET /v1/produto/familias` | ✅ 307 famílias com `produtosIds` (base para a Etapa 3) |
| Estoque | `GET /v1/estoque/saldos?q=lojaId==1` | ✅ Por local; traz `atualizadoEm`. Existem **saldos negativos** |
| Estoque mín./máx. | `produto.estoqueDoProduto[]` | ✅ Campo existe, mas costuma vir vazio |
| Preços | `GET /v1/produto/precos?q=lojaId==1` | ✅ Em lote: `precoVenda1`, `precoOferta1`, `custoProduto` |
| **Vendas** | `GET /v1/venda/cupons-fiscais?q=lojaId==1;dataVenda==AAAA-MM-DD` | ✅ Histórico desde 13/12/2025. Cada item traz `produtoId`, `quantidadeVenda`, `valorTotal`, `foiVendidoEmOferta` e `tipo` |
| Fornecedor (Etapa 3) | `GET /v1/pessoa/fornecedores/{id}` | Tem `prazoDeEntrega` |
| Pedidos de compra (Etapa 3) | `GET /v1/compra/pedidos` | Para descontar o que já foi pedido e ainda não chegou |
| Notas de entrada (Etapa 3) | `GET /v1/compra/notas-fiscais?q=itens.produtoId==X` | ✅ Já usado no app de consulta |

**Não existem no VF:**
- endpoint de vendas agregadas por produto;
- histórico do saldo de estoque (só o saldo atual);
- movimentação/kardex;
- curva ABC.

`/v1/venda/meta-venda` agrega só por seção ou por dia, sem produto.

## 4. Dados que precisam ser coletados

| Tabela local | Conteúdo | Atualização |
| --- | --- | --- |
| `produtos` | descrição, seção/grupo/subgrupo, unidade, família, marca, fornecedor principal, peso, fora de linha, controla estoque, estoque mín./máx. | Completa na primeira vez; depois só os alterados (`dataAlteracao`), a cada 6 h |
| `codigos` | EAN e outros códigos auxiliares → produto (com fator) | Junto com os produtos |
| `secoes`, `grupos`, `subgrupos`, `familias` | Nomes e hierarquia | A cada 6 h |
| `precos` | Preço de venda, preço de oferta e custo | A cada 6 h, e ao abrir a ficha |
| `saldos` | Saldo atual por local | A cada 15 min, e ao abrir a ficha (saldo "ao vivo") |
| `estoque_diario` | **Foto diária** do saldo vendável de cada produto (mínimo e último saldo do dia) | A cada sincronização de saldo. Constrói o histórico de rupturas que o VF não guarda |
| `vendas_diarias` | Por produto e dia: quantidade, valor, quantidade em oferta, número de cupons | Hoje e ontem a cada 15 min; carga inicial de 365 dias para trás, em segundo plano |
| `vendas_dias` | Quais dias já foram baixados por completo | Controle da sincronização |
| `config` | Parâmetros das análises | Tela de Configurações |
| `analises` | Resultado da análise de todos os produtos (cache) | Recalculado depois de cada sincronização de vendas ou saldo |

**Regras de consolidação das vendas, conferidas nos cupons de 09/12/2026:**
- Cupom com `cancelada = true` é ignorado (foram 5 no dia).
- Item com `tipo = "2"` é item cancelado (bate com `qtdItensCancelados`) e é ignorado.
- `quantidadeVenda` vem fracionada nos itens de balança (kg). Fica como veio.
- `foiVendidoEmOferta` separa a venda em oferta.

**Estoque vendável:** por padrão é o local **1 GERAL**. Avarias, vencidos, almoxarifado e outros não são estoque à venda. Os locais que contam são configuráveis.

## 5. Fórmulas e critérios de análise

Todas as janelas terminam **ontem**, o último dia completo. O dia de hoje aparece à parte ("vendido hoje").

**Janelas.** Para J = 7, 15, 30, 60 e 90 dias:
- `vendido_J` = soma das vendas.
- `dias_validos_J` = dias da janela que estão dentro do histórico baixado, **menos** os dias sem estoque conhecidos (foto diária com saldo ≤ 0 o dia todo), **menos** os buracos de ruptura detectados (abaixo).
- `media_J` = `vendido_J` ÷ `dias_validos_J`.

**Médias apresentadas:**
- diária = demanda estimada (abaixo);
- semanal = diária × 7;
- mensal = diária × 30.

**Demanda diária estimada (base da previsão):**
- É a média ponderada de `media_30` (peso 50%), `media_60` (30%) e `media_90` (20%).
- Só entram janelas com pelo menos metade dos dias válidos; os pesos se redistribuem entre as que sobrarem.
- Os pesos são configuráveis.
- Os últimos 30 dias pesam mais. Isso dá reação à tendência sem deixar uma semana atípica dominar o resultado.

**Tendência:**
- `razão` = `media_30` ÷ `media_90`, ou ÷ `media_60` se não houver 90 dias.
- Classificação:
  - **crescendo** se razão ≥ 1,20;
  - **em queda** se razão ≤ 0,80;
  - **estável** entre os dois.
  - Os limites são configuráveis.
- Só é calculada com pelo menos 8 dias com venda em 90 dias. Caso contrário: "histórico insuficiente para tendência".

**Cobertura (previsão de esgotamento):**
- `cobertura_dias` = estoque vendável ÷ demanda diária; em meses = dias ÷ 30.
- Sem divisão por zero:
  - demanda = 0 → "sem vendas suficientes para prever";
  - estoque ≤ 0 → "sem estoque";
  - estoque negativo → aviso de saldo inconsistente no VF.
- O texto sempre deixa claro que é uma **estimativa pelo histórico**.
- A data prevista de esgotamento também é mostrada.

**Confiabilidade da previsão:**

| Nível | Critério |
| --- | --- |
| Alta | ≥ 60 dias de histórico válido e ≥ 20 dias com venda |
| Média | ≥ 30 dias válidos e ≥ 8 dias com venda |
| Baixa | Abaixo disso |
| Insuficiente | Nenhuma venda em 90 dias |

**Irregularidade:**
- Coeficiente de variação das vendas diárias (90 dias) e % de dias com venda.
- "Venda irregular" se o CV for ≥ 1,5.
- "Venda esporádica" se houver venda em menos de 20% dos dias.

**Promoção:**
- % da quantidade dos últimos 30 dias vendida em oferta.
- Acima de 40% (configurável) aparece "vendas influenciadas por oferta", com a média **sem** as vendas em oferta ao lado.
- Por padrão a demanda inclui as vendas em oferta. Configurações permite reduzir o peso delas.

**Classificação do giro (configurável):**
- Pela demanda diária, **comparada com os produtos do mesmo grupo** (percentil entre os que venderam).
- Faixas:
  - **Muito alto:** 10% mais vendidos do grupo;
  - **Alto:** até 30%;
  - **Moderado:** até 60%;
  - **Baixo:** até 85%;
  - **Muito baixo:** o restante.
- **Sem vendas no período:** nada vendido em 90 dias.
- Grupo com menos de 5 produtos vendendo → a comparação passa para a seção.
- Se ainda assim faltarem produtos, valem limites absolutos em unidades por dia: ≥ 5; ≥ 2; ≥ 0,5; ≥ 0,1; > 0. Configuráveis.

**Indicadores de situação** (configuráveis; por padrão, prazo de reposição de 7 dias):

| Situação | Regra |
| --- | --- |
| Sem estoque | Estoque ≤ 0 e o produto tem demanda |
| Possível ruptura | Cobertura < prazo de reposição + dias de segurança. Também: estoque abaixo do mínimo do VF |
| Atenção | Cobertura < 15 dias |
| Estoque saudável | Entre 15 e 90 dias |
| Estoque excessivo | Cobertura > 90 dias, ou acima do máximo do VF |
| Baixo giro | Etiqueta extra para giro baixo, muito baixo ou sem vendas com estoque positivo |

## 6. Estrutura dos módulos

```
CompradorFacil/
├── README.md                    Instalação e uso
├── docs/PROPOSTA-TECNICA.md     Este documento
└── servidor/
    ├── iniciar-servidor.bat     Duplo clique para iniciar (cria o .env na 1ª vez)
    ├── gerar-certificado.bat    Certificado HTTPS para a câmera nos celulares
    ├── .env.exemplo
    ├── src/
    │   ├── servidor.mjs         Início
    │   ├── config.mjs, db.mjs   Configuração e banco (migrações)
    │   ├── varejo/              ÚNICO ponto de integração com o VF
    │   │   ├── cliente.mjs      login, refresh, paginação, tentativas
    │   │   └── identidade.mjs   login dos usuários (/auth + /v1/eumesmo)
    │   ├── sincronizacao/       catálogo, saldos, vendas (cupons → vendas_diarias), agenda
    │   ├── analise/             funções puras e testadas
    │   │   ├── giro.mjs         janelas, demanda, tendência, cobertura, confiabilidade
    │   │   ├── classificacao.mjs  giro relativo e situação
    │   │   └── motor.mjs        análise de 1 produto e de todos (cache)
    │   ├── modulos/             um arquivo de rotas por funcionalidade
    │   │   ├── produto.mjs      Etapa 1: busca e análise individual
    │   │   ├── visao-geral.mjs  indicadores gerais
    │   │   ├── setor.mjs        Etapa 2
    │   │   └── compras.mjs      Etapa 3
    │   └── http.mjs             servidor web, sessões, rotas
    ├── web/                     interface (HTML/CSS/JS, sem build)
    └── test/                    node --test
```

Cada módulo de tela usa só a análise (`analise/`) e o banco. Isso permite evoluir Setor e Compras sem mexer na Consulta.

## 7. Estratégia para agrupamento de produtos semelhantes (Etapa 3)

O princípio é **não consolidar sem segurança**. Toda família sugerida automaticamente nasce como "sugerida" e só entra no cálculo depois de aprovada. A exceção são as famílias que já existem no VF, que já foram montadas por alguém da loja.

1. **Ponto de partida: as 307 famílias do VF.** Entram como aprovadas, mas passam por uma checagem de tamanho: se os itens tiverem pesos ou volumes diferentes, a família é marcada para revisão.
2. **Sugestão automática**, só dentro do **mesmo grupo e subgrupo** do VF:
   - A descrição é normalizada: maiúsculas, sem acentos, abreviações comuns expandidas ("PTO" → "PEITO", "REFRIG" → "REFRIGERANTE").
   - A **apresentação** é extraída por expressão regular: número + unidade (`5KG`, `500G`, `1L`, `350ML`, `C/12`, `CX 12`, `UN`). Tudo é convertido para g/ml/unidades e comparado com `pesoLiquido` do cadastro quando houver.
   - A **marca** é removida: o cadastro de marcas está vazio, então a marca é inferida como a palavra que distingue produtos com o restante igual dentro do grupo.
   - Similaridade do "núcleo" da descrição (o que sobra sem marca e sem apresentação), por coeficiente de Jaccard dos termos ou trigramas.
   - **Regras de bloqueio:**
     - apresentação diferente (1 kg × 500 g) → nunca agrupa;
     - unidade de venda diferente (KG × UN) → nunca agrupa;
     - grupo diferente → nunca agrupa;
     - similaridade abaixo de 0,8 → não sugere.
3. **Tela de revisão:** cada sugestão mostra os itens, a apresentação detectada e as vendas. O usuário aprova, remove itens, junta, separa ou cria manualmente. Tudo fica no banco local, e o VF não é alterado.
4. **No cálculo:**
   - a demanda da família é a soma das vendas dos SKUs, e o estoque da família é a soma dos estoques;
   - a recomendação mostra a família e cada SKU;
   - **falta de um SKU** costuma transferir venda para outro da família. Por isso a ruptura é avaliada no nível da família.

## 8. Limitações técnicas identificadas (e riscos de resultado incorreto)

| Ponto | Risco | Tratamento |
| --- | --- | --- |
| **Sem endpoint de vendas por produto** | A consulta ao vivo seria lenta | Banco local com vendas por dia. A carga inicial de 1 ano leva cerca de 1 h, em segundo plano. As janelas que ainda não foram baixadas aparecem como "histórico parcial" |
| **Histórico só desde 13/12/2025** | Sazonalidade anual impossível neste primeiro ano | A comparação com o mesmo período do ano anterior só fica disponível a partir de dez/2026 → 2027. As janelas de até 90 dias já são confiáveis |
| **Produto sem histórico** (novo ou sem venda) | Divisão por zero, previsão "infinita" | Nunca divide por zero. Mostra "sem histórico suficiente" e a confiabilidade "insuficiente". Produto cadastrado há menos de 30 dias recebe o aviso "produto novo" |
| **Vendas interrompidas por falta de mercadoria** | A média cai e o sistema conclui "giro baixo" e recomenda comprar menos. É o erro mais perigoso | (1) A partir de agora, a foto diária do estoque exclui da média os dias com saldo ≤ 0 o dia todo. (2) Para o passado, que o VF não guarda, há detecção de **buracos**: um produto que vende na maioria dos dias e fica ≥ 7 dias seguidos sem vender (e ≥ 4× o intervalo normal) é marcado como "provável falta de mercadoria". Esses dias saem da média e o motivo aparece na tela. A detecção é heurística e pode ser desligada em Configurações |
| **Estoque desatualizado ou negativo** | Cobertura errada | Saldo ao vivo ao abrir a ficha, com a hora da última atualização. Saldo negativo vira "saldo inconsistente no VF: conferir" e não gera previsão |
| **Promoções** | Pico de demanda que não se repete | % vendido em oferta, média sem oferta, peso configurável |
| **Vendas irregulares / esporádicas** | Média enganosa | Coeficiente de variação, % de dias com venda e confiabilidade baixa, com aviso |
| **Itens de balança (kg)** | Quantidades fracionadas | Mantidas em kg; a unidade aparece sempre ao lado |
| **Venda em embalagem** (código de caixa com fator) | Na venda, `quantidadeVenda` já vem na unidade do produto | Conferido no item: o cupom traz o código lido e a quantidade na unidade do produto. A ser confirmado com um caso real de caixa |
| **Estoque mín./máx., prazo de entrega, estoque de segurança, múltiplo de compra** | Quase sempre vazios no cadastro | Usados quando existirem; senão vêm das Configurações (globais e, na Etapa 3, por fornecedor/produto). Nunca inventados |
| **Devoluções e trocas** | Não abatem a venda | O cupom de devolução não está no Swagger de forma clara. Impacto pequeno; documentado |
| **Agrupamentos indevidos** | Somar 1 kg com 500 g, ou marcas que não se substituem | Regras de bloqueio, sugestão só com aprovação e tela de revisão (§7) |
| **Câmera no navegador** | Exige HTTPS; `BarcodeDetector` existe no Chrome Android, mas não no iPhone (Safari) nem no Firefox | Certificado local; digitação e leitor USB/Bluetooth sempre disponíveis |
| **Uso da API** | Carga inicial pesada (cerca de 2,7 MB por dia de cupons) | Paginação de 500, no máximo 2 dias em paralelo, pausa entre chamadas, carga inicial em segundo plano. Depois disso, poucas chamadas a cada 15 min |
| **Credencial de sincronização** | — | Conta do VF **somente leitura** no `.env` do servidor, nunca no código. Os usuários entram com o próprio login do VF |

## 9. Plano de desenvolvimento por etapas

**Etapa 1 — Análise individual e giro** (implementada agora):
- Servidor, banco e sincronização: catálogo, códigos, saldos com foto diária, preços e vendas, com carga inicial de 365 dias.
- Login com o usuário do VF.
- Consulta por descrição, código interno ou código de barras, mais câmera.
- Ficha completa:
  - dados do produto;
  - vendido em 7, 15, 30, 60 e 90 dias e hoje;
  - médias diária, semanal e mensal;
  - tendência;
  - cobertura em dias e meses, com data prevista;
  - confiabilidade;
  - classificação do giro;
  - indicadores de situação;
  - alertas (ruptura no histórico, oferta, irregularidade);
  - gráficos de vendas por semana e de comparação das médias das janelas.
- Visão geral com os indicadores gerais (total analisado, baixo giro, excesso, possível ruptura, precisa de reposição) e o estado da sincronização.
- Configurações dos parâmetros.
- Testes automáticos das fórmulas.

**Etapa 2 — Análise coletiva:**
- Escolha de seção, grupo ou subgrupo.
- Ranking por quantidade, média diária, média mensal e valor.
- Relatório de baixo giro, só com estoque positivo, ordenável do menor para o maior giro.
- Estoque excessivo, filtros e exportação para CSV.
- Usa o cache `analises`, então não precisa de chamadas novas à API.

**Etapa 3 — Inteligência de compras:**
- Famílias: importação das famílias do VF, sugestões automáticas e tela de revisão.
- Parâmetros por fornecedor e produto: prazo de entrega, segurança, múltiplo e mínimo de compra.
- Descontar pedidos de compra em aberto (`/v1/compra/pedidos`).
- Fórmula:
  - `necessidade = demanda diária × (cobertura alvo + prazo de entrega) + estoque de segurança − estoque disponível − pedidos em aberto`;
  - nunca negativa;
  - arredondada para cima no múltiplo da embalagem;
  - respeita a quantidade mínima.
- Relatório por setor, com família e SKUs, ajuste manual e exportação.

Cada etapa funciona sozinha: a Etapa 1 já entrega valor sem as seguintes.
