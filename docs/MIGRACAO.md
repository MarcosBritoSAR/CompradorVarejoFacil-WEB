# Levar o Comprador Fácil para o servidor da loja

Como passar o Comprador Fácil do computador atual para o servidor da loja sem perder nada.

## O que precisa ir junto

| Item | Onde fica | Precisa levar? |
| --- | --- | --- |
| Programa | `servidor\` (menos a pasta `dados`) | Sim. É só copiar |
| Configuração | `servidor\.env` (usuário de leitura, administradores) | Sim. Tem senha: leve com cuidado, por pen drive, não por e-mail |
| **Banco** | `servidor\dados\comprador.db` | **Sim, é o mais importante.** Ver os detalhes abaixo |
| Certificado | `servidor\dados\certificado\` | **Não.** Ele vale para o IP deste computador. Gere outro no servidor |
| Túnel da internet | `servidor\dados\tunel\` | **Não.** Configure direto no servidor da loja (passo 6) |

**O que está no banco:**
- **Vendas por dia:** dá para baixar de novo do Varejo Fácil, mas leva cerca de 1 hora.
- **Configurações** que você ajustou na tela.
- **Fotos diárias do estoque:** **só existem aqui.** O Varejo Fácil não guarda histórico de saldo, e são essas fotos que mostram os dias em que faltou mercadoria. É por isso que vale levar o banco.

## Passo a passo

### 1. Fazer a cópia do banco no computador atual

Pode ser feita **com o servidor ligado**, até durante a carga do histórico.

1. Na pasta `servidor`, dê dois cliques em **`copiar-banco.bat`**.
2. Ele cria `dados\copias\comprador-AAAA-MM-DD-HHMM.db` e confere a integridade da cópia.
3. Também mostra quantos dias de vendas e de fotos do estoque foram copiados.

Se a carga do histórico ainda não terminou, não tem problema. O servidor novo continua de onde a cópia parou: ele só baixa os dias que faltam.

> Não copie o arquivo `comprador.db` direto com o servidor ligado. Os dados mais recentes ficam no `comprador.db-wal` e a cópia pode sair incompleta. Use o `copiar-banco.bat`.

### 2. Preparar o servidor da loja

1. Instale o **Node.js 22.13 ou mais novo** (nodejs.org, versão LTS).
2. Instale o **Git para Windows** (git-scm.com). Ele traz o OpenSSL, usado para gerar o certificado.
3. Copie a pasta `servidor` para um lugar fixo, por exemplo `C:\CompradorFacil\servidor`.
   - Não copie a pasta `dados`.
   - Mantenha a pasta fora do Google Drive e do OneDrive.
4. Copie o `.env` para dentro dessa pasta.
5. Crie a pasta `servidor\dados`. Coloque nela a cópia do passo 1, renomeada para **`comprador.db`**.

### 3. Trocar de servidor

1. **Desligue o servidor antigo:** feche a janela ou pressione Ctrl+C. Se os dois ficarem ligados, cada um guarda as próprias fotos do estoque e elas se separam.
2. Se o servidor antigo ficou ligado depois da cópia, faça uma **nova cópia** (passo 1) e use essa. Assim nenhuma foto do estoque se perde.
3. No servidor da loja, dê dois cliques em **`gerar-certificado.bat`**. Ele cria o certificado com o IP do servidor novo.
4. Dê dois cliques em **`iniciar-servidor.bat`**.
   - A janela mostra os endereços.
   - Nos primeiros minutos ele atualiza o cadastro e o estoque.
   - Depois continua a baixar o histórico, se faltar algum dia.
5. Libere as portas **3020** e **3021** no Firewall do Windows do servidor, em rede privada.
6. Abra `https://IP-DO-SERVIDOR:3020` num celular e no computador e confira:
   - **Configurações → Sincronização:** tudo OK, com os dias de histórico que já estavam baixados;
   - a ficha de um produto que você já conhece mostra os mesmos números.

### 4. Iniciar sozinho com o Windows

Dê dois cliques em **`instalar-inicio-automatico.bat`**. Ele cria um atalho na pasta "Inicializar" do Windows, e o servidor passa a abrir minimizado quando o usuário entra no Windows.

**Para iniciar mesmo sem ninguém entrar no Windows**, use o Agendador de Tarefas:
- Criar tarefa → "Executar estando o usuário conectado ou não";
- Disparador: "Na inicialização";
- Ação: `iniciar-servidor.bat`, com "Iniciar em" apontando para a pasta `servidor`.

### 5. Celulares

O endereço muda para o IP do servidor novo. Em cada celular:
1. Abra o novo `https://IP-DO-SERVIDOR:3020`.
2. Aceite o aviso do certificado uma vez.
3. Se tinha adicionado o app à tela inicial, remova o atalho antigo e adicione de novo.

**Dica:** reserve um IP fixo para o servidor no roteador (reserva de DHCP). Assim o endereço não muda.

### 6. Acesso pela internet (Cloudflare Tunnel)

Com o túnel, o app abre fora da loja, no 4G, num endereço `https://` de verdade. Isso também libera a **instalação completa do app** no celular e a câmera sem aviso de certificado.

**Como funciona:**
- O programa `cloudflared` roda no servidor da loja, ao lado do Comprador Fácil.
- É o servidor que se conecta à Cloudflare. **Nenhuma porta é aberta no roteador.**
- Rode o túnel **no mesmo computador** do servidor do app.

**Segurança:**
- Ninguém entra sem login: é o usuário e a senha do próprio Varejo Fácil.
- O Comprador Fácil não guarda senhas. Ele confere a senha no Varejo Fácil e cria uma sessão própria: cookie protegido (HttpOnly, Secure, SameSite=Strict), que vence em 12 horas.
- Depois de **5 senhas erradas** para o mesmo usuário, ou **10 vindas do mesmo endereço**, o login fica bloqueado por 15 minutos.
- Cada login, recusa e bloqueio fica registrado na janela do servidor, com o endereço de origem.
- **Recomendado:** preencha `USUARIOS_PERMITIDOS` no `.env` com os IDs de quem pode usar o app. Se ficar vazio, qualquer usuário do Varejo Fácil consegue entrar.

#### 6.1 Instalar (uma vez)

1. Dê dois cliques em **`instalar-cloudflared.bat`**. Ele instala o programa oficial da Cloudflare pelo winget do Windows.
2. Reinicie o servidor do app uma vez, para ele carregar a proteção de login. Se o servidor foi instalado agora, pela migração, ela já está ativa.

#### 6.2 Endereço temporário (sem conta, para começar)

1. Com o servidor do app ligado, dê dois cliques em **`iniciar-tunel.bat`**.
2. Em alguns segundos a janela mostra o endereço, algo como `https://palavras-aleatorias.trycloudflare.com`.
3. O mesmo endereço aparece no app em **Configurações → Acesso pela internet**.

**Limitação:** o endereço **muda sempre que o túnel ou o computador reinicia**. Quem usa precisa pegar o endereço novo, e o app instalado no celular deixa de abrir. A Cloudflare indica esse modo só para testes e não garante que ele fique no ar.

#### 6.3 Endereço fixo (recomendado para o dia a dia)

Precisa de duas coisas, as duas por conta da loja:
1. **Uma conta gratuita na Cloudflare** (dash.cloudflare.com). O túnel em si não tem custo.
2. **Um domínio** adicionado a essa conta. É o único custo:
   - **`.com.br`:** registrado no registro.br, por volta de R$ 40 por ano. Depois troque os "servidores DNS" do domínio para os da Cloudflare, como ela mostra ao adicionar o domínio.
   - **`.com`:** dá para comprar dentro da própria Cloudflare (menu Domain Registration), por volta de US$ 10 por ano. Já fica tudo configurado.

   O endereço do app vira um subdomínio, por exemplo `https://comprador.seumercado.com.br`. Se a loja já tem domínio com site ou e-mail, dá para usar o mesmo, mas a troca de DNS precisa ser feita com cuidado para não derrubar o e-mail.

**Configurar (uma vez, no servidor da loja):**
1. Dê dois cliques em **`configurar-endereco-fixo.bat`** e digite o endereço escolhido.
2. Abre o navegador: entre na conta Cloudflare e clique no domínio para autorizar.
3. O script cria o túnel `comprador-facil`, aponta o endereço para ele e grava a configuração em `dados\tunel\`.
4. Rode **`iniciar-tunel.bat`**. A partir daí, ele sempre usa o endereço fixo.

#### 6.4 Ligar o túnel junto com o Windows

O **`instalar-inicio-automatico.bat`** pergunta se o acesso pela internet também deve iniciar sozinho. Responda **S**.

Se a conexão cair, o túnel tenta de novo sozinho, com espera crescente de até 5 minutos.

**Para desligar o acesso pela internet:** feche a janela "Comprador Facil - acesso pela internet". O app continua funcionando normalmente na rede da loja.

## Cópias de segurança no dia a dia

- Rode o `copiar-banco.bat` de vez em quando (por exemplo, uma vez por semana) e guarde a cópia fora do servidor.
- Para restaurar:
  1. desligue o servidor;
  2. troque o `dados\comprador.db` pela cópia, renomeada;
  3. apague `comprador.db-wal` e `comprador.db-shm`, se existirem;
  4. ligue o servidor.
