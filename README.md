# Aura Reader — GitHub + Netlify + Supabase

App preto com vermelho neon, mesma cara e mesmos fluxos do Aura Reader atual:
abertura com a logo grande diminuindo, entrar/criar conta obrigatório antes de usar,
confirmação de e-mail, perfil estilo Instagram, busca com botão **Pesquisar**,
catálogo via API pública do MangaDex por proxy serverless (`mangadex-proxy.mjs`,
User-Agent próprio e cache — o navegador não chama a API direto, senão dá 403;
capas e capítulos lendo dentro do app,
português primeiro), biblioteca/favoritos/continuar lendo, comentários, estrelas,
seguir, comunidade, medalhas, ranking mensal top 3, chat VIP de convite, dueto,
quadro privado com senha, anúncios para não-VIP, VIP **R$ 9,90/mês** e
**R$ 39,90/ano** com Pix dentro do app via Mercado Pago, e-mail via Brevo,
painel admin em aba separada e **biblioteca privada de PDFs só para contas
autorizadas pelo admin** (bloqueio no banco/RLS e no Storage; quem não foi
autorizado não vê, não acha na pesquisa e não abre).

Custo pra começar: **zero** (planos grátis de GitHub, Netlify e Supabase).

## Passo a passo

### 1. Supabase (banco, login, arquivos)
1. Cria conta em supabase.com e um projeto novo (região São Paulo se tiver).
2. **SQL Editor** → cola todo o `schema.sql` → **Run**.
3. **Authentication → Providers → Email**: deixa ligado e com
   **Confirm email** ativado (é a confirmação de conta).
4. **Authentication → URL Configuration**: coloca a URL do teu site no Netlify
   em *Site URL* (depois do passo 3, volta aqui e ajusta).
5. **Project Settings → API**: copia `Project URL`, `anon public` e
   `service_role` (a service_role é secreta, nunca vai pro GitHub).

### 2. GitHub
1. Cria um repositório novo (pode ser privado).
> Estrutura achatada: todos os arquivos ficam na raiz do repositório, sem pastas. No build, as funções `.mjs` da raiz são copiadas para `netlify/functions/` automaticamente.

2. Sobe todos os arquivos desta pasta (sem `node_modules`, sem `.env`).

### 3. Netlify
1. netlify.com → **Add new site → Import an existing project → GitHub** →
   escolhe o repositório.
2. Build command: `npm run build` · Publish directory: `dist`
   (o `netlify.toml` já deixa isso pronto).
3. **Site settings → Environment variables**, cadastra:
   - `VITE_SUPABASE_URL` = Project URL do Supabase
   - `VITE_SUPABASE_ANON_KEY` = anon public
   - `SUPABASE_URL` = Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = service_role (secreta)
   - `MERCADO_PAGO_ACCESS_TOKEN` = Access Token de produção (APP_USR-..., secreto)
   - `BREVO_API_KEY` = chave da Brevo (secreta)
   - `BREVO_SENDER_EMAIL` = aurareaderofc@gmail.com (remetente verificado)
   - `BREVO_SENDER_NAME` = Aura Reader
   - `RANKING_CRON_SECRET` = um segredo longo só seu (teste manual do prêmio do ranking)
4. **Deploys → Trigger deploy** pra publicar com as variáveis.

### 4. Virar admin
1. Abre o site, cria tua conta com teu e-mail e confirma no e-mail.
2. No Supabase → SQL Editor, roda (troca o e-mail se precisar):
   ```sql
   update public.profiles set is_admin = true,
     vip_until = now() + interval '10 years'
   where email = 'aurareaderofc@gmail.com';
   ```
3. Entra de novo: aparece **Painel admin** no perfil e a aba
   **Nossa biblioteca**. No painel você autoriza o e-mail dela e envia os PDFs.

### 5. Mercado Pago
Usa a mesma aplicação **Aura Reader** (Checkout Transparente / API de
Pagamentos) que você já criou: copia o Access Token de produção e cola só na
variável `MERCADO_PAGO_ACCESS_TOKEN` do Netlify. Confere se a conta tem chave
Pix cadastrada. O Pix aparece dentro do app e o VIP ativa sozinho quando o
pagamento confirma (o app confere a cada 5 segundos na tela do Pix).

## O que está completo
- Visual preto/vermelho neon, logo, abertura com logo diminuindo e barra.
- Login/cadastro obrigatório, confirmação de e-mail (Supabase Auth),
  esqueci minha senha com senha temporária por e-mail bonito via Brevo.
- Catálogo MangaDex: busca com botão Pesquisar, capas, tela da obra,
  capítulos em português primeiro lendo dentro do app, continuar lendo,
  favoritos, comentários, estrelas, seguir/comunidade.
- Perfil estilo Instagram, configurações, trocar senha.
- VIP 9,90/39,90 com QR Pix dentro do app (funções serverless; token só em
  variável de ambiente) e ativação automática ao aprovar.
- Anúncios para não-VIP (campanhas internas; sem rede externa pagando ainda).
- Ranking mensal top 3 com prêmio automático, chat VIP de convite, dueto
  com rolagem sincronizada em tempo real (Supabase Realtime: quem convidou
  rola, o outro acompanha página e capítulo), quadro privado com senha.
- 1.000 medalhas completas: 100 personagens de várias obras, 5 poses
  estilizadas por personagem, título = nome da medalha, descrição
  "...como [personagem] de [obra]", 300 grátis e 700 VIP, metas difíceis
  de páginas únicas/capítulos/sequência. Página repetida não conta e
  capítulo só conta com 5+ páginas únicas lidas.
- Biblioteca privada: upload de PDFs pelo painel admin (páginas extraídas no
  aparelho e guardadas no Storage privado), autorização por e-mail,
  RLS + Storage bloqueando qualquer outra conta.
- Painel admin separado: usuários, dar VIP, autorizar biblioteca, enviar
  PDFs, apagar obras.

## O que é esqueleto / pendente (honestidade)
- **Sem botão de traduzir** (decisão do dono): capítulo sem português fica
  em inglês mesmo.
- **Anúncios**: só campanhas internas do VIP; rede de publicidade externa
  pagando não está conectada.
- **E-mail de confirmação** usa o modelo do Supabase (dá pra deixar bonito
  em Authentication → Email Templates). O de senha temporária já vai bonito
  pela Brevo.
- **Ícone do PWA** usa a logo em WebP; alguns aparelhos preferem PNG 512 —
  troca depois se quiser.
- Catálogo depende do que a fonte pública tem traduzido: obra famosa pode
  ter capítulo faltando ou só em inglês. Nada de conteúdo pirata embutido.

## Prêmio do ranking (automático)
A função `ranking-prize.mjs` é agendada no próprio
Netlify (`export const config = { schedule: '5 3 1 * *' }`): roda dia 1 de
cada mês, conta os capítulos concluídos do mês anterior e entrega VIP
30/15/7 dias ao top 3 que bateu a meta de 50 capítulos, registrando em
`ranking_awards` (rodar de novo não premia duas vezes). Não precisa
configurar nada além de publicar; pra testar na mão, faz POST na função com
o header `x-cron-secret` igual à variável `RANKING_CRON_SECRET`.

## Segurança
- Nenhuma chave secreta no código nem no GitHub: só variáveis de ambiente.
- A biblioteca privada é bloqueada no servidor (RLS + Storage privado com
  link assinado). Não existe opção de abrir para todos — por desenho.
- Não suba PDFs de obras comerciais para uso público/comercial; a biblioteca
  é para uso privado das contas autorizadas.

> Atualização visual: rode o `schema.sql` de novo no SQL Editor do Supabase
> (ele só adiciona as colunas `display_name` e `banner_url` em `profiles`,
> sem apagar nada) para nome de exibição e banner do perfil salvirem no banco.

## Selo "Powered by Netlify"
O selo no canto inferior é injetado pelo Netlify em projeto público no plano
Free (não está no código). Para desligar: Netlify → projeto →
**Project configuration → General → Powered by Netlify badge** → desligar →
salvar. Atenção: em time Free criado a partir de 30/10/2026 o Netlify trava
essa opção e exige upgrade para o plano Personal ou Pro para desligar.
Enquanto isso, cada visitante pode tocar no selo e escolher "Hide this
badge" (some só naquele navegador).

> Atualização leitor/capítulos/personalização: rode o `schema.sql` de novo
> no SQL Editor do Supabase (só adiciona `phone`, `frame`, `name_color` e
> `avatar_animated` em `profiles`, sem apagar nada). Sem rodar, a
> personalização salva no aparelho e o app não quebra.

## Reforma 2026-12-23 — o que configurar

1. **Supabase → SQL Editor**: cola o `schema.sql` novo inteiro e roda.
   Ele é idempotente (pode rodar de novo sem erro) e cria as tabelas de
   leitura validada (`page_seen`, `manga_completions`), `notifications`
   e `support_tickets`. Sem isso, nome do perfil e leitura não salvam.
2. **Código de 6 dígitos no e-mail** (em vez de link):
   - Authentication → Providers → Email: **Confirm email** ligado.
   - Authentication → Emails → **Confirm signup**: usa o template de
     `email-confirmacao.html` (preto/vermelho Aura Reader) e garante que
     ele mostra `{{ .Token }}` — é o código que a pessoa digita no app.
   - Project Settings → Authentication → **SMTP Settings**: liga SMTP
     próprio com a Brevo (host `smtp-relay.brevo.com`, porta 587, login =
     e-mail da conta Brevo, senha = chave SMTP da Brevo) e remetente
     `Aura Reader <aurareaderofc@gmail.com>`. Sem SMTP próprio o e-mail
     sai com nome/limite do Supabase.
3. **Netlify**: nada novo de variável. As funções novas
   (`reading-progress.mjs`, `delete-account.mjs`) sobem no build.
4. Ranking: meta de **50 mangás completos** no mês (obra inteira),
   validado no servidor — página vista de verdade, tempo mínimo,
   capítulo com 90% das páginas, sem releitura. Top 3: 30/15/7 dias VIP.

## Correção 2026-12-23 (noite)
- Rodar `schema.sql` inteiro no Supabase SQL Editor: GRANTs (resolve
  "permission denied"), trigger que promove aurareaderofc@gmail.com a
  admin + VIP até 2099.
- Medalhas: foto real dos 100 personagens pelo proxy (proxy aceita
  Kitsu/wikia; antes bloqueava e caía na logo).
- Sem alert do navegador: modal/toast premium preto/vermelho.
- VIP Pix: QR na tela, polling 3s e webhook `mp-webhook` (configurar a
  URL no painel do Mercado Pago) ativando na hora. Sem
  `MERCADO_PAGO_ACCESS_TOKEN`, tela mostra "Pagamento em ativação".

## Cloudflare Pages (sem selo "Powered by Netlify")

O mesmo repo roda nos dois hosts em paralelo. O frontend chama `/api/*`:
no Cloudflare são as Pages Functions em `functions/api/`; no Netlify um
redirect em `netlify.toml` manda `/api/*` para `/.netlify/functions/*`.

1. dash.cloudflare.com → **Workers & Pages → Create → Pages → Connect to Git**
   → repositório **aurareaderofc/aura-reader**, branch `main`.
2. Project name: `aurareader` (endereço fica `aurareader.pages.dev`).
3. Build settings: framework **None**, build command `npm run build`,
   build output directory `dist`, root directory `/`.
4. **Settings → Variables and secrets** (Production e Preview), mesmas do Netlify:
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`,
   `SUPABASE_SERVICE_ROLE_KEY` (secret), `BREVO_API_KEY` (secret),
   `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`, `RANKING_CRON_SECRET` (secret),
   `MERCADO_PAGO_ACCESS_TOKEN` (secret, quando tiver) e opcional `SITE_URL`
   (ex.: `https://aurareader.pages.dev`, usado no webhook do Mercado Pago).
5. Deploy. Depois: Supabase → Authentication → URL Configuration: adicionar
   `https://aurareader.pages.dev` em Site URL/Redirect URLs; Mercado Pago:
   webhook `https://aurareader.pages.dev/api/mp-webhook`.
6. Ranking mensal: Pages não tem cron. Manter o agendado do Netlify ou
   disparar dia 1 via cron externo: `POST /api/ranking-prize` com header
   `x-cron-secret`. Idempotente, rodar nos dois não premia duas vezes.

## Leva 2026-12-24 — ao vivo, desafio, offline, spoiler, ranking de grupo
- **Ler junto ao vivo**: no grupo, "Ler junto ao vivo" abre sala (tabela `live_sessions`); quem guia sincroniza capítulo/página via broadcast + presença (contagem na sala), membros entram em "Lendo ao vivo agora". Dueto continua igual.
- **Desafio semanal**: meta rotativa (capítulos/páginas/mangás validados desde segunda), card no Início e em Medalhas, medalha exclusiva de personagem por semana (`weekly_challenge_claims`, resgate único).
- **Capítulo novo de favorito**: checagem no login (máx. 1x/6h) e botão manual em Notificações; compara `latestUploadedChapter`, grava aviso e toast. Primeira checagem só marca a base.
- **Offline VIP**: botão Offline no leitor baixa as páginas pra IndexedDB (só neste aparelho, sem exportar arquivo); Biblioteca lista, lê e apaga downloads. Free vê o convite VIP.
- **Spoiler**: checkbox em comentários e chat do grupo (`is_spoiler`), texto borrado até tocar; começar com "spoiler" também marca.
- **Ranking por grupo**: RPC `group_ranking` (mangás completos + capítulos validados no mês, só membros) na tela do grupo.
- **Limite de comunidades**: free cria até 3 e entra em até 3 no total; VIP/admin ilimitado — cliente + triggers `trg_group_create_limit` (groups) e `trg_group_limit` (group_members).
- **Aura Guard**: ativo em comentários, chat do grupo, nome/obra do grupo e título da sala ao vivo (cliente) + triggers no banco em `comments`/`group_messages`, com silêncio por reincidência.
- Rodar o `schema.sql` novo no Supabase pra ativar salas, resgate, spoiler e ranking de grupo.
- **2026-12-24**: capítulo lido marcado, leitor organizado, perfil VIP colorido estilo Discord + enfeites, VIP com ativação automática via Pix Mercado Pago.
