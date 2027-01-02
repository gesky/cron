# Cron Web Studio · Setup

Site estático (GitHub Pages) + Firebase gratuito (Firestore e Authentication, sem Storage). PDFs do CRM (orçamentos e contratos) ficam no Firestore, em `leads/{id}/documentos`, sem bucket de Storage.

## 1. Criar o projeto no Firebase

1. Acesse https://console.firebase.google.com e crie um projeto (ex.: `cron-web-studio`). Pode desativar o Google Analytics.
2. **Firestore Database** > Criar banco de dados > modo de produção > região `southamerica-east1` (São Paulo).
3. **Authentication** > Começar > Método de login > ative **E-mail/senha**.
4. **Configurações do projeto** (engrenagem) > Seus apps > ícone `</>` (Web) > registre o app (sem Hosting).
5. Copie o objeto `firebaseConfig` e cole os valores em `js/firebase-config.js`, no lugar de `COLE_AQUI`.

> As chaves do Firebase web podem ficar públicas no código. Quem protege os dados são as regras do passo 2.

## 2. Publicar as regras de segurança

Firestore Database > aba **Regras** > apague o conteúdo e cole todo o arquivo `firestore.rules` > **Publicar**.

O que elas fazem:
- **projects**: qualquer visitante lê só os publicados; só o admin cria, edita e exclui.
- **leads**: qualquer visitante pode enviar (com consentimento LGPD e campos validados); só o admin lê, edita e exclui. O CronUS lê, cria leads de prospecção (`origin: 'cronus'`) e edita só esses, dentro de uma lista fechada de campos.
- **leads/{id}/interacoes**: histórico de cada lead; admin e CronUS leem e criam; só o admin apaga (junto com o lead); ninguém edita.
- **leads/{id}/kit/marca**: logo e produtos do lead; admin grava em qualquer lead, o CronUS só nos leads dele.
- **leads/{id}/previews/{pid}**: índice privado das prévias do lead (nicho e motivo do formato); só admin e CronUS leem e gravam.
- **previews**: sites modelo; qualquer pessoa abre só uma prévia ativa pelo id (nunca lista); admin e CronUS criam e editam; só o admin apaga. O documento público não guarda lead, nicho nem motivo do formato.
- **rodadas**: rodadas de prospecção; admin e CronUS leem, criam e editam; só o admin arquiva; ninguém apaga.
- **admins**: lista de quem pode entrar no painel. Os próprios admins adicionam e removem pela aba Usuários; ninguém remove o próprio acesso nem o do dono.
- **bots**: contas de automação (CronUS). Só o admin libera e remove. Nunca entram no painel.
- **config/owner**: UID do dono do sistema. Só o Console do Firebase cria; pelo app ninguém cria, altera ou apaga (nem um admin).

O CronUS nunca apaga nada, nunca aprova mensagem nem candidato, nunca reescreve mensagem já aprovada ou enviada, nunca marca proposta, fechado ou perdido, nunca arquiva nem desarquiva rodada e nunca toca em projetos, admins, bots ou config. Ele só edita leads que ele mesmo criou (`origin` e `createdBy` = `cronus`). Detalhes em **Acesso do CronUS**, no fim deste arquivo.

**Limite de 1000 expressões.** O Firestore avalia no máximo 1000 expressões por gravação; passou disso, recusa. Por isso as regras conferem cada lista inteira numa expressão só (`join` com o separador `¶` e uma regex) e os campos de texto do lead juntos, numa regex só. Consequência prática: o caractere `¶` não pode aparecer em textos de leads, prévias e kits (o painel e o formulário do site trocam por espaço ao gravar). Os testes cobrem os piores casos: lead com todos os campos, 30 fontes e 10 links; prévia com 24 produtos, 12 categorias, 8 serviços e todos os textos; kit com 24 produtos.

## 3. Criar o seu acesso de admin

1. Authentication > Usuários > **Adicionar usuário** com seu e-mail e uma senha forte.
2. Copie o **UID** que aparece na lista.
3. Firestore > **Iniciar coleção** > ID `admins` > ID do documento = **o seu UID** > adicione um campo qualquer (ex.: `email` = seu e-mail) > Salvar.

Pronto: o painel em https://os.cronwebstudio.com libera o acesso para esse usuário.

## 4. CronOS (painel em https://os.cronwebstudio.com)

O painel agora se chama **CronOS**. O endereço oficial é https://os.cronwebstudio.com. `cronwebstudio.com.br/admin.html` e `www.cronwebstudio.com.br/admin.html` redirecionam para lá, mantendo a query e o hash (`?demo`, `#crm`). `cronos.html` segue a mesma regra. Abre sempre na aba **CronOS** (metas do mês); `#cronos` e `#metas` também abrem essa aba e `https://os.cronwebstudio.com/#crm` abre direto o CRM.

1. Abra https://os.cronwebstudio.com, entre com e-mail e senha.
2. Em **Projetos no ar**, cadastre de 1 a 4 projetos. Enquanto não houver nenhum publicado, o site mostra os 3 exemplos fixos do HTML.
3. Os leads chegam em tempo real na aba **Leads**.

Para ver o painel com dados de exemplo sem Firebase: abra `admin.html?demo` direto do computador (arquivo local ou `localhost`). Esse modo não redireciona para o endereço oficial.

## 5. Imagens (WebP, sem Storage)

- Toda imagem enviada no painel é convertida para **WebP** no navegador e salva dentro do próprio documento do projeto.
- O painel redimensiona (até 1600 px) e comprime automaticamente até caber no limite do Firestore (cerca de 500 KB por imagem).
- Use **Chrome, Edge ou Firefox** para enviar imagens. O Safari não gera WebP pelo navegador e o painel avisa.
- Tamanho ideal para enviar: 1600 × 1000 px, proporção 16:10.

## 6. GitHub Pages e domínio

1. Suba a pasta para um repositório no GitHub (ex.: `cron-site`).
2. Settings > Pages > Source: `Deploy from a branch` > `main` / `root`.
3. O arquivo `CNAME` já aponta para `cronwebstudio.com.br`.
4. No registro.br, em DNS do `cronwebstudio.com.br`:
   - 4 registros **A** no domínio raiz: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - **CNAME** `www` → `SEU-USUARIO.github.io`
5. O `cronwebstudio.com` redireciona para o `.com.br` pelo Cloudflare (regra 301 já configurada).
6. Volte em Settings > Pages e marque **Enforce HTTPS** quando liberar.
7. No Firebase: Authentication > Configurações > **Domínios autorizados** > adicione `cronwebstudio.com.br` e `os.cronwebstudio.com` (necessário para o login do painel).
8. O painel oficial fica em https://os.cronwebstudio.com, servido por um Worker no Cloudflare que busca o `admin.html` em `cronwebstudio.com.br`. `cronwebstudio.com.br/admin.html` redireciona para esse endereço.

## 7. Antes de ir ao ar

- [ ] Revisar o texto da `politica-de-privacidade.html`.
- [ ] Trocar os placeholders de imagem do hero e das seções por imagens reais.
- [ ] Colocar o Meta Pixel / GA4, se for usar. O formulário já dispara `Lead` (Pixel) e `generate_lead` (GA4) quando eles existem. **Atenção:** o site tem uma política de segurança (CSP) que bloqueia scripts de fora; ao adicionar Pixel ou GA4, os domínios deles precisam entrar na meta `Content-Security-Policy` do `index.html` (e o código vai num arquivo `.js`, não solto no HTML). Me chame que eu ajusto.
- [ ] Testar um envio real do formulário e conferir se ele aparece no painel.

## 8. Segurança (o que já está no código)

- **CSP (Content-Security-Policy)** em todas as páginas: o navegador só executa scripts do próprio site (e do reCAPTCHA, se o App Check for ligado). Nenhum script solto no HTML, nenhum `onclick`. Isso corta a maior parte dos ataques de injeção (XSS).
- **Sem dependências de CDN**: Firebase, Lenis e a fonte Sora ficam hospedados no próprio site (`js/vendor/`, `fonts/`). Se um CDN for comprometido, o site não é afetado. A fonte local também evita enviar o IP do visitante ao Google (LGPD).
- **Regras do Firestore fechadas por padrão**: cada campo de projeto e de lead é validado (tipo, tamanho, formato de WhatsApp, e-mail, URL `https`, imagem WebP/PNG/JPEG). O admin só consegue mudar status e anotações de um lead. Qualquer coleção nova fica bloqueada.
- **Formulário**: campo-isca contra robôs, bloqueio de envio rápido demais e limite de um envio por minuto por navegador.
- **Painel**: `noindex`, não abre dentro de iframe de outro site (anti-clickjacking), "Manter conectado neste computador" no login (marcado por padrão: a sessão fica no navegador até clicar em Sair; desmarcado: some ao fechar o navegador e sai sozinho após 45 min sem uso), `no-referrer`.
- **Conteúdo do Firestore exibido com segurança**: todo texto é escapado antes de ir para a página; links só `http/https`; imagens só no formato que o painel gera.
- `/.well-known/security.txt` com o contato para quem encontrar alguma falha.

### Passos no console (faça uma vez, 10 minutos)

1. **Criação de contas** (atualizado na fase 6): Firebase > Authentication > Configurações > **Ações do usuário** > deixe **Ativar criação (inscrição)** ligada, porque o CronOS cria as contas dos usuários direto na aba Usuários. Uma conta criada fora do CronOS não vê nada (sem documento em `admins`, as regras recusam tudo) e a chave da API fica restrita aos endereços do site (passo 2). Na mesma tela, deixe ligada a **Proteção contra enumeração de e-mails**.
2. **Restringir a chave da API**: Google Cloud Console (mesmo projeto `cron-91280`) > APIs e serviços > Credenciais > clique na "Browser key" > **Restrições de aplicativo: Referenciadores HTTP** > adicione:
   - `https://cronwebstudio.com.br/*`
   - `https://www.cronwebstudio.com.br/*`
   - `https://os.cronwebstudio.com/*`
   - `https://cron-91280.firebaseapp.com/*`
   - `http://localhost/*` (só se for testar no computador)
3. **Senha forte + 2 etapas** na conta Google dona do projeto Firebase (é a chave de tudo).
4. **App Check (recomendado)**: impede robôs de gravar leads direto pela API, sem passar pelo site.
   1. Crie uma chave **reCAPTCHA v3** em https://www.google.com/recaptcha/admin (domínio `cronwebstudio.com.br`).
   2. Firebase > **App Check** > Apps > registre o app web com o provedor **reCAPTCHA v3** e a **chave secreta**.
   3. Cole a **chave do site** em `js/firebase-config.js`, na variável `appCheckSiteKey`.
   4. Publique, confira em App Check > Métricas que os pedidos aparecem como "verificados" e só então clique em **Aplicar (Enforce)** no Cloud Firestore.
5. **Cabeçalhos extras (opcional)**: o GitHub Pages não deixa configurar cabeçalhos HTTP. Se quiser o pacote completo (HSTS, X-Frame-Options, X-Content-Type-Options, Permissions-Policy), coloque o `cronwebstudio.com.br` no Cloudflare, igual ao `.com`, e crie uma *Response Header Transform Rule* com:
   - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
   - `X-Frame-Options: SAMEORIGIN`
   - `X-Content-Type-Options: nosniff`
   - `Permissions-Policy: camera=(), microphone=(), geolocation=()`

## 9. SEO (o que já está no código)

- Título e descrição com os termos de busca principais (criação de sites, sistemas web, painel administrativo), URL canônica e `lang="pt-BR"`.
- **Dados estruturados (JSON-LD)**: Organização, Site, Página, os dois Serviços e o FAQ. Ajudam o Google (e buscas com IA) a entender o que a Cron faz e a quem atende.
- **Open Graph e Twitter Card** com imagem própria 1200 × 630 (`img/og-image.jpg`): o link fica bonito no WhatsApp, LinkedIn e Instagram.
- `robots.txt`, `sitemap.xml`, favicons em todos os tamanhos, `site.webmanifest`, página `404.html` com a marca.
- Performance: fontes locais com pré-carregamento, imagens WebP com tamanho definido, nenhum script de terceiros bloqueando.

### Passos para aparecer no Google

1. **Google Search Console** (https://search.google.com/search-console): adicione a propriedade de **Domínio** `cronwebstudio.com.br`, verifique pelo registro TXT no DNS (Hostinger), envie o sitemap `https://cronwebstudio.com.br/sitemap.xml` e use **Inspeção de URL > Solicitar indexação** na página inicial.
2. **Bing Webmaster Tools**: importe direto do Search Console (1 clique). O Bing também alimenta o ChatGPT e outros buscadores.
3. **Perfil da Empresa no Google** (Google Business Profile): crie como empresa de **área de atendimento** (sem endereço público), categoria "Web designer" ou "Serviço de criação de sites", área: Brasil. É o que faz a Cron aparecer no mapa e nas buscas "perto de mim".
4. **Links de volta**: coloque `cronwebstudio.com.br` na bio do Instagram, no LinkedIn e, com permissão, um "Site por Cron" no rodapé dos sites dos clientes. Isso pesa muito para o Google.
5. **Conteúdo**: o que mais traz busca orgânica com o tempo são páginas próprias para cada case (ex.: `/projetos/meccal`) e textos respondendo dúvidas reais ("quanto custa um site com painel", "site institucional ou landing page"). Quando quiser, eu monto essa estrutura.

Leva de algumas semanas a alguns meses para o Google ranquear um domínio novo. Termos amplos como "criação de sites" são muito disputados; os primeiros resultados vêm de buscas mais específicas e do nome da marca.

## Estrutura

```
index.html                  landing
admin.html                  CronOS, o painel (noindex). Endereço oficial: https://os.cronwebstudio.com
cronos.html                 atalho do painel (noindex). No .com.br vai para https://os.cronwebstudio.com
politica-de-privacidade.html
404.html                    página de erro
robots.txt, sitemap.xml     para o Google
site.webmanifest            ícones/app
.well-known/security.txt    contato de segurança
css/fonts.css               fonte Sora local
css/style.css               landing + formulário + cursor
css/motion.css              animação do painel
css/admin.css               painel
css/admin-crm.css           CRM do painel (quadro, cartões, gaveta do lead)
css/admin-prospeccao.css    Prospecção, Usuários e menu do painel no celular
css/admin-modelos.css       qualificação, marca, kit e site modelo no painel
css/admin-cronos.css        aba CronOS (metas)
css/admin-projetos.css      kanban de tarefas do projeto
css/admin-clientes.css      cards, dashboard e badges de Clientes
fonts/                      arquivos da Sora
js/early.js, js/intro.js    marcação inicial e abertura 3D
js/firebase-config.js       chaves do Firebase (+ App Check opcional)
js/main.js                  rolagem suave, reveal, header, efeitos
js/projects.js              projetos dinâmicos na landing
js/lead-form.js             formulário de lead
js/cursor.js                cursor personalizado
js/globe.js, globe-data.js  globo do hero
js/admin.js                 núcleo do painel (login, abas, dados, projetos) e window.CRON_ADMIN
js/admin-crm.js             aba CRM
js/admin-clientes.js        aba Clientes (cards, dashboard, badges)
js/admin-projetos.js        kanban de tarefas do projeto, dentro do cliente
js/admin-prospeccao.js      aba Prospecção (rodadas, candidatos, fila de aprovação)
js/admin-users.js           aba Usuários
js/admin-modelos.js         qualificação, marca, kit e site modelo (CRON_ADMIN.previews)
js/admin-cronos.js          aba CronOS (metas) e as contas em window.CRON_METAS
modelo/                     página pública do site modelo (noindex, fora do sitemap)
js/vendor/                  Firebase e Lenis hospedados no site
firestore.rules             regras de segurança (colar no console)
tests/                      testes das regras no emulador (não vão para o banco real)
```

## Origem dos leads

Cada botão do site tem um `data-cta` que vira a "origem" do lead no painel (ex.: `hero-primary`, `plano-sistema`, `case-meccal`). Assim o ranking **De onde vêm** mostra qual botão converte mais. UTMs da URL (`?utm_source=instagram`) também são salvas.

## CRM (aba "CRM" do painel)

A antiga aba Leads virou o CRM. Os leads do formulário continuam entrando do mesmo jeito; tudo o que é novo é opcional e convive com os leads antigos.

### Etapas

| Valor no banco | No painel |
|---|---|
| `novo` | Novo |
| `mensagem_pronta` | Mensagem pronta (aguardando aprovação) |
| `abordado` | Abordado |
| `respondeu` | Respondeu |
| `em_conversa` | Em conversa |
| `reuniao` | Reunião marcada |
| `proposta` | Proposta enviada |
| `fechado` | Fechado |
| `perdido` | Perdido (pede o motivo) |

Leads antigos com `contato` aparecem como **Em conversa**. Para gravar a etapa nova no banco, use o botão de engrenagem no topo do CRM, **Atualizar etapas antigas**. Ele roda em lotes, pode ser usado mais de uma vez e não apaga nada. Essa troca técnica não gera registro no histórico; as mudanças de etapa feitas à mão geram.

### Campos novos em `leads`

`origin` (`site` | `cronus` | `indicacao` | `manual` | `prospeccao`; sem valor = `site`), `role`, `instagram` (só o usuário), `niche` (ex.: `industria-moveis`), `city` e `state` (internos, nunca aparecem em nada público), `currentSite`, `siteStatus` (`sem_site` | `site_fraco` | `ok`), `siteScore` (0 a 10), `siteReason`, `googleRating` (0 a 5), `googleReviews`, `cnpj` (14 dígitos), `companyYears`, `phone`, `linkedin`, `companyLinkedin`, `companyEmail`, `cnpjEmail`, `cnpjPhone`, `legalName`, `googleMapsUrl`, `facebook`, `address`, `otherLinks` (até 10 links, cada um http/https), `sources` (de onde veio cada dado: a chave é o nome de um campo do lead e o valor um texto de até 40 caracteres, ex.: `{ whatsapp: 'google_maps' }`), `channel` (`whatsapp` | `instagram` | `email`), `fitReason`, `draft` (`{ channel, text, approved, approvedAt, sentAt }`), `previewId`, `batchId`, `owner` (Responsável: `prospeccao`, `atendimento` ou `pedro`; valores antigos continuam aceitos), `nextStep` (`{ text, dueAt }`), `meetingAt`, `lostReason`, `stageAt` (quando entrou na etapa atual) e `createdBy` (`admin` nos cadastros manuais).

Histórico: subcoleção `leads/{id}/interacoes` com `{ type, text, channel, from, to, createdAt, createdBy }`. Tipos: `mensagem_enviada`, `resposta`, `nota`, `mudanca_etapa`, `reuniao`, `proposta`. Ninguém edita uma interação. No painel não existe botão para apagar um registro isolado: o histórico só é apagado junto com o lead, em **Excluir lead** (exclusão completa, inclusive para pedidos pela LGPD).

### Como funciona no dia a dia

- **Quadro ou Lista**: o painel lembra a última visão. No celular, as colunas rolam para o lado e cada cartão tem um seletor de etapa (no computador também dá para arrastar).
- **Destaques**: próximos passos vencidos, para hoje, abordagens feitas hoje (mensagens marcadas como enviadas no dia) e mensagens para aprovar. O número verde no menu é o de mensagens aguardando aprovação.
- **Filtros** (etapa, nicho, origem, canal, situação do site) e busca ficam no endereço (`#crm?...`), então dá para salvar ou voltar.
- **Mensagem de abordagem**: editar o texto sempre volta para "aguardando aprovação". O WhatsApp só abre com o texto preenchido depois de aprovado. "Marcar como enviada" grava o envio, move para Abordado e registra no histórico. **Nada é enviado sozinho.**
- **Novo lead**: cadastro manual para indicações e contatos que chegaram fora do site.
- **WhatsApp e telefone**: o número pode ser gravado com ou sem o 55 do Brasil (10 a 13 dígitos). O painel só acrescenta o 55 quando ele não está lá.
- **Link direto**: abrir o painel com `#crm?...` no endereço já entra na aba CRM com os filtros aplicados.

### Modo demonstração

Abra `admin.html?demo` no computador (arquivo local ou `localhost`). Funciona mesmo com o Firebase configurado e não grava nada no banco.

### Testar as regras (opcional, no seu computador)

Precisa de Node 20 ou mais novo e Java 21 ou mais novo. Os testes usam o emulador local com um projeto fictício (`demo-cron`) e nunca tocam no banco real. O `npm test` sobe o emulador a partir da raiz do repositório (onde fica o `firebase.json`) e roda `crm`, `fase2`, `fase3` e `fase4`, cada um no seu processo:

```
cd tests
npm install
npm test
```

## Prospecção (aba "Prospecção" do painel)

O CronUS pesquisa empresas de um nicho, qualifica e deixa mensagens prontas. Você revisa, aprova e manda para o CRM. **Aprovar é sempre seu; nada é enviado sozinho.**

### Dados

- Coleção `rodadas`: `{ niche, nicheLabel, region (interna), criteria: { minRating, minReviews, siteStatusAccepted, requireContact }, funnel: { encontradas, notaMinima, avaliacoes, siteSemOuFraco, comContato, qualificadas }, status ('em_andamento' | 'concluida' | 'arquivada'), notes, createdBy ('admin' | 'cronus'), createdAt, updatedAt }`. Não se apaga rodada: arquiva.
- Os candidatos ficam em `leads` mesmo, com `origin: 'cronus'`, `batchId` (id da rodada) e `prospectState`: `pendente` | `aprovado` | `descartado`. Pendentes e descartados **não aparecem no CRM**, só na Prospecção. Não existe cópia de dados entre coleções.
- Mensagens sugeridas por canal: `drafts: { whatsapp, instagram, email }`. A escolhida e aprovada vai para `draft` (o mesmo campo do CRM). Motivo de descarte: `discardReason`.

### Como funciona

- **Rodadas**: lista com nicho, data, funil resumido e pendentes. Dentro da rodada: funil completo, candidatos por estado (pendentes, aprovados, descartados), mensagem por canal editável no próprio cartão.
- **Aprovar e mandar para o CRM**: o candidato entra no CRM em **Mensagem pronta** com a mensagem que está na tela já aprovada (sem mensagem, entra em **Novo**). O histórico registra a aprovação e a mudança de etapa.
- **Descartar**: motivo opcional. Dá para voltar o descartado para pendentes.
- **Seleção em lote**: marque vários e use a barra que aparece embaixo (Aprovar ou Descartar).
- **Fila de aprovação**: junta os candidatos pendentes com mensagem, de qualquer rodada, e os leads do CRM em Mensagem pronta ainda sem aprovação. Para os leads do CRM, aprovar só aprova a mensagem.
- **Nova rodada**: dá para criar à mão (nicho, região, critérios e funil). Normalmente quem cria é o CronUS (fase 4).

## Usuários (aba "Usuários" do painel)

Quem tem documento em `admins/{uid}` entra no CronOS. Cada usuário tem uma permissão, escolhida e alterada aqui mesmo, sem abrir o Firebase:

- **Controle total** (`role: 'admin'`, e também quem não tem `role`, como os documentos criados no console): faz tudo, inclusive excluir leads, projetos e prévias e gerenciar usuários e permissões.
- **Operador** (`role: 'assistente'`): faz tudo, menos excluir. Não apaga nada (as regras recusam) e não gerencia usuários nem bots. Os botões de excluir e de gerenciar usuários nem aparecem.

Opcionalmente, cada usuário tem uma **frente** (Gerente, Prospecção, Atendimento ou Financeiro; veja **CronOS: frentes** e **Documentos PDF no card do lead**).

### Alterar a permissão

**Editar** na lista: troque entre Controle total e Operador e escolha a frente. Vale na hora, inclusive com a pessoa logada. Ninguém muda a própria permissão, o dono fica sempre com Controle total e, sem `config/owner`, ninguém rebaixa ninguém (mesma trava da remoção).

### Adicionar

Na gaveta: nome, e-mail, permissão, frente e a **senha**, definida ali mesmo (duas vezes, com "Mostrar senha"). A pessoa já entra com esse e-mail e essa senha. Guarde a senha no cofre; ela não fica salva no CronOS e nunca vai para o chat. A pessoa pode trocar depois em "Esqueci minha senha".

A conta é criada num app secundário do Firebase, então a sua sessão não muda.

**Requisito:** a criação de contas precisa estar ligada no Firebase (Authentication > Configurações > Ações do usuário > **Ativar criação (inscrição)**). Sem isso, o CronOS mostra um aviso com esse caminho. Ligar é seguro neste projeto: uma conta nova não vê nada sem o documento em `admins`, que só quem tem Controle total cria, e a chave da API só funciona a partir dos endereços do site.

O e-mail de redefinição usa o modelo padrão do Firebase. Para trocar o remetente e o texto: Authentication > Modelos > Redefinição de senha.

### Remover

Tira o acesso ao painel na hora (se a pessoa estiver com o painel aberto, ele fecha). A conta de login continua existindo no Firebase; para apagar de vez, use Authentication > Usuários no console. Ninguém consegue remover o próprio acesso, então sempre sobra pelo menos um admin.

### Dono do sistema

A aba **Usuários** só aparece para quem tem Controle total; o Operador não cria nem gerencia contas.

O UID gravado em `config/owner` é o dono. Ele aparece com a etiqueta **Dono** e não tem botão Remover; as regras recusam a remoção mesmo fora do painel. Enquanto `config/owner` não existir, ninguém remove admin nenhum e a aba mostra um aviso. Como criar: veja **Acesso do CronUS**, passo 2.

### Bots da API (CronUS por REST)

A seção **Assistente** saiu da aba Usuários (fase 6). As regras de `bots/{uid}` continuam iguais, então o acesso do CronUS pela API segue funcionando. Para liberar ou remover um bot da API agora, use o console (Firestore > `bots/{uid}`, veja **Acesso do CronUS**). Para os assistentes que trabalham dentro do CronOS, prefira um usuário **Operador** com a frente certa.

### Testes

`tests/rules/fase2.test.js` cobre rodadas, prospecção nos leads, usuários e a proteção do dono (`cd tests && npm install && npm test`).

## Sites modelo (fase 3)

Para cada lead qualificado, o painel gera com um clique um rascunho de site: o template do nicho com a logo, as cores, os serviços e textos padrão já com o nome da empresa. Você aprova a mensagem e a prévia juntas. Nada é enviado sozinho.

### Fluxo

1. **Qualificação** (cartão da Prospecção ou gaveta do lead): Qualificado, Desqualificado (pede o motivo) ou Sem avaliação. Desqualificado não ganha prévia. Dá para aprovar um desqualificado mesmo assim, com confirmação.
2. **Formato**: Landing, Institucional ou Catálogo, com o motivo ao lado. "Site + sistema" não é formato de prévia: é assunto de reunião.
3. **Marca**: cores (`#rrggbb`), slogan, serviço principal e até 8 serviços. Fica no lead (`brand`). Nos leads de indústria, o painel chama esses campos de "Linha principal de produtos" e "Aplicações e segmentos atendidos" (veja Template `industria`).
4. **Kit**: logo e, no catálogo, até 24 produtos com categoria, descrição e foto. Fica em `leads/{id}/kit/marca`, fora do lead, para não pesar o painel. As imagens são convertidas para WebP (logo até 512 px, produtos até 480 px). O painel mostra o peso e avisa acima de 800 KB (o documento do Firestore aceita até 1 MB).
5. **Gerar site modelo**: só com o lead qualificado, formato escolhido e nome da empresa. O template sai do nicho do lead (veja "Qual template a prévia usa"). Cria a prévia, liga ao lead (`previewId`), registra no histórico e abre numa aba nova. "Gerar de novo" desativa a anterior (não apaga).
6. **Editar prévia**: todos os campos e os textos. Em branco, vale o texto padrão do template, mostrado em cinza. "Copiar logo e produtos do kit atual" atualiza as imagens.
7. **Aprovar**: na fila ou na rodada, aprovar grava `draft.previewId` e garante que a prévia está ativa.

### Link na mensagem

Escreva `{link}` no texto da mensagem para o endereço da prévia entrar no lugar ao copiar ou abrir o WhatsApp. Sem `{link}`, nada é anexado: a abordagem pergunta antes e o link vai depois, pelo botão **Copiar link**.

### Página pública `modelo/`

- Endereço: `https://cronwebstudio.com.br/modelo/?id=<id>` (id aleatório de 20 caracteres).
- Só abre prévia ativa. Id inválido, inexistente ou desativado mostra "Este rascunho não está disponível." sem revelar nada.
- `noindex`, `Disallow: /modelo/` no `robots.txt`, fora do `sitemap.xml`, CSP fechada, sem script inline e anti-iframe.
- Os botões da prévia não levam a lugar nenhum: mostram "No site final, este botão leva direto ao seu WhatsApp."
- A prévia não guarda contato, cidade, endereço, nota do Google nem motivos internos.

### Templates

- Cada template fica em `modelo/templates/<nome>/` com `template.js` (textos padrão e desenho) e `template.css`.
- Só carregam os nomes de `CRON_MODELO_TEMPLATES` em `modelo/templates/registry.js` (hoje `_base` e `industria`). Um nome fora da lista cai no `_base`.
- Textos padrão por formato, com os marcadores `{empresa}`, `{servicoPrincipal}` e `{servicos}`. Prioridade: texto da prévia, depois o padrão do template, depois o padrão do `_base`.
- Regras dos textos padrão: sem travessão, sem emoji, sem cidade, sem número, sem preço e sem dados inventados (anos de empresa, número de clientes, depoimentos, selos, certificações, prazos, garantias).

#### Qual template a prévia usa

- **Ao gerar**: `CRON_MODELO_TEMPLATE_FOR(nicho do lead)`, em `registry.js`. Primeiro o nome exato da lista; senão, o mapa por prefixo (`industria-...` vira `industria`, então `industria-maquinas`, `industria-moveis`, `industria-usinagem` e `industria-implementos` usam o template `industria`); senão, `_base`. O resultado é sempre um nome da lista.
- O bloco "Site modelo" do lead mostra **Modelo ao gerar: Indústria** (ou **Base**) antes de gerar. Isso não grava nada no lead.
- **Depois de gerar**: no **Editar prévia**, o seletor **Modelo** troca o template (grava o campo `template` da prévia). Ao trocar o modelo ou o formato, os textos em cinza passam a mostrar os padrões do template escolhido, e os rótulos mudam (no `industria`, "Serviços" vira "Aplicações e segmentos atendidos", por exemplo).

#### Template `industria`

Para indústrias de máquinas, equipamentos e implementos de pequeno e médio porte. Visual sóbrio e técnico, fotos sem corte (`object-fit: contain` sobre fundo neutro), cores só pelas variáveis do kit. A ação é sempre pedir orçamento: sem preço, sem carrinho.

Os campos da prévia são os mesmos de sempre; no `industria` eles significam:

| Campo | No template `industria` |
|---|---|
| `mainService` | Linha principal de produtos (ex.: "máquinas para panificação"). Alimenta `{servicoPrincipal}`. Sem ele, o texto usa "máquinas e equipamentos" (as aplicações não entram no lugar) |
| `services` (até 8 de 60) | Aplicações e segmentos atendidos (ex.: "Panificação industrial"). Seção "Aplicações"; sem nenhum, a seção some |
| `products` + `categories` (até 24 produtos, 12 categorias) | Linha de produtos, agrupada por categoria, com filtro a partir de 2 categorias. Produto sem categoria vai para "Outros produtos" |
| `products[].description` (até 160) | Ficha técnica curta (veja abaixo) |
| `texts.diferenciais` (até 6 de 120) | Diferenciais de fabricação |
| `texts.benefits` (até 6 de 120) | Passos de "Como pedir orçamento" (catálogo e institucional) |
| `texts.catalogTitle` / `catalogText` | Título e texto da linha de produtos |
| `texts.contactTitle` / `contactText` | Bloco de pedido de orçamento |

**Ficha técnica curta**: escreva a descrição do produto com uma especificação por linha, no padrão `Rótulo: valor`, até 4 linhas, tudo dentro dos 160 caracteres. O template mostra como lista de especificações. Exemplo:

```
Capacidade: 300 kg/h
Motor: 5 cv
Alimentação: trifásica
```

Se alguma linha não seguir o padrão (ou houver mais de 4), a descrição aparece como parágrafo. Linhas vazias são ignoradas. O `¶` continua proibido (o painel troca por espaço). Use só dados que a empresa informa; sem dado técnico, prefira uma frase curta.

Seções do catálogo, nesta ordem: topo, chamada principal (com a foto do primeiro produto que tiver imagem, ou a logo, ou o monograma), linha de produtos, aplicações, diferenciais de fabricação, como pedir orçamento, sobre, pedido de orçamento (formulário só visual: não envia nada; "Pedir orçamento deste modelo" marca o produto no formulário e rola até ele) e rodapé. O institucional troca a grade de produtos por um bloco "Linha principal"; a landing tem chamada, linha principal, aplicações, diferenciais e pedido de orçamento.

#### Novo nicho

1. Copie `modelo/templates/_base` (ou `industria`) para `modelo/templates/<nome>` e troque o nome em `CRON_MODELO.register('<nome>', ...)`. Use prefixo próprio nas classes do CSS (o CSS do `_base` também carrega na página).
2. Ajuste os textos padrão (regras acima) e o visual.
3. Em `registry.js`: acrescente o nome em `CRON_MODELO_TEMPLATES`, o nome legível em `CRON_MODELO_TEMPLATE_NAMES` e, se os códigos de nicho dos leads forem diferentes do nome, um prefixo em `PREFIX` (ex.: `['saude-', 'saude']`).
4. No `admin.html`, inclua o `template.js` novo logo depois dos outros templates (para o seletor e os textos em cinza do editor). O CSS do template não vai no painel.
5. Se o template precisar de rótulos próprios no editor, acrescente em `LABELS`, no `js/admin-modelos.js`.

### Modo demonstração

Abra `admin.html?demo` no computador (arquivo local ou `localhost`). Funciona mesmo com o Firebase configurado e não grava nada no banco.

### Testar as regras (opcional, no seu computador)

Precisa de Node 20 ou mais novo e Java 21 ou mais novo. Os testes usam o emulador local com um projeto fictício (`demo-cron`) e nunca tocam no banco real. O `npm test` sobe o emulador a partir da raiz do repositório (onde fica o `firebase.json`) e roda `crm`, `fase2`, `fase3` e `fase4`, cada um no seu processo:

```
cd tests
npm install
npm test
```

## Prospecção (aba "Prospecção" do painel)

O CronUS pesquisa empresas de um nicho, qualifica e deixa mensagens prontas. Você revisa, aprova e manda para o CRM. **Aprovar é sempre seu; nada é enviado sozinho.**

### Dados

- Coleção `rodadas`: `{ niche, nicheLabel, region (interna), criteria: { minRating, minReviews, siteStatusAccepted, requireContact }, funnel: { encontradas, notaMinima, avaliacoes, siteSemOuFraco, comContato, qualificadas }, status ('em_andamento' | 'concluida' | 'arquivada'), notes, createdBy ('admin' | 'cronus'), createdAt, updatedAt }`. Não se apaga rodada: arquiva.
- Os candidatos ficam em `leads` mesmo, com `origin: 'cronus'`, `batchId` (id da rodada) e `prospectState`: `pendente` | `aprovado` | `descartado`. Pendentes e descartados **não aparecem no CRM**, só na Prospecção. Não existe cópia de dados entre coleções.
- Mensagens sugeridas por canal: `drafts: { whatsapp, instagram, email }`. A escolhida e aprovada vai para `draft` (o mesmo campo do CRM). Motivo de descarte: `discardReason`.

### Como funciona

- **Rodadas**: lista com nicho, data, funil resumido e pendentes. Dentro da rodada: funil completo, candidatos por estado (pendentes, aprovados, descartados), mensagem por canal editável no próprio cartão.
- **Aprovar e mandar para o CRM**: o candidato entra no CRM em **Mensagem pronta** com a mensagem que está na tela já aprovada (sem mensagem, entra em **Novo**). O histórico registra a aprovação e a mudança de etapa.
- **Descartar**: motivo opcional. Dá para voltar o descartado para pendentes.
- **Seleção em lote**: marque vários e use a barra que aparece embaixo (Aprovar ou Descartar).
- **Fila de aprovação**: junta os candidatos pendentes com mensagem, de qualquer rodada, e os leads do CRM em Mensagem pronta ainda sem aprovação. Para os leads do CRM, aprovar só aprova a mensagem.
- **Nova rodada**: dá para criar à mão (nicho, região, critérios e funil). Normalmente quem cria é o CronUS (fase 4).

## Usuários (aba "Usuários" do painel)

Quem tem documento em `admins/{uid}` entra no CronOS. Cada usuário tem uma permissão, escolhida e alterada aqui mesmo, sem abrir o Firebase:

- **Controle total** (`role: 'admin'`, e também quem não tem `role`, como os documentos criados no console): faz tudo, inclusive excluir leads, projetos e prévias e gerenciar usuários e permissões.
- **Operador** (`role: 'assistente'`): faz tudo, menos excluir. Não apaga nada (as regras recusam) e não gerencia usuários nem bots. Os botões de excluir e de gerenciar usuários nem aparecem.

Opcionalmente, cada usuário tem uma **frente** (Gerente, Prospecção, Atendimento ou Financeiro; veja **CronOS: frentes** e **Documentos PDF no card do lead**).

### Alterar a permissão

**Editar** na lista: troque entre Controle total e Operador e escolha a frente. Vale na hora, inclusive com a pessoa logada. Ninguém muda a própria permissão, o dono fica sempre com Controle total e, sem `config/owner`, ninguém rebaixa ninguém (mesma trava da remoção).

### Adicionar

Na gaveta: nome, e-mail, permissão, frente e a **senha**, definida ali mesmo (duas vezes, com "Mostrar senha"). A pessoa já entra com esse e-mail e essa senha. Guarde a senha no cofre; ela não fica salva no CronOS e nunca vai para o chat. A pessoa pode trocar depois em "Esqueci minha senha".

A conta é criada num app secundário do Firebase, então a sua sessão não muda.

**Requisito:** a criação de contas precisa estar ligada no Firebase (Authentication > Configurações > Ações do usuário > **Ativar criação (inscrição)**). Sem isso, o CronOS mostra um aviso com esse caminho. Ligar é seguro neste projeto: uma conta nova não vê nada sem o documento em `admins`, que só quem tem Controle total cria, e a chave da API só funciona a partir dos endereços do site.

O e-mail de redefinição usa o modelo padrão do Firebase. Para trocar o remetente e o texto: Authentication > Modelos > Redefinição de senha.

### Remover

Tira o acesso ao painel na hora (se a pessoa estiver com o painel aberto, ele fecha). A conta de login continua existindo no Firebase; para apagar de vez, use Authentication > Usuários no console. Ninguém consegue remover o próprio acesso, então sempre sobra pelo menos um admin.

### Dono do sistema

A aba **Usuários** só aparece para quem tem Controle total; o Operador não cria nem gerencia contas.

O UID gravado em `config/owner` é o dono. Ele aparece com a etiqueta **Dono** e não tem botão Remover; as regras recusam a remoção mesmo fora do painel. Enquanto `config/owner` não existir, ninguém remove admin nenhum e a aba mostra um aviso. Como criar: veja **Acesso do CronUS**, passo 2.

### Bots da API (CronUS por REST)

A seção **Assistente** saiu da aba Usuários (fase 6). As regras de `bots/{uid}` continuam iguais, então o acesso do CronUS pela API segue funcionando. Para liberar ou remover um bot da API agora, use o console (Firestore > `bots/{uid}`, veja **Acesso do CronUS**). Para os assistentes que trabalham dentro do CronOS, prefira um usuário **Operador** com a frente certa.

### Testes

`tests/rules/fase2.test.js` cobre rodadas, prospecção nos leads, usuários e a proteção do dono (`cd tests && npm install && npm test`).

## Sites modelo (fase 3)

Para cada lead qualificado, o painel gera com um clique um rascunho de site: o template do nicho com a logo, as cores, os serviços e textos padrão já com o nome da empresa. Você aprova a mensagem e a prévia juntas. Nada é enviado sozinho.

### Fluxo

1. **Qualificação** (cartão da Prospecção ou gaveta do lead): Qualificado, Desqualificado (pede o motivo) ou Sem avaliação. Desqualificado não ganha prévia. Dá para aprovar um desqualificado mesmo assim, com confirmação.
2. **Formato**: Landing, Institucional ou Catálogo, com o motivo ao lado. "Site + sistema" não é formato de prévia: é assunto de reunião.
3. **Marca**: cores (`#rrggbb`), slogan, serviço principal e até 8 serviços. Fica no lead (`brand`).
4. **Kit**: logo e, no catálogo, até 24 produtos com categoria, descrição e foto. Fica em `leads/{id}/kit/marca`, fora do lead, para não pesar o painel. As imagens são convertidas para WebP (logo até 512 px, produtos até 480 px). O painel mostra o peso e avisa acima de 800 KB (o documento do Firestore aceita até 1 MB).
5. **Gerar site modelo**: só com o lead qualificado, formato escolhido e nome da empresa. Cria a prévia, liga ao lead (`previewId`), registra no histórico e abre numa aba nova. "Gerar de novo" desativa a anterior (não apaga).
6. **Editar prévia**: todos os campos e os textos. Em branco, vale o texto padrão do template, mostrado em cinza. "Copiar logo e produtos do kit atual" atualiza as imagens.
7. **Aprovar**: na fila ou na rodada, aprovar grava `draft.previewId` e garante que a prévia está ativa.

### Link na mensagem

Escreva `{link}` no texto da mensagem para o endereço da prévia entrar no lugar ao copiar ou abrir o WhatsApp. Sem `{link}`, nada é anexado: a abordagem pergunta antes e o link vai depois, pelo botão **Copiar link**.

### Página pública `modelo/`

- Endereço: `https://cronwebstudio.com.br/modelo/?id=<id>` (id aleatório de 20 caracteres).
- Só abre prévia ativa. Id inválido, inexistente ou desativado mostra "Este rascunho não está disponível." sem revelar nada.
- `noindex`, `Disallow: /modelo/` no `robots.txt`, fora do `sitemap.xml`, CSP fechada, sem script inline e anti-iframe.
- Os botões da prévia não levam a lugar nenhum: mostram "No site final, este botão leva direto ao seu WhatsApp."
- A prévia não guarda contato, cidade, endereço, nota do Google nem motivos internos.

### Templates

- Cada template fica em `modelo/templates/<nome>/` com `template.js` (textos padrão e desenho) e `template.css`.
- Só carregam os nomes de `modelo/templates/registry.js`. A prévia usa o template com o nome do nicho do lead, se ele estiver na lista; senão, `_base`.
- Textos padrão por formato, com os marcadores `{empresa}`, `{servicoPrincipal}` e `{servicos}`. Prioridade: texto da prévia, depois o padrão do template, depois o padrão do `_base`.
- **Novo nicho**: copie `modelo/templates/_base` para `modelo/templates/<nicho>` (o mesmo código usado no campo Nicho do lead, ex.: `industria-moveis`), troque o nome em `CRON_MODELO.register('<nicho>', ...)`, ajuste os textos padrão e o visual e acrescente o nome em `registry.js`. Para os textos padrão aparecerem como sugestão na edição do painel, inclua também o `template.js` novo no `admin.html`, logo depois do `_base`.
- Regras dos textos padrão: sem travessão, sem emoji, sem cidade, sem preço e sem dados inventados (anos de empresa, número de clientes, depoimentos, selos).

### Modo demonstração

- Painel: `admin.html?demo` já traz leads com prévia (três no `_base` e quatro no `industria`), um desqualificado e um sem avaliação. As prévias geradas no demo ficam no navegador (`localStorage`).
- Página, template `_base`: `modelo/?demo=demoLanding000000001`, `modelo/?demo=demoInstitucional001` ou `modelo/?demo=demoCatalogo00000001` (só no computador).
- Página, template `industria`: `modelo/?demo=demoIndustriaCat0001` (catálogo com 24 produtos em 12 categorias, logo e fichas), `modelo/?demo=demoIndustriaUm00001` (1 produto, sem logo, sem foto, sem aplicações), `modelo/?demo=demoIndustriaInst001` (institucional) e `modelo/?demo=demoIndustriaLand001` (landing).

### Exclusão completa

Excluir um lead apaga também o histórico, o kit, o índice privado e todas as prévias dele (as listadas no índice e as antigas que ainda têm `leadId`).

### Índice privado das prévias

Desde a fase 4, a ligação entre lead e prévia fica em `leads/{id}/previews/{pid}` (com o nicho e o motivo do formato), que só admin e CronUS leem. O documento público em `previews/{pid}` não tem `leadId`, `niche` nem `formatReason`. O motivo do formato editado no painel é salvo no lead.

### Testes

`tests/rules/fase3.test.js` cobre prévias (público e admin), o índice privado, kit e os campos novos do lead.

## Acesso do CronUS (fase 4)

O CronUS grava a prospecção direto no Firestore, pela API REST, com uma conta própria de Authentication. Ele não entra no painel e não tem acesso de admin. O que ele pode e não pode está nas regras (`isBot()`) e na lista do passo 2 deste arquivo.

### Passos no console, nesta ordem

1. **Publicar as regras e fazer o merge, um logo depois do outro.** Firestore > Regras > cole o `firestore.rules` desta versão > Publicar; em seguida, merge do PR (o GitHub Pages publica em um ou dois minutos). As regras novas e o painel novo dependem um do outro: o painel antigo grava `leadId`, `niche` e `formatReason` na prévia e os produtos como lista de objetos, que as regras novas recusam; o painel novo grava a prévia sem esses campos e os produtos em listas paralelas, que as regras antigas recusam. No intervalo entre os dois, **Gerar site modelo, editar prévia e salvar kit ficam indisponíveis** (leads, CRM e prospecção continuam funcionando). Faça num momento sem uso e, depois do merge, recarregue o painel com Ctrl+Shift+R (ou Cmd+Shift+R) para não ficar com o JS antigo em cache.
2. **Criar `config/owner`.** Firestore > Iniciar coleção `config` > ID do documento `owner` > campos `uid` (string, o seu UID, o mesmo do seu documento em `admins`) e `createdAt` (timestamp, agora) > Salvar. Este é o único jeito de criar: pelo app ninguém cria, altera ou apaga esse documento, nem um admin (senão outro admin poderia se gravar como dono antes de você). Confira o UID antes de salvar. Enquanto ele não existir, ninguém remove admin.
3. **Criar a conta do bot.** Authentication > Usuários > Adicionar usuário, com um e-mail só dele (ex.: um alias do seu e-mail) e uma senha longa gerada pelo gerenciador de senhas. A senha vai direto para o cofre e para a configuração do CronUS. Não cole a senha no chat, no repositório, em PR nem em comentário. Copie o UID.
4. **Liberar o bot.** No painel, aba Usuários > Assistente > Liberar assistente > cole o UID, nome `CronUS` e o e-mail. (Pelo console também funciona: coleção `bots`, documento = UID, campos `name`, `email`, `role` = `bot`.)
5. **Conferir.** Entre em https://os.cronwebstudio.com com a conta do bot: o painel deve recusar ("sem acesso"). Saia em seguida.

### Login (REST)

A chave web é a `apiKey` de `js/firebase-config.js`. Recomendado: no Google Cloud Console > APIs e serviços > Credenciais, crie uma **chave separada para o bot**, restrita às APIs "Identity Toolkit API" e "Token Service API". A chave do site normalmente fica restrita por referenciador HTTP (`cronwebstudio.com.br/*`) e um servidor sem `Referer` recebe `API_KEY_HTTP_REFERRER_BLOCKED`.

Entrar (o token dura 1 hora):

```bash
curl -s -X POST "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=$CHAVE_BOT" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$CRONUS_EMAIL\",\"password\":\"$CRONUS_SENHA\",\"returnSecureToken\":true}"
# resposta: idToken, refreshToken, expiresIn, localId (UID)
```

Renovar sem senha:

```bash
curl -s -X POST "https://securetoken.googleapis.com/v1/token?key=$CHAVE_BOT" \
  -d "grant_type=refresh_token&refresh_token=$REFRESH_TOKEN"
# resposta: id_token, refresh_token
```

`$CRONUS_EMAIL` e `$CRONUS_SENHA` vêm do cofre, como variáveis de ambiente. Nunca em arquivo versionado.

**App Check:** hoje não está ativado. Se um dia for imposto no Firestore, o CronUS vai precisar de um token de depuração do App Check (App Check > Apps > Gerenciar tokens de depuração) enviado no cabeçalho `X-Firebase-AppCheck`. Ative só depois de configurar isso.

### Gravações (REST)

Base: `https://firestore.googleapis.com/v1/projects/cron-91280/databases/(default)/documents`. Todas as chamadas levam `Authorization: Bearer $ID_TOKEN`.

Use sempre `:commit`. Ele aceita várias gravações juntas (tudo ou nada) e o `setToServerValue: REQUEST_TIME`, que é o que as regras exigem em `createdAt` e `updatedAt`. IDs novos: 20 caracteres de `A-Z a-z 0-9`, gerados pelo CronUS.

```bash
curl -s -X POST "$BASE:commit" -H "Authorization: Bearer $ID_TOKEN" \
  -H "Content-Type: application/json" -d @gravacao.json
```

**1. Rodada nova**

```json
{ "writes": [{
  "update": { "name": "projects/cron-91280/databases/(default)/documents/rodadas/ID_RODADA",
    "fields": {
      "niche": { "stringValue": "industria-moveis" },
      "nicheLabel": { "stringValue": "Indústria de móveis" },
      "region": { "stringValue": "Norte do Paraná" },
      "status": { "stringValue": "em_andamento" },
      "createdBy": { "stringValue": "cronus" } } },
  "currentDocument": { "exists": false },
  "updateTransforms": [
    { "fieldPath": "createdAt", "setToServerValue": "REQUEST_TIME" },
    { "fieldPath": "updatedAt", "setToServerValue": "REQUEST_TIME" } ]
}]}
```

**2. Atualizar o funil da rodada** (o CronUS pode marcar `concluida`, nunca `arquivada`)

```json
{ "writes": [{
  "update": { "name": ".../documents/rodadas/ID_RODADA",
    "fields": { "funnel": { "mapValue": { "fields": {
      "encontradas": { "integerValue": "40" }, "qualificadas": { "integerValue": "6" } } } },
      "status": { "stringValue": "concluida" } } },
  "updateMask": { "fieldPaths": ["funnel", "status"] },
  "currentDocument": { "exists": true },
  "updateTransforms": [{ "fieldPath": "updatedAt", "setToServerValue": "REQUEST_TIME" }]
}]}
```

**3. Lead novo** (sempre `origin` e `createdBy` = `cronus`, `status` = `novo` ou `mensagem_pronta`, `prospectState` = `pendente`; a mensagem nasce sem aprovação)

```json
{ "writes": [{
  "update": { "name": ".../documents/leads/ID_LEAD",
    "fields": {
      "origin": { "stringValue": "cronus" },
      "createdBy": { "stringValue": "cronus" },
      "status": { "stringValue": "mensagem_pronta" },
      "prospectState": { "stringValue": "pendente" },
      "company": { "stringValue": "Nome da empresa" },
      "niche": { "stringValue": "industria-moveis" },
      "batchId": { "stringValue": "ID_RODADA" },
      "whatsapp": { "stringValue": "43999999999" },
      "sources": { "mapValue": { "fields": { "whatsapp": { "stringValue": "google_maps" } } } },
      "drafts": { "mapValue": { "fields": { "whatsapp": { "stringValue": "Texto da abordagem" } } } },
      "draft": { "mapValue": { "fields": {
        "channel": { "stringValue": "whatsapp" }, "text": { "stringValue": "Texto da abordagem" } } } } } },
  "currentDocument": { "exists": false },
  "updateTransforms": [{ "fieldPath": "createdAt", "setToServerValue": "REQUEST_TIME" }]
}]}
```

Os valores acima são só o formato. Grave apenas dados encontrados de verdade, com a fonte em `sources`.

**4. Atualizar um lead do CronUS** (só campos da lista do bot; sempre com `updateMask`)

```json
{ "writes": [{
  "update": { "name": ".../documents/leads/ID_LEAD",
    "fields": { "qualification": { "stringValue": "qualificado" },
      "format": { "stringValue": "catalogo" }, "formatReason": { "stringValue": "Motivo curto" } } },
  "updateMask": { "fieldPaths": ["qualification", "format", "formatReason"] },
  "currentDocument": { "exists": true },
  "updateTransforms": [{ "fieldPath": "updatedAt", "setToServerValue": "REQUEST_TIME" }]
}]}
```

**5. Registro no histórico**

```json
{ "writes": [{
  "update": { "name": ".../documents/leads/ID_LEAD/interacoes/ID_INTERACAO",
    "fields": { "type": { "stringValue": "nota" }, "text": { "stringValue": "O que aconteceu" },
      "channel": { "stringValue": "" }, "from": { "stringValue": "" }, "to": { "stringValue": "" },
      "createdBy": { "stringValue": "cronus" } } },
  "currentDocument": { "exists": false },
  "updateTransforms": [{ "fieldPath": "createdAt", "setToServerValue": "REQUEST_TIME" }]
}]}
```

**6. Kit da marca** (documento sempre `marca`; logo e fotos em WebP base64)

Os produtos vão em **quatro listas paralelas do mesmo tamanho** (até 24): o produto `i` é `names[i]`, `descriptions[i]`, `categories[i]` e `images[i]`. Nome obrigatório (até 60 caracteres), descrição até 160, categoria até 40, foto vazia ou `data:image/(webp|png|jpeg);base64,...`, todas as fotos somadas até 720 mil caracteres. Nenhum texto pode ter `¶`. O mesmo formato vale para os produtos da prévia.

```json
{ "writes": [{
  "update": { "name": ".../documents/leads/ID_LEAD/kit/marca",
    "fields": { "logo": { "stringValue": "data:image/webp;base64,..." },
      "products": { "mapValue": { "fields": {
        "names": { "arrayValue": { "values": [{ "stringValue": "Mesa Aurora" }, { "stringValue": "Cadeira Lis" }] } },
        "descriptions": { "arrayValue": { "values": [{ "stringValue": "Madeira maciça" }, { "stringValue": "" }] } },
        "categories": { "arrayValue": { "values": [{ "stringValue": "Mesas" }, { "stringValue": "Cadeiras" }] } },
        "images": { "arrayValue": { "values": [{ "stringValue": "data:image/webp;base64,..." }, { "stringValue": "" }] } } } } },
      "categories": { "arrayValue": { "values": [{ "stringValue": "Mesas" }, { "stringValue": "Cadeiras" }] } },
      "updatedBy": { "stringValue": "cronus" } } },
  "updateTransforms": [{ "fieldPath": "updatedAt", "setToServerValue": "REQUEST_TIME" }]
}]}
```

**7. Prévia, índice privado e ligação no lead** (num commit só; nada de `leadId`, `niche` ou `formatReason` no documento público)

```json
{ "writes": [
  { "update": { "name": ".../documents/previews/ID_PREVIA",
      "fields": { "template": { "stringValue": "_base" }, "format": { "stringValue": "catalogo" },
        "companyName": { "stringValue": "Nome da empresa" }, "tagline": { "stringValue": "" },
        "mainService": { "stringValue": "Serviço principal" },
        "services": { "arrayValue": { "values": [{ "stringValue": "Serviço" }] } },
        "primaryColor": { "stringValue": "#112233" }, "secondaryColor": { "stringValue": "#ffffff" },
        "logo": { "stringValue": "" }, "categories": { "arrayValue": {} },
        "products": { "mapValue": { "fields": { "names": { "arrayValue": {} }, "descriptions": { "arrayValue": {} },
          "categories": { "arrayValue": {} }, "images": { "arrayValue": {} } } } },
        "texts": { "mapValue": {} }, "active": { "booleanValue": false },
        "createdBy": { "stringValue": "cronus" } } },
    "currentDocument": { "exists": false },
    "updateTransforms": [
      { "fieldPath": "createdAt", "setToServerValue": "REQUEST_TIME" },
      { "fieldPath": "updatedAt", "setToServerValue": "REQUEST_TIME" } ] },
  { "update": { "name": ".../documents/leads/ID_LEAD/previews/ID_PREVIA",
      "fields": { "niche": { "stringValue": "industria-moveis" }, "formatReason": { "stringValue": "Motivo curto" } } },
    "currentDocument": { "exists": false },
    "updateTransforms": [{ "fieldPath": "createdAt", "setToServerValue": "REQUEST_TIME" }] },
  { "update": { "name": ".../documents/leads/ID_LEAD", "fields": { "previewId": { "stringValue": "ID_PREVIA" } } },
    "updateMask": { "fieldPaths": ["previewId"] },
    "currentDocument": { "exists": true },
    "updateTransforms": [{ "fieldPath": "updatedAt", "setToServerValue": "REQUEST_TIME" }] }
]}
```

A prévia do CronUS pode nascer inativa (`active: false`); quem ativa e aprova é você, no painel.

### Checar duplicado antes de criar

```bash
curl -s -X POST "$BASE:runQuery" -H "Authorization: Bearer $ID_TOKEN" -H "Content-Type: application/json" -d '{
  "structuredQuery": {
    "from": [{ "collectionId": "leads" }],
    "where": { "fieldFilter": { "field": { "fieldPath": "whatsapp" }, "op": "EQUAL", "value": { "stringValue": "43999999999" } } },
    "limit": 1 } }'
```

Repita com `instagram`, `cnpj` ou `googleMapsUrl` quando houver. Resposta com `document` = já existe: atualize (se for lead do CronUS) ou pule.

### Erros comuns

- `PERMISSION_DENIED`: campo fora da lista do bot, `status` ou `prospectState` não permitido, lead que não é do CronUS, mensagem já aprovada ou enviada, `createdAt`/`updatedAt` sem `REQUEST_TIME`, falta do `updateMask` (sem ele o REST substitui o documento inteiro e as regras recusam), um `¶` em algum texto, número no lugar de texto, ou produtos fora do formato de listas paralelas.
- `UNAUTHENTICATED`: token vencido; renove com o `refreshToken`.

### Prévias antigas

As prévias criadas antes desta versão (se houver) ainda têm `leadId`, `niche` e `formatReason` no documento público e os produtos como lista de objetos. O painel remove os três campos sempre que a prévia é salva, ativada ou desativada, e continua achando as antigas pelo `leadId` para listar e para a exclusão completa. A página `modelo/` abre os dois formatos de produto. No update, as regras conferem só os campos alterados, então desativar uma prévia antiga funciona sem regravar os produtos; salvar pelo editor regrava no formato novo. Para limpar de vez: no painel, abra cada prévia ativa e salve (ou gere de novo). Não há script de migração em massa, de propósito.

### Outros ajustes desta fase

- `.nojekyll` na raiz: o GitHub Pages serve os arquivos como estão.
- `robots.txt` com `Disallow: /tests/`.
- Os testes de regras rodam só no emulador, nunca no Firestore real: `cd tests && npm install && npm test` (precisa de Node 20 ou mais novo e Java 21 ou mais novo; veja `tests/README.md`). Os quatro arquivos rodam cada um no seu processo. O GitHub Actions roda a mesma suíte a cada push que mexe nas regras ou nos testes (`.github/workflows/regras.yml`). `tests/rules/fase4.test.js` cobre o acesso do CronUS, o dono, a privacidade das prévias e os documentos no limite do orçamento de expressões.

## CronOS: metas

A aba **CronOS** (metas do mês; no menu lateral, **Dashboard**) é a primeira do painel. Ela parte de uma meta de vendas por mês e mostra quantas abordagens, respostas, reuniões e propostas o mês pede, onde cada etapa deveria estar hoje e se o ritmo está bom.

### Como funciona

- **Meta**: número de vendas do mês, em `metas/{AAAA-MM}` (`vendas` de 1 a 50; `valor` em reais e `nota`, opcionais). Sem documento no mês, a tela usa a meta mais recente de um mês anterior (ou 3, se não houver nenhuma) e avisa. O primeiro ajuste do mês cria o documento. O seletor grava uma vez, cerca de 600 ms depois do último clique.
- **Quem edita**: só o dono (`config/owner.uid`) altera a meta, a meta em reais, as taxas iniciais e os feriados. Para os outros admins o seletor fica desabilitado com a dica "Só o dono do sistema altera a meta.". Sem `config/owner`, ninguém altera.
- **Venda**: lead com etapa Fechado e `funnelAt.fechado` dentro do mês, de qualquer origem (inclusive do site). Se o lead sair de Fechado, deixa de contar, mas a data fica guardada. Venda reaberta e fechada de novo conta no mês do último fechamento.
- **Funil** (abordagens, respostas, reuniões, propostas e as taxas): só leads com `funnelAt.abordado`, ou seja, prospecção. Lead que chegou pelo site nunca ganha `abordado`, então conta em Vendas e não no funil.
- **Abordagem** é a primeira mensagem de cada lead. Follow-ups não contam. **Reunião** conta quando é marcada (`funnelAt.reuniao`), não pela data da reunião.
- **Mês e dias úteis**: hora local do navegador. Dias úteis são segunda a sexta, menos os feriados. Hoje conta como decorrido se for útil. No último dia útil, o número do dia mostra o total que falta.
- **Taxas**: dos últimos 90 dias (resposta = respondeu / abordado; reunião = reuniao / respondeu; proposta = proposta / reuniao; venda = fechado / proposta). Com menos de 100 abordagens ou 5 propostas em 90 dias (ajustável), a tela usa as **taxas iniciais** (15%, 35%, 60%, 30%) e explica por quê. Taxa zero ou sem base usa a inicial daquela etapa.
- **Metas por etapa**: de baixo para cima, arredondando para cima (propostas = vendas / taxa de venda, e assim por diante).
- **Ritmo**: esperado = meta da etapa × dias úteis decorridos / total. O semáforo usa a etapa mais atrasada entre as quatro primeiras (Vendas fica de fora): no ritmo a partir de 100% do esperado, um pouco atrás de 80% a 99%, atrás abaixo disso.
- Cada cartão abre o CRM só com os leads que entraram na conta (`#crm?ver=metas-abordagens`, `-respostas`, `-reunioes`, `-propostas`, `-vendas`).
- A tela se atualiza sozinha quando um lead, a meta ou a configuração mudam, e a cada 10 minutos (virada do dia e do mês).

### Campos novos em `leads`

- `funnelAt`: mapa com a **primeira** data em que o lead chegou em cada etapa (`abordado`, `respondeu`, `reuniao`, `proposta`, `fechado`, `perdido`). O CronOS só acrescenta as chaves que faltam, nunca sobrescreve. A exceção é `fechado`: ao entrar em Fechado vindo de outra etapa, ele ganha a data atual. Mover para uma etapa preenche as anteriores que faltarem (ex.: ir direto para Reunião marcada grava `respondeu` e `reuniao` com a mesma data).
- `valor`: valor do projeto em reais (0 a 10.000.000). Ao mover para Fechado, o CronOS pergunta (opcional; aceita 4.500, 4500 ou 4.500,00). Também dá para editar na ficha do lead.
- `linkedin` passa a ser canal aceito.

### Configurar metas (engrenagem)

Só o dono grava. Meta do mês em reais e nota; taxas iniciais; histórico mínimo; feriados (até 30 datas `AAAA-MM-DD`, que substituem a lista padrão de feriados nacionais de 2026 e 2027). Fica em `cronos/config`. Sem o documento, valem os padrões do código.

**Preencher histórico do funil**: para cada lead, junta as datas conhecidas (mudanças de etapa no histórico, mensagens enviadas, `draft.sentAt` e a etapa atual com `stageAt`), aplica a mesma tabela do funil em ordem cronológica e grava só as datas que faltam. Mostra o progresso ("120 de 300") e um resumo ("N leads atualizados, M sem dados de etapa, K recusados pelo banco"). Se o banco recusar um lote (um lead antigo com campo fora da validação atual), regrava aquele lote um por um, segue com os outros e lista os recusados para abrir e conferir; nada é apagado para fazer passar. Pode rodar de novo: a segunda vez não muda nada. O valor das vendas antigas não é inventado: a gaveta lista as **Vendas sem valor** para preencher à mão.

### Ordem de publicação

1. **Antes do merge**: publique o `firestore.rules` novo no console (Firestore > Regras > colar > Publicar). Ele aceita tudo o que o painel atual grava.
2. Faça o merge.
3. Confira que `config/owner` existe com o seu UID (Firestore > Dados > `config/owner`, campo `uid`).
4. Abra o CronOS, engrenagem da aba CronOS, **Preencher histórico do funil**.
5. Ajuste a meta do mês no seletor.

### Leitura pelos assistentes (`data-metric`)

Os números principais da aba CronOS (metas) têm `data-metric` com o valor cru em `data-value`. Estes nomes são estáveis:

| `data-metric` | `data-value` |
|---|---|
| `meta-vendas` | meta de vendas do mês |
| `vendas-realizado`, `vendas-meta` | vendas no mês e a meta |
| `abordagens-realizado`, `abordagens-meta` | abordagens no mês e a meta calculada |
| `abordagens-por-dia` | abordagens por dia útil até o fim do mês (no último dia útil, o total que falta) |
| `situacao` | `good`, `warn` ou `bad` |
| `dias-uteis-restantes` | dias úteis que faltam no mês |
| `base-taxas` | `real` (últimos 90 dias) ou `inicial` |
| `candidatos-aprovados` | % de candidatos aprovados no mês (só quando há candidatos) |
| `receita-realizado` | soma do valor das vendas do mês (só com meta em reais) |

### Limites conhecidos

- Follow-ups não contam como abordagem.
- "Candidatos aprovados" só existe para leads que entraram pela prospecção (criados pela conta do assistente via API).
- Atribuição por assistente e "mensagens enviadas sem edição" ficaram para depois.
- No cadastro manual, as datas do funil são a hora da gravação (as regras só aceitam essa hora na criação). Datas antigas entram pelo **Preencher histórico do funil**.
- As contas rodam no navegador sobre todos os leads carregados. Com muitos milhares de leads, vale mover para uma consulta por período.

### Modo demonstração

`admin.html?demo` (no computador) mostra a aba CronOS (metas) com dados de exemplo do mês atual. `admin.html?demo&hoje=2026-12-14` simula outro dia (ex.: virada do mês). O parâmetro `hoje` só funciona no demo.

## CronOS: frentes

A operação tem três frentes, cada uma com um assistente. Nada é enviado sozinho: toda mensagem passa pela sua aprovação.

### Quem faz o quê

- **CronUS** (gerente): implementações, análises e supervisão. Não pega leads.
- **Cron Prospecção**: pesquisa e qualifica empresas e cadastra leads (origem **Prospecção**, responsável `prospeccao`, em lotes de 20 por padrão). Entrega dados, fatos concretos da empresa (`fitReason`) e o formato sugerido. Não conversa com ninguém.
- **Cron Atendimento**: quando a fila chega ao mínimo (10 por padrão), usa **Assumir lote**, escreve a abertura e a prévia e conduz a conversa. Envio de WhatsApp só com a sua aprovação. Também assume e aborda por e-mail os leads da visão Só e-mail (envio fora do painel, de contato@cronwebstudio.com).

Caminho de um lead: cadastro (Prospecção) > **Marcar pronto** (`funnelAt.pronto`) > fila do atendimento > **Assumir** (`owner: atendimento`, `funnelAt.assumido`) > abertura aprovada por você > **Passar para o Pedro** quando o lead demonstra interesse. Leads do site ficam com você (`pedro`) e nunca entram na fila. Não há etapa nova: o lead fica em **Novo** até o Atendimento escrever a abertura.

Cada passagem grava uma interação `passagem` no histórico (de, para e o resumo), com o `uid` de quem fez.

### Estados da frente (`data-fila`)

| Estado | Condição |
|---|---|
| `prospeccao` | responsável `prospeccao`, sem `pronto`, etapa aberta |
| `pronto` (fila do atendimento) | `pronto` presente, sem `assumido`, etapa Novo |
| `atendimento` | responsável `atendimento`, etapa aberta, fora da fila |
| `pedro` | responsável `pedro`, etapa aberta |
| `sem-responsavel` | etapa aberta e responsável vazio ou fora da lista |
| `encerrado` | Fechado ou Perdido |

Conferidos nesta ordem: encerrado, pronto, responsável. Candidatos pendentes e descartados da aba Prospecção (API) ficam fora.

**Filtros no CRM:** `#crm?resp=prospeccao|atendimento|pedro|sem` e `#crm?fila=prospeccao|pronto|atendimento|pedro|sem-responsavel|encerrado`, combináveis com os outros. Visões rápidas: `#crm?ver=fila-atendimento` (mais antigos primeiro), `ver=meus-prospeccao` e `ver=meus-atendimento`.

**Marcadores:** cada cartão e linha do CRM tem `data-id`, `data-owner`, `data-fila`, `data-stage` e `data-origin`. O `<body>` tem `data-papel` (`admin` ou `assistente`) e `data-frente` da conta logada. As ações da ficha têm `data-action` estável: `marcar-pronto`, `assumir`, `devolver-prospeccao`, `passar-pedro`; na aba CronOS, `assumir-lote`; no cadastro, `cadastrar-pronto`.

### Qualificação mínima para "pronto"

Empresa (2 ou mais caracteres), cidade, estado, nicho, canal com o contato daquele canal (WhatsApp pede WhatsApp ou telefone; Instagram pede Instagram; E-mail pede e-mail ou e-mail da empresa; LinkedIn pede LinkedIn), um link de verificação (site, Google Maps, Instagram, LinkedIn da empresa ou Facebook), situação do site e o motivo de encaixe com 20 ou mais caracteres. Sem nome do contato, só avisa. Faltando algo, o CronOS lista o que falta e não grava. As regras conferem uma versão mais leve (empresa, cidade, canal, motivo de 20 caracteres e algum contato) só quando `pronto` muda.

### Duplicados

No cadastro, no **Cadastrar e marcar pronto** e ao salvar mudanças nesses campos, o CronOS compara com todos os leads carregados (inclusive candidatos, descartados, perdidos e fechados): empresa (sem acento, pontuação e sufixos como Ltda, ME, EPP, Eireli, S/A), WhatsApp e telefones (só dígitos, sem o 55), Instagram (sem @), CNPJ, Google Maps (sem parâmetros de rastreio) e domínio do site (sem www). Aparece "Já existe: empresa, etapa, com responsável" com **Abrir lead** (`data-duplicado="1"`, `data-dup-id`). Operador não segue; Controle total segue depois de confirmar.

### Aba CronOS: seção Frentes

Prospecção (em pesquisa, prontos no mês, lote), Fila do atendimento (prontos sobre o mínimo, o mais antigo, "Fila pronta para o atendimento" ou "Faltam N para o mínimo", aviso de fila parada e **Assumir lote**), Em atendimento (total, mensagens esperando você, abordados no mês que passaram pela fila, em conversa), Com o Pedro (total, reuniões e propostas abertas) e Sem responsável. Cada número abre o CRM filtrado.

**Assumir lote** pega os prontos mais antigos (até o tamanho do lote) e grava o mesmo que o **Assumir** da ficha, em lote. Abaixo do mínimo, pede confirmação. Se o banco recusar um lote, regrava um por um e lista os recusados.

`data-metric` novos (valor cru em `data-value`): `fila-prospeccao`, `fila-atendimento`, `fila-minima`, `fila-pronta` (1 ou 0), `fila-mais-antiga-dias`, `fila-parada` (1 ou 0), `lote-atendimento`, `lote-prospeccao`, `prospeccao-prontos-mes`, `em-atendimento`, `atendimento-aguardando-aprovacao`, `atendimento-abordados-mes`, `com-pedro`, `sem-responsavel`. Os da fase 5 não mudaram.

### Configuração

Engrenagem da aba CronOS, grupo **Frentes** (só o dono): fila mínima (1 a 100, padrão 10), lote do atendimento (1 a 50, padrão 10), lote da prospecção (1 a 100, padrão 20) e dias para a fila ser considerada parada (1 a 30, padrão 3). Fica em `cronos/config.frentes`.

### Organizar frentes (migração)

Na mesma gaveta, só para o dono: **Simular** mostra a tabela (lead, campo, de, para, motivo) e **Aplicar** grava. Pode rodar de novo; a segunda vez não muda nada. Nunca apaga campo, não mexe em `notes` nem em etapa. Regras, em ordem:

1. Notas dos bots (convenção provisória): `[Prospecção] DD/MM/AAAA HH:MM pronto para atendimento` grava `funnelAt.pronto` com essa data (horário de Brasília; vale a mais recente); `[Atendimento] DD/MM/AAAA HH:MM assumido` grava `funnelAt.assumido` e, se o responsável ainda for `prospeccao`, troca para `atendimento`. Lead `manual` com responsável `prospeccao` ou `atendimento` e nota `[Prospecção]` passa para a origem `prospeccao`.
2. Responsável vazio: candidato da API vai para `prospeccao`; lead do site para `pedro`; leads `cronus` e `prospeccao` em Novo, Mensagem pronta, Abordado, Respondeu, Em conversa ou Perdido para `atendimento`, e em Reunião, Proposta ou Fechado para `pedro`; `manual` e `indicacao` para `pedro`.
3. Lead da API já aprovado, em Novo, que vai para `atendimento` ganha `funnelAt.assumido` com a data da etapa, para não entrar na fila como novo.
4. Grava em lotes; se um lote for recusado, regrava um por um e mostra "N atualizados, M sem mudança, K recusados", com a lista. Um `pronto` vindo das notas num lead sem a qualificação mínima é recusado pelo banco e aparece nessa lista.

### Contas dos assistentes

Recomendado: você como único **Controle total**, e uma conta **Operador** para cada assistente.

1. No CronOS, aba **Usuários** > **Adicionar usuário**: nome (ex.: Cron Prospecção), e-mail próprio do assistente, permissão **Operador**, a frente (Gerente, Prospecção ou Atendimento) e a senha (gere no seu gerenciador de senhas e guarde no cofre). A senha nunca vai para o chat nem para o repositório.
2. Entre com essa conta e confira: o botão **Excluir lead** não aparece, a aba Usuários não mostra Adicionar nem Remover, e lead de outra frente abre só para leitura.
3. A conta compartilhada atual continua funcionando como está (Controle total) até você trocar. Para rebaixá-la, edite e escolha Operador.

### Ordem de publicação

1. **Antes do merge**: publique o `firestore.rules` desta branch no console. As regras novas aceitam tudo o que o JS atual da `main` grava.
2. Faça o merge.
3. Aba CronOS > engrenagem > **Organizar frentes**: **Simular**, confira a tabela, depois **Aplicar**.
4. Ajuste a fila mínima e os lotes no grupo **Frentes**.
5. Crie as contas Operador dos assistentes (opcional, recomendado).

### Orçamento das regras

As validações de listas e mapas do lead (links, fontes, marca, mensagem, próximo passo e rascunhos) passaram a ficar em duas funções (`crmLists` e `crmTexts`), com as mesmas regras e menos chamadas; o caminho do bot ficou mais barato. Consequência: o `¶` também não pode aparecer nos rascunhos, no texto da mensagem, no próximo passo nem no slogan (o CronOS já tira ao gravar). Regravar numa gravação só as oito datas do funil de um lead da API, mais `pronto` e valor, passa do limite; o CronOS nunca faz isso.

### Limites conhecidos

- Duplicados conferidos só no CronOS, não nas regras (uma trava no banco exigiria documentos de índice por chave, gravação em lote e limpeza na exclusão completa da LGPD, e pesaria no orçamento).
- A frente da conta não é conferida nas regras: o "só leitura" de lead de outra frente é da interface. A trava de exclusão do Operador é das regras.
- O bot REST (CronUS pela API) não usa a fila.
- Contas compartilhadas não permitem saber qual assistente fez cada passo; com uma conta por assistente, o `uid` da interação diz quem foi.

### Modo demonstração

`admin.html?demo` tem leads em cada estado da frente, notas da convenção dos bots, um lead sem responsável, um com responsável antigo fora da lista e um perdido que dispara o aviso de duplicado. `admin.html?demo&papel=assistente&frente=prospeccao` simula uma conta Operador (só no demo).

## Fase 7: importação de lote, Só e-mail e motivos padronizados

Nada muda no `firestore.rules` nesta fase. Os campos gravados (`qualification`, `disqualifyReason`, `discardReason`, `lostReason`, `owner`, `funnelAt.pronto`) já eram aceitos. A troca de responsável e a saída de Só e-mail usam os mesmos campos; a trava de outra frente continua só na interface.

### Importar lote (aba Prospecção, botão "Importar lote")

- Aparece para Controle total e para Operador com frente Gerente ou Prospecção. Some para a frente Atendimento.
- Aceita arquivo `.csv` (separado por `;` ou `,`, com ou sem BOM, campos entre aspas) ou `.json` (`{versao, lote, nicho, geradoEm, leads:[...]}` ou só a lista). Também dá para colar o conteúdo.
- O arquivo é lido no navegador. Nada é gravado antes de "Confirmar importação": essa confirmação é o ok do Pedro sobre aquele lote.
- Cada linha precisa de `resultado` = `qualificado` ou `so_email`.
  - `qualificado`: os mesmos campos mínimos do botão "Marcar pronto" (empresa, cidade, UF, nicho, canal whatsapp/instagram/linkedin com o contato, um link de verificação, situação do site, motivo de encaixe com 20+ caracteres).
  - `so_email`: empresa, cidade, UF, nicho, situação do site, motivo de encaixe e `email` ou `companyEmail`. Se a linha tiver WhatsApp, Instagram ou LinkedIn e passar no mínimo, a prévia oferece "Importar como qualificado".
- Colunas aceitas: as do lead (`company`, `city`, `state`, `niche`, `channel`, `whatsapp`, `instagram`, `linkedin`, `email`, `companyEmail`, `currentSite`, `googleMapsUrl`, `companyLinkedin`, `facebook`, `siteStatus`, `fitReason`, `cnpj`, `name`, `role`, `companyYears`, `legalName`, `phone`, `googleRating`, `googleReviews`) mais `resultado`, `motivo` e `porte` (este só aparece na prévia, não é gravado). Outras colunas são ignoradas com aviso.
- Duplicados (contra todos os leads, inclusive perdidos e candidatos descartados, e dentro do próprio arquivo) nunca entram, nem para Controle total.
- Ao confirmar: todos entram com `origin: 'prospeccao'`, `status: 'novo'`. Qualificados ficam com a Prospecção e já marcados como prontos (entram na fila do Atendimento, com passagem "Pronto para atendimento."). Só e-mail ficam com o Atendimento, canal e-mail, `qualification: 'desqualificado'`, `disqualifyReason: 'so_email'`, com nota na linha do tempo. Continuam fora da fila do WhatsApp até serem assumidos ou abordados. `batchId` só é gravado quando o `lote` do JSON é o id de uma rodada existente.
- A importação nunca exclui, nunca edita lead existente e nunca envia mensagem.

### Visão Só e-mail

- `#crm?ver=so-email`, botão "Só e-mail (N)" ao lado de Quadro/Lista/Origens, e atalho na aba Prospecção.
- Lista empresa (com cidade), e-mail (link mailto), fato concreto, data de entrada, acompanhamento (próximo passo e último contato, quando houver) e situação (inclui perdidos). Ordem: mais antigos primeiro.
- O Atendimento (Operador com frente Atendimento) e o Controle total abrem estes leads para editar, mesmo os antigos que ainda estão com o Pedro. **Assumir lead** passa o responsável para `atendimento`, marca `qualificado`, tira o motivo `so_email` e grava `funnelAt.assumido`. O lead sai da visão Só e-mail e entra no funil normal (deixa de contar como desqualificado).
- Enquanto ninguém assume nem aborda, o lead permanece na visão Só e-mail e continua contando como desqualificado nos relatórios.
- No histórico, **Mensagem enviada** com canal **E-mail** registra o contato sem o passo "Aprovar mensagem". Se a etapa for Novo ou Mensagem pronta, o lead vai para Abordado. O fluxo de aprovação do WhatsApp não muda.
- Botões: Abrir, Assumir lead (quando ainda não está com o Atendimento) e, para Controle total, "Passar para o Pedro".
- Só e-mail ainda não abordado (e qualquer outro desqualificado) nunca entra na fila do WhatsApp, no "Assumir lote" nem conta como "em pesquisa".

### Motivos padronizados

Descartar candidato, Desqualificar e Perdido abrem a mesma lista de 1 clique: Site bom e recente, CNPJ baixado ou inapto, Fora do perfil de cliente, Duplicado, Dados insuficientes, Só e-mail, Sem canal viável, Sem retorno, ou Outro (texto livre). Grava o código (`site_bom`, `cnpj_inativo`, `fora_do_icp`, `duplicado`, `dados_insuficientes`, `so_email`, `sem_canal_viavel`, `sem_retorno`) e mostra o rótulo; textos antigos continuam aparecendo como estão.

- Perdido com "Sem retorno" já cria o próximo passo "Nova tentativa" para daqui a 90 dias (editável na ficha).
- Origens ganhou o bloco "Motivos de descarte e desqualificação", somando os três campos; textos antigos entram em "Outro / texto livre".

### Testar no modo demo

- `admin.html?demo` e `admin.html?demo&papel=assistente&frente=prospeccao` (o botão aparece) ou `&frente=atendimento` (não aparece).
- Importe um CSV com `;`, um com `,`, um JSON e um texto colado. Os qualificados aparecem em `#crm?ver=fila-atendimento` e somam no número da fila do Dashboard; os Só e-mail só em `#crm?ver=so-email`.
- `admin.html?demo` já traz dois leads Só e-mail (`se1` ainda com o Pedro, `se2` com o Atendimento). Com `admin.html?demo&papel=assistente&frente=atendimento`, abra `#crm?ver=so-email`, use **Assumir lead** no mais antigo e registre um e-mail no histórico.

## Documentos PDF no card do lead

O card do lead no CRM tem a seção **Documentos**: lista nome, tipo (Orçamento, Contrato ou Outro), data e quem anexou, com **Abrir** e **Baixar**. **Anexar** aceita só PDF de até 5 MB.

O projeto continua no plano gratuito do Firebase, sem Storage. O PDF vai para `leads/{id}/documentos/{did}` (metadados) e o arquivo em base64 nas partes `.../partes/{n}` (até 900 mil caracteres cada). Cada anexo grava no histórico uma interação `documento`, no formato `Orçamento arquivo.pdf anexado.`

A frente **Financeiro** entra na aba Usuários. Operador com essa frente lê todos os leads, anexa documentos e grava o histórico `documento` em qualquer lead. No CronOS o card abre só para leitura, com a seção Documentos liberada. As regras recusam outro tipo de histórico nessa conta. O update do lead continua no caminho antigo, porque essa gravação já está no limite de 1000 expressões. Só Controle total exclui documento. Operador continua sem excluir nada.

Publique o `firestore.rules` desta versão no console (Firestore > Regras) antes de usar. Sem isso, o painel avisa que o banco recusou.

Para o bot Cron Financeiro anexar pelo navegador: entre no CronOS, abra o lead no CRM, vá em **Documentos**, escolha o tipo, escolha o arquivo PDF e clique em **Anexar**.

`admin.html?demo&papel=assistente&frente=financeiro` simula essa conta no modo demonstração.

## Clientes (cards, dashboard e kanban)

Quando o lead chega em **Fechado**, o CronOS cadastra o cliente sozinho (um cliente por lead; o id do documento é o `leadId`). Se o lead sair de Fechado depois, o cliente permanece e ganha o aviso de lead reaberto. Ao abrir a aba **Clientes**, quem pode escrever sincroniza em silêncio os leads já fechados que ainda não tinham cliente, e liga projetos antigos ao cliente do mesmo lead.

A aba abre em **cards**: logo, empresa, etapa atual, progresso e prazo restante. Busca e filtro Ativos/Finalizados continuam. No dashboard do cliente: etapa, progresso, contagem do prazo total, período de teste de 30 dias, badges de links e o kanban do projeto ativo. Projetos anteriores ficam numa lista. **Criar projeto** abre um quadro novo quando não há projeto em andamento.

Cadastro do cliente, só o necessário: empresa, logo, responsável, WhatsApp, e-mail, site, CNPJ ou CPF e observações. Tudo vem do lead quando existir. A logo é uma URL `https` (sem Storage). No cadastro automático, se o lead tem site, o painel usa o favicon do domínio (`https://www.google.com/s2/favicons?domain=...&sz=256`) e marca **Logo pendente**. Sem site, aparece um placeholder com as iniciais, também pendente. Para trocar, abra **Dados do cliente**, cole a URL e confira a pré-visualização.

Os dados ficam em `clientes/{leadId}`, com badges em `clientes/{leadId}/badges`. Projetos ganham `clienteId`, `dueAt` e `dueDays`. Controle total e a frente Gerente editam. Financeiro só lê. Prospecção e Atendimento não veem a aba. Só Controle total exclui o cliente.

## Projetos (kanban de tarefas)

O kanban vive dentro do cliente. No card do CRM, **Abrir cliente** leva ao dashboard. Cada projeto tem o próprio quadro de tarefas, com as etapas do estúdio. Site institucional oculta Sistema e Demo do admin.

Ao criar, o quadro já vem com as tarefas padrão do processo. A etapa atual é escolhida no seletor do topo. Quando todas as tarefas da coluna atual estão feitas, o painel sugere a próxima etapa e não muda sozinho. Tarefa se arquiva; só Controle total exclui.

Os dados do quadro ficam em `projetos/{id}`, com notas, histórico, alterações extras e tarefas nas subcoleções. Sem Storage: o link de arquivos é um endereço (Drive ou similar). Controle total e a frente Gerente editam. Financeiro só lê. Só Controle total exclui o projeto, com confirmação.

No período de teste, ajustes pequenos estão incluídos. Implementação robusta ganha orçamento novo, registrado como Alteração extra. A contagem de 30 dias e os alertas continuam. O prazo total usa a data de início e a previsão de entrega, ou o prazo em dias a partir do início.

Criar o projeto, mudar de etapa, iniciar o período de teste e finalizar gravam no histórico do lead uma interação do tipo `projeto`. Cadastro do cliente e badges gravam o tipo `cliente`. As regras de update de leads não mudaram.

No Dashboard, o bloco **Projetos em andamento** resume cada projeto ativo (cliente, etapa, dias na etapa, prazo e teste), ordenado por urgência, e abre o cliente.

Publique o `firestore.rules` desta versão no console antes de usar. Sem isso, o painel avisa que o banco recusou.

`admin.html?demo` traz três clientes de exemplo: Clínica Dias (em teste, logo pendente), Rocha Arquitetura (layout) e Padaria Sol (finalizado). `admin.html?demo&papel=assistente&frente=gerente` edita. `frente=financeiro` abre só para leitura.
