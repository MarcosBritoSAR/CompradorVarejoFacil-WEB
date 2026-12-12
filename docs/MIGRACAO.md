# Levar o Comprador Fácil para o servidor da loja

Como passar o Comprador Fácil do computador atual para o servidor da loja sem perder nada.

## O que precisa ir junto

| Item | Onde fica | Precisa levar? |
| --- | --- | --- |
| Programa | `servidor\` (menos a pasta `dados`) | Sim. É só copiar |
| Configuração | `servidor\.env` (usuário de leitura, administradores) | Sim. Tem senha: leve com cuidado, por pen drive, não por e-mail |
| **Banco** | `servidor\dados\comprador.db` | **Sim, é o mais importante.** Ver os detalhes abaixo |
| Certificado | `servidor\dados\certificado\` | **Não.** Ele vale para o IP deste computador. Gere outro no servidor |
| Acesso pela internet | Tailscale, fora da pasta | **Não.** Configure direto no servidor da loja (passo 6) |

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

### 6. Acesso pela internet (Tailscale Funnel, endereço fixo e gratuito)

Com o Funnel, o app abre fora da loja, no 4G, num endereço `https://` de verdade que **não muda**, nem quando o computador reinicia:

**`https://comprador-facil.tail09849f.ts.net`**

Isso também libera a **instalação completa do app** no celular e a câmera sem aviso de certificado.

**Como funciona:**
- O Tailscale roda como **serviço do Windows**: liga sozinho com o computador, mesmo sem ninguém entrar no Windows.
- É o servidor que se conecta ao Tailscale. **Nenhuma porta é aberta no roteador.**
- O Funnel fica gravado no próprio Tailscale. Depois de configurado, não há janela para deixar aberta nem nada para rodar de novo.
- O plano pessoal do Tailscale é gratuito. A conta usada é a do Brito (entrada com o Google).
- O endereço é formado pelo **nome da máquina** (`comprador-facil`) e pelo **nome da rede da conta** (`tail09849f`). Por isso ele continua o mesmo em outro computador, desde que o nome da máquina seja o mesmo (passo 6.3).

**Segurança:**
- Ninguém entra sem login: é o usuário e a senha do próprio Varejo Fácil.
- O Comprador Fácil não guarda senhas. Ele confere a senha no Varejo Fácil e cria uma sessão própria: cookie protegido (HttpOnly, Secure, SameSite=Strict), que vence em 12 horas.
- Depois de **5 senhas erradas** para o mesmo usuário, ou **10 vindas do mesmo endereço**, o login fica bloqueado por 15 minutos.
- Cada login, recusa e bloqueio fica registrado na janela do servidor, com o endereço de origem.
- **Recomendado:** preencha `USUARIOS_PERMITIDOS` no `.env` com os IDs de quem pode usar o app. Se ficar vazio, qualquer usuário do Varejo Fácil consegue entrar.

#### 6.1 Passo a passo em um servidor novo (fazer em qualquer computador que virar o servidor principal)

Faça com o servidor do app já instalado e funcionando na rede da loja (passos 2 a 4).

1. **Desligue o endereço no computador antigo** (se existir), senão o novo ganha outro nome (`comprador-facil-1`) e o endereço muda:
   1. no computador antigo, rode `configurar-tailscale.bat desligar` (pelo Prompt de Comando, na pasta `servidor`);
   2. abra https://login.tailscale.com/admin/machines, clique nos três pontinhos da máquina **comprador-facil** antiga e escolha **Remove**.
2. No servidor novo, dê dois cliques em **`instalar-tailscale.bat`**:
   1. ele instala o Tailscale pelo winget (o Windows pede permissão de administrador: clique em Sim);
   2. em seguida mostra um link: abra no navegador e entre na **mesma conta Tailscale** (Google do Brito);
   3. o computador entra na conta com o nome `comprador-facil` e no modo que funciona sem ninguém conectado no Windows.
3. Com o servidor do app ligado, dê dois cliques em **`configurar-tailscale.bat`**:
   - ele liga o Funnel apontando para o servidor do app e mostra o endereço;
   - o endereço também aparece no app em **Configurações → Acesso pela internet**.
   - **Só numa conta nova:** na primeira vez, o Tailscale mostra um link para liberar o Funnel na conta. Abra, clique em liberar e rode o `configurar-tailscale.bat` de novo. Na conta do Brito isso já foi feito.
4. Abra o endereço no 4G do celular e confira que o login aparece.
5. Se o `instalar-inicio-automatico.bat` tinha criado o atalho **"Comprador Facil - Internet"** (túnel antigo da Cloudflare), apague esse atalho da pasta Inicializar (`Win+R` → `shell:startup`). Ele não é mais necessário.

**Conferir depois de reiniciar o computador:** abra o endereço pelo celular. Pelo Prompt de Comando, `"C:\Program Files\Tailscale\tailscale.exe" funnel status` mostra o Funnel ligado.

**Para desligar o acesso pela internet:** rode `configurar-tailscale.bat desligar`. O app continua funcionando normalmente na rede da loja.

#### 6.2 Se der problema

- **O endereço não abre, mas o app funciona na loja:** em `services.msc`, confira que o serviço **Tailscale** está "Automático" e "Em execução". Se o computador saiu da conta, rode `instalar-tailscale.bat` de novo.
- **A máquina apareceu como `comprador-facil-1`:** a antiga ainda está na conta. Remova a antiga no painel (passo 6.1, item 1), depois rode no Prompt de Comando `"C:\Program Files\Tailscale\tailscale.exe" set --hostname=comprador-facil` e de novo o `configurar-tailscale.bat`.
- **O servidor do app mudou de porta (`PORTA` no `.env`) ou ganhou/perdeu o certificado:** rode `configurar-tailscale.bat` de novo.

#### 6.3 Alternativa antiga: Cloudflare Tunnel

Os arquivos `instalar-cloudflared.bat`, `iniciar-tunel.bat` e `configurar-endereco-fixo.bat` continuam na pasta, mas não são mais usados:
- o modo sem conta (`*.trycloudflare.com`) muda de endereço a cada reinício;
- o endereço fixo da Cloudflare exige comprar um domínio.

Com o Tailscale configurado, o `iniciar-tunel.bat` apenas avisa que não é necessário e fecha.
## Cópias de segurança no dia a dia

- Rode o `copiar-banco.bat` de vez em quando (por exemplo, uma vez por semana) e guarde a cópia fora do servidor.
- Para restaurar:
  1. desligue o servidor;
  2. troque o `dados\comprador.db` pela cópia, renomeada;
  3. apague `comprador.db-wal` e `comprador.db-shm`, se existirem;
  4. ligue o servidor.
