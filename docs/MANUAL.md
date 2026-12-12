# Manual do Comprador Fácil

Versão 0.2 · dezembro de 2026

O Comprador Fácil lê os dados do Varejo Fácil (VF) e mostra:

- quais produtos estão vendendo bem ou mal;
- quando o estoque de cada produto deve acabar;
- quanto comprar de cada produto e de qual fornecedor.

O app **só lê** o Varejo Fácil. Ele não altera produto, preço, estoque nem pedido lá dentro.

---

## 1. Como os dados chegam

O servidor da loja baixa os dados do VF sozinho, de tempos em tempos:

| O quê | De quanto em quanto tempo |
| --- | --- |
| Estoque (saldo) | a cada 15 minutos |
| Vendas (cupons do dia) | a cada 15 minutos |
| Cadastro (produtos, preços, seções, famílias) | a cada 6 horas |
| Fornecedores, notas de entrada e pedidos de compra | a cada 6 horas (uma vez por dia baixa os 180 dias inteiros) |

- **Foto diária do estoque:** o VF não guarda o estoque de dias passados. Por isso, todo dia o app tira uma "foto" do saldo e guarda. É com essa foto que ele sabe, mais tarde, em quais dias o produto ficou zerado.
- **Locais de estoque:** só conta o estoque dos locais vendáveis. O padrão é o local 1 (GERAL). Avarias, vencidos e outros locais ficam de fora.
- **Seções ignoradas:** a seção 3 (APROPRIAÇÕES, almoxarifado) não aparece em nenhuma tela. Os dados continuam guardados no banco do app.

---

## 2. As telas

### 2.1 Visão geral

Mostra um resumo da loja inteira.

| Indicador | O que conta |
| --- | --- |
| **Produtos analisados** | Produtos que venderam nos últimos 90 dias ou que têm estoque |
| **Possível ruptura** | Produtos sem estoque ou que acabam antes da reposição chegar (ver §4) |
| **Precisam de reposição** | Produtos que vendem e estão "Sem estoque", em "Possível ruptura" ou em "Necessidade de atenção" |
| **Estoque excessivo** | Produtos com mais estoque do que o limite de dias (padrão: 90 dias) |
| **Baixo giro** | Produtos com estoque e giro baixo, muito baixo ou sem vendas |

Embaixo dos indicadores tem a **Distribuição do giro**, com quantos produtos estão em cada faixa de giro. Também aparece o andamento da sincronização com o VF.

### 2.2 Consulta

Para pesquisar um produto:

- pela **descrição**: dá para digitar só partes, como "arroz painho 5";
- pelo **código interno**;
- pelo **código de barras**: digitado, lido pelo leitor ou lido pela câmera do celular.

Se o código de barras não estiver no banco do app, ele procura direto no VF.

### 2.3 Ficha do produto

Ao abrir um produto, o app atualiza o estoque e o preço direto no VF, com limite de 8 segundos. Se o VF não responder a tempo, a ficha usa o último saldo baixado e avisa.

A ficha mostra:

- **Selos:** situação do estoque, giro, baixo giro e tendência.
- **Previsão de esgotamento:** em quantos dias e em que data o estoque deve acabar (§3.6).
- **Estoque:** saldo por local, com os locais vendáveis marcados.
- **Confiabilidade:** quanto dá para confiar na previsão (§3.7).
- **Classificação, tendência e regularidade**, cada uma com o motivo.
- **Comparação das médias diárias** dos períodos de 7, 15, 30, 60 e 90 dias.
- **Gráfico semanal das vendas**, com as semanas em oferta e as semanas com falta.
- **Avisos** (§5).

### 2.4 Setor (análise por seção, grupo e subgrupo)

1. Escolha a seção, o grupo e o subgrupo, e o período (7, 15, 30, 60 ou 90 dias).
2. Os indicadores mostram:
   - quantos produtos o setor tem;
   - o valor vendido no período;
   - o valor do estoque, pelo custo;
   - quantos produtos estão em possível ruptura;
   - quantos estão em baixo giro e o valor parado neles.
3. A **Comparação** mostra cada parte do nível de baixo. Para uma seção, por exemplo, mostra os grupos dela. Para cada parte aparecem o valor vendido, a participação, a ruptura, o baixo giro, o excesso e o estoque. Toque numa linha para descer de nível.
4. **Abas:**

| Aba | Quais produtos entram |
| --- | --- |
| **Mais vendidos** | Todos, do que mais vendeu para o que menos vendeu, com a **curva ABC** |
| **Baixo giro** | Só os que têm estoque e giro baixo, muito baixo ou sem vendas |
| **Excesso** | Os com estoque excessivo, ou parados com estoque |
| **Ruptura** | Os que vendem e estão sem estoque ou em possível ruptura |
| **Todos** | Todos os produtos do setor que venderam em 90 dias ou têm estoque |

5. Toque no título de uma coluna para ordenar a lista.
6. **Exportar (Excel)** baixa a lista completa em CSV. **Exportar (PDF)** gera a lista em folha deitada, com até 500 produtos.

**Curva ABC**, calculada pelo valor vendido no período:
- **A:** os produtos que, somados, fazem os primeiros 80% do faturamento do setor;
- **B:** os que levam a soma de 80% até 95%;
- **C:** o resto.

**Média/mês** = média diária × 30.

### 2.5 Compras

O menu Compras tem três abas.

#### Recomendação

- Mostra **quanto comprar** de cada produto (fórmula em §3.8).
- **Filtros:**
  - fornecedor, que você pode pesquisar pelo nome;
  - produto;
  - seção e grupo;
  - "só o que precisa comprar" ou "tudo que vende".
- **Indicadores:**
  - itens a comprar;
  - valor estimado, pelo custo do VF;
  - urgentes, que acabam antes de a compra chegar;
  - quantos fornecedores têm itens sugeridos.
- **Por fornecedor:** o valor sugerido para cada fornecedor. Toque num deles para filtrar.
- **Cartões:**
  - um cartão por produto, ou por família de produtos (§3.9);
  - o selo de urgência é **Urgente**, **Comprar logo** ou **Repor**;
  - o cartão mostra a venda por dia, o estoque, quanto tempo o estoque dura e a sugestão de compra.
- **Ajuste manual:** mude o número no campo de quantidade. O campo fica amarelo. O ajuste fica guardado **neste aparelho** e vai para o Excel e para o PDF. O botão "Desfazer ajustes" apaga todos os ajustes.
- **parâmetros:** é o link em cada produto. Nele você define o prazo, a segurança, a cobertura, o múltiplo e a compra mínima só daquele produto.
- **Exportar (Excel):** baixa a lista completa, com os dados internos da loja.
- **Pedido (PDF):** é o pedido para mandar ao fornecedor.
  - Leva o código de barras, o produto, a embalagem, a quantidade de embalagens e a quantidade em unidades.
  - Custo e total só aparecem se você marcar a opção.
  - Você pode colocar o nome da loja e uma observação.
  - No celular, abre o "Compartilhar", para mandar pelo WhatsApp ou e-mail.
  - Sem fornecedor escolhido, sai um pedido por fornecedor, cada um numa página.

#### Famílias

Uma família junta produtos equivalentes, como o mesmo produto e tamanho de outra marca ou sabor. Veja como funcionam em §3.9.

| Situação | O que significa |
| --- | --- |
| **Sugeridas** | Grupos que o app montou sozinho. Só entram no cálculo depois de aprovados |
| **Para revisar** | Famílias do VF com algum problema, como tamanhos diferentes. Precisam de uma decisão sua |
| **Aprovadas** | Entram no cálculo da compra |
| **Rejeitadas** | Não entram no cálculo e não são sugeridas de novo |

Em cada família você pode **aprovar**, **rejeitar**, **renomear**, **tirar** um produto ou **adicionar** outro. Também dá para criar uma **nova família** do zero. "Refazer sugestões" monta as sugestões de novo, sem desfazer o que você já decidiu.

#### Fornecedores

Lista os fornecedores que têm notas de entrada nos últimos 180 dias. Para cada um você pode definir:

- o **prazo de entrega**;
- os **dias de segurança**;
- a **cobertura alvo**.

O que ficar em branco usa o padrão de Configurações.

### 2.6 Configurações

- Todos os parâmetros das fórmulas (§6). Só o administrador altera.
- O endereço de **acesso pela internet**.
- O andamento de cada sincronização, com um botão para pedir uma sincronização agora.

---

## 3. Fórmulas

### 3.1 Dias que contam na média

Para calcular a média de vendas, o app olha os últimos 90 dias. Alguns dias **ficam fora** da conta:

- dias em que o histórico ainda não foi baixado do VF;
- dias em que a foto diária mostrou o produto **sem estoque** e ele não vendeu;
- dias antes de o produto ser cadastrado;
- dias de **provável falta de mercadoria** (§3.2).

Isso evita que um período sem mercadoria derrube a média. Se o produto ficou sem estoque, ele não vendeu por falta, não por falta de procura.

### 3.2 Provável falta de mercadoria no passado

O VF não guarda o estoque de dias passados. Por isso, além da foto diária, o app procura sinais de falta.

- **Quando o app procura:** só para produtos que vendem em pelo menos **metade dos dias**, com pelo menos 14 dias de histórico.
- **O limite:**

  `limite = o maior entre 7 dias e (4 ÷ fração dos dias com venda)`

  Exemplo: um produto que vende em 80% dos dias tem limite = máx(7; 4 ÷ 0,8 = 5) = **7 dias**.
- **Quando conta como falta:** se o produto ficou o limite de dias seguidos, ou mais, sem vender, esses dias contam como **provável falta** e saem da média.
- **Exceção:** se o período sem venda vai até hoje e **ainda tem estoque**, não é falta. Nesse caso, o app avisa "Sem vendas há X dias, mesmo com estoque".

### 3.3 Média por período (janela)

Para cada período (7, 15, 30, 60 e 90 dias):

`média diária = soma vendida nos dias que contam ÷ quantidade de dias que contam`

- A média só vale se pelo menos **metade** dos dias do período contar.
- **Vendas em oferta:** por padrão entram com peso 1, ou seja, contam inteiras. Esse peso pode ser reduzido em Configurações.

### 3.4 Demanda diária (a "venda por dia" usada em tudo)

É uma média ponderada dos períodos de 30, 60 e 90 dias:

`demanda = 0,5 × média 30d + 0,3 × média 60d + 0,2 × média 90d`

- Os pesos podem ser mudados em Configurações.
- Se algum período não tem dias suficientes, ele sai da conta e os pesos dos outros são reajustados.
- **Histórico curto**, como em produto novo: usa o maior período com pelo menos 7 dias que contam, e aparece um aviso.

### 3.5 Tendência

`razão = média 30 dias ÷ média 90 dias`

Se o período de 90 dias não tem dias suficientes, a conta usa o de 60.

| Razão | Tendência |
| --- | --- |
| 1,2 ou mais | ▲ **Vendas em alta** |
| 0,8 ou menos | ▼ **Vendas em queda** |
| entre 0,8 e 1,2 | ● **Vendas estáveis** |

A tendência só é calculada com pelo menos **8 dias com venda** nos últimos 90.

### 3.6 Cobertura e previsão de esgotamento

`cobertura (dias) = estoque ÷ demanda diária`

`data prevista = hoje + cobertura`

Exemplo: 120 unidades em estoque, vendendo 8 por dia, dão 15 dias de cobertura.

Casos especiais:
- **Estoque negativo:** não dá para prever. O VF está com o saldo errado e precisa ser conferido.
- **Estoque zero:** aparece "Sem estoque".
- **Sem venda suficiente:** aparece "não há vendas suficientes para prever".

### 3.7 Confiabilidade da previsão

| Confiabilidade | Quando |
| --- | --- |
| **Alta** | 60 ou mais dias de histórico válido **e** 20 ou mais dias com venda nos últimos 90 |
| **Média** | 30 ou mais dias de histórico **e** 8 ou mais dias com venda |
| **Baixa** | Menos que isso |
| **Insuficiente** | Não vendeu nada nos últimos 90 dias |

Se a venda for **esporádica**, a confiabilidade alta cai para média.

### 3.8 Recomendação de compra

Para cada produto:

```
estoque alvo = demanda diária × (prazo de entrega + dias de segurança + cobertura alvo)
compra       = estoque alvo − estoque atual − pedidos em aberto
```

- **Padrões:** prazo de entrega de 7 dias, segurança de 3 dias e cobertura alvo de 30 dias. Ou seja, a compra deixa estoque para 40 dias a partir de hoje.
- **Estoque negativo** conta como **zero**, e o produto ganha o aviso "Conferir estoque".
- **Pedidos em aberto no VF** são descontados. Pedidos com entrega prevista há mais de 30 dias são ignorados, porque provavelmente foram esquecidos.
- A compra **nunca é negativa**.
- A compra é **arredondada para cima** no múltiplo da embalagem. Exemplo: precisa de 40 e a caixa tem 12, então compra 48, que são 4 caixas.
- Se houver **compra mínima**, a sugestão nunca fica abaixo dela.

**De onde vem cada parâmetro**, do mais forte para o mais fraco:
1. o que você definiu no **produto** (link "parâmetros");
2. o que você definiu no **fornecedor** (aba Fornecedores);
3. o que vem do **VF**: prazo de entrega do fornecedor, dias de segurança do produto e embalagem da última nota de entrada;
4. o **padrão** de Configurações.

**Fornecedor e embalagem** vêm da **última nota de entrada** do produto nos últimos 180 dias, porque o cadastro do produto no VF não informa o fornecedor.

**Custo:** o valor da compra usa o custo do cadastro do VF. Se o cadastro não tiver custo, usa o custo da nota.

**Custos na tela:** cada produto mostra o custo do VF e o custo unitário das **3 últimas notas de entrada**, com data. Passe o dedo ou o mouse para ver o fornecedor e o número da nota. Se a última compra saiu mais cara ou mais barata que a anterior, aparece a diferença em %. Um custo de nota muito diferente do VF (mais de 2,5 vezes ou menos de 40%) aparece com ⚠: normalmente é o preço da caixa lançado na linha da unidade. Esse custo não entra na conta da diferença. Na coluna da quantidade aparecem o custo por unidade e o total, e o total muda quando você ajusta a quantidade. O Excel traz o custo do VF, o último custo de nota, o anterior e a variação.

**Urgência:**

| Selo | Quando |
| --- | --- |
| **Urgente** | O estoque acaba **antes** de a compra chegar (cobertura menor que o prazo) |
| **Comprar logo** | Chega a tempo, mas sem folga (cobertura menor que prazo + segurança) |
| **Repor** | Os demais com sugestão de compra |

### 3.9 Famílias (produtos equivalentes)

Numa família aprovada, os produtos são tratados como um só na hora de calcular a necessidade.

```
necessidade da família = soma dos estoques alvo − soma dos estoques (negativos contam zero) − soma dos pedidos
```

- Se um produto tem **excesso**, esse excesso **cobre a falta** do outro.
- A necessidade é dividida entre os produtos **na proporção do que falta em cada um**. Depois, cada parte é arredondada na embalagem e respeita a compra mínima de cada produto.

**Exemplo:** dois sabores, cada um com estoque alvo de 80 unidades. O sabor A tem 70 em estoque e o sabor B tem 0. A família precisa de 80 + 80 − 70 = **90**, e a compra vai toda para o sabor B, que é o que falta.

**Como o app sugere famílias:** só agrupa produtos da **mesma** seção, grupo, subgrupo, unidade, tamanho (por exemplo 5 kg ou 500 ml), embalagem e números soltos na descrição (como numeração de calçado). Dentro disso, junta descrições que diferem em **uma única palavra**, como a marca, o sabor ou a cor, ou descrições iguais. Produtos de tamanhos diferentes **nunca** são agrupados.

**Famílias do VF:** entram como aprovadas. A exceção são as que misturam tamanhos, unidades, grupos ou números diferentes: essas vão para revisão.

### 3.10 Giro (classificação)

O giro compara a venda por dia do produto com a dos outros produtos **do mesmo grupo** que venderam. Se o grupo tem menos de 5 produtos vendendo, compara com a **seção** inteira.

`posição = (quantos vendem mais que ele + 1) ÷ total que vendeu × 100`

| Posição no grupo | Giro |
| --- | --- |
| entre os 10% que mais vendem | **Giro muito alto** |
| até 30% | **Giro alto** |
| até 60% | **Giro moderado** |
| até 85% | **Giro baixo** |
| acima de 85% | **Giro muito baixo** |

Se nem a seção tem produtos suficientes para comparar, o app usa limites fixos, em unidades por dia:

| Venda por dia | Giro |
| --- | --- |
| 5 ou mais | muito alto |
| 2 ou mais | alto |
| 0,5 ou mais | moderado |
| 0,1 ou mais | baixo |
| menos que 0,1 | muito baixo |

Outros casos:
- **Sem vendas no período:** não vendeu nada em 90 dias.
- **Histórico insuficiente:** o histórico de vendas ainda está sendo baixado.

**Baixo giro**, como etiqueta: o produto tem **estoque** e giro baixo, muito baixo ou sem vendas.

### 3.11 Regularidade da venda

Calculada sobre os dias que contam dos últimos 90, com pelo menos 14 dias:

| Selo | Quando |
| --- | --- |
| **Venda esporádica** | Vendeu em menos de 20% dos dias |
| **Venda irregular** | Coeficiente de variação de 1,5 ou mais (muitos picos e muitos dias fracos) |
| **Venda regular** | Os demais |

`coeficiente de variação = desvio padrão das vendas diárias ÷ média`

---

## 4. Situação do estoque

O app verifica as regras na ordem abaixo e para na primeira que se aplica:

| Situação | Quando |
| --- | --- |
| **Não controla estoque** | O produto não controla estoque no VF |
| **Saldo inconsistente** | Estoque **negativo** no VF |
| **Sem estoque** | Estoque zero |
| **Estoque parado** | Tem estoque e não vendeu nada em 90 dias |
| **Sem histórico suficiente** | Vende pouco demais para calcular a cobertura |
| **Possível ruptura** | Estoque abaixo do mínimo do VF, **ou** cobertura menor que prazo + segurança (padrão: menos de 10 dias) |
| **Necessidade de atenção** | Cobertura menor que 15 dias |
| **Estoque excessivo** | Estoque acima do máximo do VF, **ou** cobertura maior que 90 dias |
| **Estoque saudável** | Todos os outros casos |

**Precisa repor:** o produto vende, a confiabilidade não é "insuficiente" e a situação é Sem estoque, Possível ruptura ou Necessidade de atenção.

---

## 5. Avisos

### Na ficha do produto

| Aviso | O que fazer |
| --- | --- |
| **Histórico curto: a demanda foi estimada com poucos dias** | Produto novo ou com pouco histórico. A média ainda pode mudar bastante |
| **Venda esporádica: vendeu em só X% dos dias** | A média é pouco precisa. Compre com cautela |
| **Vendas muito irregulares** | A venda tem picos. Use a previsão com cautela |
| **X% das vendas dos últimos 30 dias foram em oferta** (aparece a partir de 40%) | Sem a oferta, a venda pode ser menor |
| **Provável falta de mercadoria em X dia(s)** | O produto costuma vender e ficou dias seguidos sem venda. Esses dias saíram da média |
| **X dia(s) sem estoque registrados pela foto diária** | Dias zerados de verdade. Também saíram da média |
| **Sem vendas há X dias, mesmo com estoque** | Confira se a mercadoria está exposta, com preço e etiqueta |
| **Produto novo (cadastrado em …)** | Cadastrado há menos de 30 dias |
| **Histórico de vendas ainda sendo baixado** | Espere a sincronização terminar |
| **Não foi possível atualizar o estoque agora no VF** | A ficha mostra o último saldo baixado |

### Na recomendação de compras

| Aviso | O que fazer |
| --- | --- |
| **Conferir estoque** / **Saldo negativo no VF** | O saldo está errado no VF. Ele foi contado como zero, então a sugestão pode estar exagerada |
| **Pouco histórico** / **Previsão pouco confiável** | Confira a quantidade antes de pedir |
| **Vendas em alta / em queda nos últimos 30 dias** | Ajuste a quantidade, se fizer sentido |
| **Já há X em pedido de compra aberto no VF** | Esse pedido já foi descontado da sugestão |
| **Sem nota de entrada no período** | Fornecedor e embalagem estão desconhecidos. Defina o múltiplo nos "parâmetros", se precisar |

---

## 6. Configurações (parâmetros e valores padrão)

| Parâmetro | Padrão | Efeito |
| --- | --- | --- |
| Locais vendáveis | 1 | Locais de estoque que contam como estoque |
| Seções fora das análises | 3 | Seções escondidas de todo o app |
| Pesos 30 / 60 / 90 dias | 0,5 / 0,3 / 0,2 | Peso de cada período na demanda diária |
| Tendência de alta / de queda | 1,2 / 0,8 | Limites da razão média 30d ÷ média 90d |
| Mínimo de dias com venda para tendência | 8 | — |
| Peso das vendas em oferta | 1 | 0,5 conta metade das vendas em oferta |
| Alerta de oferta | 40% | — |
| Detectar falta no histórico | sim | Liga ou desliga a regra de §3.2 |
| Falta: mínimo de dias / fator / frequência | 7 / 4 / 0,5 | Regra de §3.2 |
| Venda irregular (coeficiente de variação) / esporádica (%) | 1,5 / 20% | Regra de §3.11 |
| Percentis do giro | 10 / 30 / 60 / 85 | Faixas de §3.10 |
| Mínimo de produtos para comparar | 5 | Abaixo disso, compara com a seção |
| Base do giro | quantidade | Pode ser trocada por valor (R$ por dia) |
| Limites fixos do giro | 5 / 2 / 0,5 / 0,1 | Unidades por dia |
| Prazo de reposição | 7 dias | Prazo de entrega padrão |
| Dias de segurança | 3 | — |
| Atenção abaixo de | 15 dias | — |
| Excesso acima de | 90 dias | — |
| Produto novo | 30 dias | — |
| Compras: cobertura alvo | 30 dias | Dias de venda que a compra deve cobrir depois de chegar |
| Compras: descontar pedidos abertos | sim | — |
| Compras: validade dos pedidos | 30 dias | Pedidos mais antigos são ignorados |
| Compras: dias de notas | 180 | Notas de entrada consultadas |

---

## 7. Perguntas comuns

**A sugestão de compra está alta demais. Por quê?**
Normalmente é estoque negativo ou errado no VF, que conta como zero. Procure o selo "Conferir estoque". Outra causa é uma família que ainda não foi aprovada: aí cada sabor é calculado sozinho, sem aproveitar o excesso dos outros.

**Mudei uma quantidade e ela sumiu em outro aparelho.**
Os ajustes ficam guardados no aparelho onde foram feitos.

**Qual é o endereço de internet?**
É fixo: https://comprador-facil.tail09849f.ts.net. Ele não muda quando o computador reinicia e também aparece em Configurações.

**O app mostra a tela antiga depois de uma atualização.**
Feche e abra o app de novo.
