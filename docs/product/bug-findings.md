# Achados de bugs funcionais — VibeChat

Registro de defeitos funcionais observados no caminho principal (login, envio,
leitura, anexos, admin, tempo real). Distinto de [`ux-findings.md`](ux-findings.md)
(polimento visual) e de
[`../roadmap/operational-findings.md`](../roadmap/operational-findings.md)
(SEC/OPS/HOTFIX de plataforma).

A automação de Build consome findings `Alta` abertos pela **safety lane** antes
de itens `Planned` de produto — ver `.cursor/automations/01-build.prompt.md` e
`docs/agents/operacao-24x7.md`.

Regras do registro:

- Um `BUG-<n>` por achado, numeração contínua, nunca reaproveitada.
- Só entra o que foi **observado** rodando a aplicação (ou com evidência
  reproduzível de código + runtime). Suspeita sem evidência não entra.
- Severidade: **Alta** (bloqueia ou quebra uma tarefa), **Média** (atrapalha),
  **Baixa** (polimento).
- Achado fechado vira `Done` com o PR, não é apagado.
- Se o sintoma já tem item `B-*` Planned com spec, o finding aponta esse ID;
  o Build escolhe o `B-*` quando elegível e fecha o `BUG-*` no mesmo PR.
- Work-Item de correção dedicada: `BUG-<n>` (mesmo estilo de `UX-*`).
- Risk class no detalhe; finding Alta sem classe fica inelegível até reconciliar.

## Abertos

| ID      | Área              | Achado                                                                | Severidade | Status                                       |
| ------- | ----------------- | --------------------------------------------------------------------- | ---------- | -------------------------------------------- |
| BUG-059 | Knowledge / coedição | Quem digita na coedição vê o texto embaralhar e perder letras        | Alta       | **Done** — PR #268 |
| BUG-058 | Knowledge / coedição | “Desfazer” da coedição não desfaz nada                               | Média      | **Done** — PR #268 |
| BUG-057 | Knowledge / coedição | Se a coedição da página não abre, “Salvar” descarta o texto e não avisa | Média      | **Done** — PR #268 |
| BUG-056 | Knowledge / editor | O que se digita enquanto a página está salvando some                 | Média      | **Done** — PR #268 |
| BUG-055 | Knowledge / rascunho | Texto não salvo aparece para a próxima pessoa no mesmo navegador, mesmo depois de “Sair” | Alta       | **Done** — PR #268 |
| BUG-054 | Mover / apagar    | Quem fica no canal de origem ainda abre o arquivo, a prévia e as versões da mensagem movida ou apagada | Alta       | **Done** — PR #265 |
| BUG-053 | API / idempotência | Mesma chave com outro conteúdo responde 202, e o conteúdo novo não é gravado | Média      | **Done** — PR do build de 2026-12-31         |
| BUG-052 | Threads / DM / pins | Duas pessoas criam a mesma thread, DM ou fixação juntas, e uma recebe erro 500 | Média      | Aberto                                       |
| BUG-051 | Paleta / foco     | Histórico que chega tarde tira o foco da busca e o põe no campo de mensagem | Média      | Aberto                                       |
| BUG-050 | Knowledge / editor | Conflito ao salvar: o aviso fica fora da vista, e recarregar apaga o texto de quem escreveu | Alta       | **Done** — PR #268 |
| BUG-049 | Anexos / antivírus | A tela não acompanha a nova tentativa nem a liberação da quarentena até recarregar | Média      | Aberto                                       |
| BUG-048 | Sidebar / unread  | Contador de não lidas conta a mesma mensagem duas vezes ou deixa uma de fora | Média      | Aberto                                       |
| BUG-047 | Shell / pedidos   | Cada mensagem refaz os pedidos do canal em cada aba e cancela a confirmação aberta | Média      | Aberto                                       |
| BUG-046 | API / perfil      | Cada pedido grava o perfil de quem pede; com várias abas, o Enviar trava por segundos | Média      | Aberto                                       |
| BUG-045 | Outbox / entrega  | Evento que derruba a API ou o worker volta sempre à frente da fila, e as mensagens seguintes não chegam | Alta       | **Done** — PR #261 |
| BUG-044 | Anexos / mover    | Mensagem movida ou encaminhada durante a verificação do arquivo chega sem ele | Média      | Aberto                                       |
| BUG-043 | Paleta / busca    | “Buscar mensagens” termina com o foco no campo de mensagem, e não na busca | Média      | Aberto                                       |
| BUG-042 | Realtime / hub    | Passada a cota do hub, canais deixam de receber ao vivo, sem aviso, até recarregar | Alta       | **Done** — PR #267 |
| BUG-041 | Timeline / scroll | Imagem que carrega tira a conversa do fim, e trocar de canal some com “Novas mensagens” | Média      | Aberto                                       |
| BUG-040 | Outbox / anexos  | Lote do outbox desfeito e repetido quando termina em outro tenant; quem recebe um arquivo fica em "Verificando arquivo" | Alta       | **Done** — PR #260 |
| BUG-039 | Composer / anexos | O clipe vira o controle de arquivo do navegador durante cada envio    | Média      | Aberto                                       |
| BUG-038 | Composer / timeline | Digitar um texto longo tira a conversa do fim                         | Média      | Aberto                                       |
| BUG-037 | Envio / mensagens | Mensagens enviadas ao mesmo tempo na mesma conversa falham com erro 500 | Alta       | **Done** — PR #258 |
| BUG-036 | Timeline / envio  | Mensagem em envio aparece acima do histórico, e a lista pode parar antes do fim | Média      | **Done** — PR #256 |
| BUG-035 | Timeline / anexos | Mensagem movida chega sem os anexos no canal de destino até recarregar a página | Média      | **Done** — PR #257 |
| BUG-034 | Timeline / anexos | Miniatura do anexo não aparece para quem recebe até recarregar a página | Média      | **Done** — PR #255 |
| BUG-033 | Paleta / composer | Paleta reaberta antes do histórico perde o foco para o campo de mensagem | Média      | **Done** — PR #254 |
| BUG-032 | Shell / perfil    | Drawer de membro não fecha com Escape; o backdrop bloqueia a página  | Baixa      | **Done** — PR #245 |
| BUG-031 | Shell / knowledge | Knowledge base abre fora do grid do shell, no canto inferior esquerdo | Média      | **Done** — PR #245 |
| BUG-030 | Login / Keycloak  | Volume novo: id de client duplicado; Keycloak reinicia e o OIDC não sobe | Média      | Aberto                                       |
| BUG-029 | Header / busca    | Hífen no meio da palavra vira exclusão; `Bem-vindo` não acha a mensagem | Baixa      | Aberto                                       |
| BUG-028 | Shell / perfil    | Painel My profile corta o formulário; Save profile fica fora do mouse | Média      | Aberto                                       |
| BUG-027 | Shell / painéis laterais | Abrir Settings e depois My profile empilha painéis; overlay não some e só reload limpa | Média      | Aberto                                       |
| BUG-026 | Header / busca    | Painel de busca fica aberto com resultado antigo ao trocar de conversa na sidebar | Baixa      | Aberto                                       |
| BUG-025 | Sidebar / filtro  | Cada mudança no filtro da rail loga TypeError em `setActiveChannel`  | Baixa      | Aberto                                       |
| BUG-024 | Composer / slash  | Comandos `/` não acompanham o idioma da UI                            | Média      | Aberto                                       |
| BUG-023 | Busca / relevância | Resultados rígidos; FTS não acha prefixo, acento, pessoa ou anexo     | Média      | **Done** — B-188 |
| BUG-022 | Header / busca    | Painel desalinhado na 1ª abertura; selecionar opção fecha a barra     | Média      | Aberto                                       |
| BUG-021 | Group DM / realtime | Convidado para DM em grupo não vê a conversa até recarregar         | Média      | Aberto                                       |
| BUG-020 | Canal / membros   | Sem painel de membros, add no canal nem enviar PV a partir do roster  | Média      | **Done** — B-186 |
| BUG-002 | Sidebar / unread  | Badges de novas mensagens não limpam de forma persistente após reload | Média      | **Done** — B-094 |
| BUG-008 | Presence          | Minimizar a janela marca ausente na hora                              | Média      | Done                                         |
| BUG-010 | Timeline / scroll | Ao abrir a conversa não rola até as mensagens mais recentes           | Média      | Done                                         |
| BUG-011 | Admin / shell     | Membros não veem o botão Admin                                        | Média      | Done — B-106 (Member sem link)               |
| BUG-012 | Timeline / bolha  | Toolbar de hover fica em cima da mensagem (texto, reações, cabeçalho) | Média      | Done                                         |
| BUG-013 | Timeline / pins   | “Ir até” mensagem fixada buga o scroll da timeline                    | Média      | Done                                         |
| BUG-014 | Timeline / áudio  | Bolha de áudio não mostra as waves do áudio tocando                   | Média      | Done                                         |
| BUG-015 | Timeline / scroll | Load older ao rolar pra cima devolve o scroll às mais recentes        | Média      | Done                                         |
| BUG-016 | Timeline / unread | Tarja “Novas mensagens” salta/estranha quando chegam outras novas     | Média      | Done                                         |
| BUG-017 | Composer / reply  | Clicar em “Responder” não foca o composer                            | Média      | Done                                         |
| BUG-018 | Timeline / scroll | Scroll não fica colado no fim ao enviar/receber (às vezes)           | Média      | Done                                         |

## Detalhamento

### BUG-059 — Coedição: quem digita vê o texto embaralhar e perder letras

- Status: **Done** — PR #268. O texto fica como foi digitado, com qualquer demora do servidor. O
  que outra pessoa escreve entra no campo na hora, e o cursor de quem digita não sai do lugar. Um
  trecho recusado, ou um pedido sem resposta, não segura o que vem depois. O que a pessoa
  escreveu segue para o servidor mesmo que ela saia da página. Enquanto não chega, o navegador
  guarda uma cópia, e o que não chegar espera numa nota, como no BUG-050. Coberto por
  `canvas-session.spec.ts`, `canvas-doc.spec.ts`, `knowledge-panel-co-editing.spec.ts` e
  `knowledge.store.spec.ts`.
- Severidade: **Alta**. Com a coedição ligada, escrever nela estraga o texto do grupo, e o estrago
  fica gravado. Só atinge quem a ligou: ela vem desligada por padrão
  (`Features:CanvasRealtime:Enabled`).
- Observado em: 2026-12-30, `main` em `47a5ae79`, stack isolada em Docker, coedição ligada:
  - uma pessoa digita uma frase no ritmo normal (uma tecla a cada 100 ou 180 ms), com a resposta
    do servidor atrasada de 0 a 400 ms. Nas oito medidas o texto gravado saiu fora de ordem,
    quase sempre com letras a menos: “o texto que o bob digita no ritmo normal” virou “o ai
    gditb u b rino qtme onolrma”. Acontece quando a próxima tecla vem antes da resposta da
    anterior;
  - duas pessoas digitam ao mesmo tempo, cada uma na sua linha. As letras das duas se misturaram
    numa linha só, e muitas sumiram: “o bob escreve a linha de cima” virou “o bo”;
  - uma pessoa escreve com um teclado em que cada letra leva várias teclas, como o coreano,
    enquanto chega texto da outra. As letras saíram pela metade, no meio da linha da outra;
  - trocar um emoji por outro parecido, 😀 por 😁, gravou o antigo e um caractere inválido.
- Causa:
  1. cada tecla começava um envio, e eles corriam juntos: dois mandavam a mesma peça, e a
     seguinte saía da fila sem ser enviada;
  2. quando a resposta não trazia o que foi digitado depois dela, o documento do servidor tomava
     o lugar do que estava na tela;
  3. ninguém conferia se a resposta ainda era da página aberta. Quem restaurava uma versão e
     abria outra página antes da resposta via o texto da primeira dentro da segunda;
  4. o que chegava dos outros trocava o campo inteiro, só no desenho seguinte da tela. O cursor
     ia para o fim, e uma tecla nesse intervalo apagava o que acabava de chegar;
  5. a diferença entre dois textos cortava um emoji ao meio.
- Corrigido junto, também com a coedição ligada:
  - fechar o painel deixava a aba pedindo o texto da página a cada 4 s;
  - um texto colado que passa do limite do servidor travava os envios seguintes, mesmo depois de
    desfeito ou apagado;
  - escrever cria versões da página, e salvar um título novo dava conflito sem ninguém mais ter
    mexido nela;
  - quem já estava no campo simples quando a coedição abria ficava sem campo, e as teclas
    seguintes não escreviam nada;
  - o que outra pessoa escrevia logo antes de uma palavra selecionada entrava na seleção, e a
    tecla seguinte o apagava.
- Arquivos: `canvas-session.ts`, `canvas-editor.ts`, `canvas-doc.ts` e `knowledge-panel.ts` em
  `apps/web/src/app/features/chat/knowledge-panel/`, e
  `apps/web/src/app/core/services/knowledge.store.ts`.
- Risk class: R1.
- Owner automático: Frontend (D).

### BUG-058 — Coedição: “Desfazer” não desfaz nada

- Status: **Done** — PR #268. “Desfazer” tira o que a própria pessoa escreveu, uma palavra por
  vez, e deixa o que as outras escreveram. Coberto por `canvas-session.spec.ts`.
- Severidade: **Média**. Quem apaga o texto por engano não consegue voltar atrás. Não é
  **Alta**: só existe com a coedição ligada (`Features:CanvasRealtime:Enabled`, desligada por
  padrão). Não é **Baixa**: o botão promete e não faz.
- Observado em: 2026-12-30, `main` em `47a5ae79`, stack isolada em Docker, coedição ligada.
  Passos: trocar todo o texto compartilhado e clicar em “Desfazer”. Esperado: o texto volta.
  Observado: nada muda, nem na tela nem no servidor.
- Causa: `edit()` marca cada edição com a origem `local`, e o `Y.UndoManager` era criado sem
  `trackedOrigins`. Sem essa opção, ele só acompanha edição sem origem. Além disso, a troca do
  documento descrita no BUG-059 apagava a lista do que dava para desfazer.
- Arquivo: `apps/web/src/app/features/chat/knowledge-panel/canvas-session.ts`.
- Risk class: R1.
- Owner automático: Frontend (D).

### BUG-057 — Coedição que não abre: “Salvar” descarta o texto e não avisa

- Status: **Done** — PR #268. A tela diz que o texto não foi salvo e o deixa no campo. Quando
  a coedição abre, ele espera ao lado, e “Usar meu texto” o leva para o texto do grupo. O
  contrato da API não mudou. Coberto por `knowledge.store.spec.ts`, `knowledge-panel.spec.ts` e
  `knowledge-panel-co-editing.spec.ts`.
- Severidade: **Média**. É texto perdido sem aviso. Não é **Alta**: só acontece com a coedição
  ligada (desligada por padrão), numa página já editada em conjunto e quando ela não abre.
- Observado em: 2026-12-30, `main` em `47a5ae79`, stack isolada em Docker, coedição ligada, com
  `GET …/canvas` respondendo 503. Passos: a página abre com o campo simples; a pessoa troca o
  título e o texto e salva. Esperado: os dois salvos, ou um aviso. Observado: só o título é
  salvo, sem aviso, e o campo volta ao texto do grupo.
- Causa: numa página que já tem documento de coedição, o `PATCH` grava o título, ignora o
  `body` ([ADR-068](../adrs/ADR-068-canvas-colaborativo.md)) e devolve o texto do grupo. A web
  tomava toda resposta de sucesso por texto salvo.
- Arquivo: `apps/web/src/app/core/services/knowledge.store.ts`.
- Risk class: R1.
- Owner automático: Frontend (D).

### BUG-056 — O que se digita enquanto a página está salvando some

- Status: **Done** — PR #268. O que foi digitado depois do clique continua no campo, e o próximo
  “Salvar” o grava sem conflito. Se a pessoa já foi para outra página, a tela não a traz de
  volta, e o texto a espera ao lado do salvo. Coberto por `knowledge.store.spec.ts`.
- Severidade: **Média**. É texto perdido sem aviso. Não é **Alta**: só o que foi digitado entre
  o clique e a resposta.
- Observado em: 2026-12-30, `main` em `47a5ae79`, stack isolada em Docker, com o `PATCH`
  atrasado 300 e 1500 ms. Passos: escrever, salvar e continuar a escrever. Observado: quando a
  resposta chega, o campo volta ao texto enviado, e o resto não está nem no rascunho local.
  Quem abriu outra página nesse meio tempo é levado de volta à primeira.
- Causa: ao terminar, `save()` apagava o rascunho e reabria a página, sem olhar o que mudou
  depois do clique.
- Arquivo: `apps/web/src/app/core/services/knowledge.store.ts`.
- Risk class: R1.
- Owner automático: Frontend (D).

### BUG-055 — Texto não salvo aparece para a próxima pessoa no mesmo navegador

- Status: **Done** — PR #268. O texto não salvo pertence a quem o escreveu: outra conta não o
  vê, e “Sair” o apaga, mesmo quando o login não traz o tenant. Se outra conta entra em outra aba
  do mesmo navegador, o painel fecha na antiga assim que ela percebe a troca, e o texto de quem
  estava antes espera por essa pessoa. O que a versão anterior deixou sem dono é apagado uma vez,
  ao abrir a nova. Coberto por `knowledge-drafts.spec.ts`, `knowledge.store.spec.ts`,
  `knowledge-panel-co-editing.spec.ts`, `canvas-session.spec.ts`, `auth.service.logout.spec.ts` e
  `tests/e2e/specs/knowledge.spec.ts`.
- Severidade: **Alta**. Num computador compartilhado, uma pessoa lê o que a outra escreveu e não
  salvou, e pode salvá-lo como seu. É o que a [B-086](specs/B-086-rascunho-persistente.md) já
  proíbe para as mensagens. Só aparece para quem pode abrir a mesma página.
- Observado em: 2026-12-30, `main` em `47a5ae79`, stack isolada em Docker, DevAuth. Passos: Bob
  escreve numa página, não salva e sai pelo menu; Alice entra no mesmo navegador e abre a
  página. Esperado: o texto salvo. Observado: o texto do Bob, no campo dela.
- Causa: a chave do rascunho levava só a página, e `logout()` não a apagava.
- Arquivos: `apps/web/src/app/core/services/knowledge-drafts.ts` e
  `apps/web/src/app/core/auth/auth.service.ts`.
- Risk class: R1.
- Owner automático: Frontend (D).

### BUG-054 — Mensagem movida ou apagada ainda entrega o conteúdo no canal de origem

- Status: **Done** — PR #265. Na origem fica só o aviso, para todos, inclusive o autor:
  arquivo, miniatura, prévia de link, cartão de plugin e versões não saem mais na lista
  nem pelo id, e a mensagem não encaminha, não transcreve, não entra em formulário, não se
  edita e não se fixa. O arquivo e a prévia que ficavam prontos depois também não são mais
  anunciados. Na tela, a conversa, a thread, as respostas que citam a mensagem e a barra de
  edição ou de resposta mudam na hora, sem recarregar. Quem abre a mensagem no destino
  continua com tudo. Coberto por testes de segurança, de integração, de unidade e da web.
- Severidade: **Alta**. Apagar, ou mover para um canal restrito, é como se tira um
  conteúdo da vista de um canal, e ele continuava aberto. Apagar vale em toda instalação.
  Mover depende de `Messaging:History:Enabled`, que vem desligado.
- Observado em: 2026-12-24 e 2026-12-28, `main` em `209a9d62`, API, Postgres e MinIO em
  contêiner, DevAuth. Passos: Alice envia em `#geral` uma mensagem com arquivo e link e
  edita o texto uma vez. Demo, dono do workspace, move a mensagem para um canal privado em
  que Bob não está; em outra rodada, Alice a apaga. Esperado: Bob vê o aviso, ou nada.
  Observado, com Bob só na origem:

  | Caminho | Movida com aviso | Movida sem aviso ou apagada |
  |---------|------------------|-----------------------------|
  | Nome do arquivo e prévia de link na lista e na thread; nome na página de conhecimento | aparecem | somem |
  | Arquivo e aviso nos filtros da busca | aparecem | somem |
  | `/download`, `/thumbnail` e a imagem da prévia, pelo id | 200 | 200 |
  | `/history`, com o texto das versões anteriores | 200 | 200 |
  | Encaminhar | 202, com cópia do arquivo | 403 |
  | Transcrever o áudio, usar o arquivo num formulário | 200 | 200 |

  Depois que a retenção remove a mensagem apagada, `/download` continua em 200.
- A revisão da correção achou outros casos no mesmo código, corrigidos junto:
  - Repetir o encaminhar de outra pessoa, com a chave dela, devolvia o texto e o arquivo da
    cópia, mesmo a quem não abre o canal de destino. A web montava a chave com os ids da
    mensagem e dos canais.
  - Ao encaminhar, a recusa da política de DLP dizia, a quem não lê a mensagem, que ela
    casa com uma regra.
  - O autor editava o aviso, e mover a thread depois levava o aviso como se fosse resposta.
  - Enquete de mensagem apagada aceitava voto, e cada voto reenviava a pergunta ao canal. A
    edição que chega pela ponte e o backup restaurado também mandavam o texto de volta às
    telas abertas.
  - Arquivo que ficava pronto, e prévia de link que chegava, depois de a mensagem sair eram
    anunciados com nome e título.
  - A mensagem movida perdia a prévia de link no destino e seguia na lista de fixadas da
    origem.
  - Na web, encaminhar para 5 canais respondia 500, porque a chave não cabia na coluna.
    Encaminhar a mesma mensagem de novo ao mesmo canal dizia que deu certo, sem enviar.
- Causa:
  - As rotas conferiam o canal e o arquivo, não o estado da mensagem, e a fila também não o
    relia. Mover copia os arquivos para o destino e deixa os da origem ligados ao aviso;
    apagar só grava `DeletedAt`.
  - A chave de idempotência do encaminhar valia para o tenant inteiro, e a resposta repetida
    não conferia o acesso.
  - A retenção solta o arquivo da mensagem, e arquivo sem mensagem é tratado como
    recém-enviado, aberto ao canal.
  - O pacote do backup de chat não levava o vínculo com o destino, e o aviso restaurado
    voltava a listar os arquivos.
  - A web troca só o corpo quando a mensagem é movida, então o arquivo ficava na tela.
- Arquivos: `modules/Messaging/MessagingDomain.cs` (`Message.ContentGone` e
  `MessageIdempotency.ForwardKey`), `ChannelContent.cs`, `MessageWriter.cs` e
  `MessageHistoryCommands.cs` em `src/VibeChat.Infrastructure/Messaging/`, os endpoints de
  arquivos, mensagens, histórico, conhecimento, formulários e ponte,
  `PollsInfrastructure.cs`, `LinkPreviewGenerator.cs`, `OutboxProcessor.cs`,
  `BotRuntimeRunner.cs`, `SearchInfrastructure.cs`, `MessageRetention.cs`,
  `ChatBackupService.cs` e, na web, `message-patches.ts`, `thread-patches.ts`,
  `message-runtime.ts`, `message-media.ts` e `forward-dialog.ts`.
- Resultado esperado: quem só lê a origem não alcança o conteúdo por nenhum caminho.
  Destino, auditoria, export, e-discovery, backup, retenção e quarentena continuam com ele.
- Fora da correção:
  - URL pré-assinada entregue antes de mover ou apagar vale até o prazo dela, 5 minutos
    por padrão.
  - Arquivo que a retenção soltou antes desta versão não se distingue de um arquivo
    enviado e ainda sem mensagem, e continua abrindo para quem está no canal e tem o id.
  - Pacote de backup gerado antes desta versão não traz o vínculo com o destino.
  - O que já foi entregue não volta: push, webhook, plugin e ponte recebem a mensagem logo
    que ela é enviada. Busca, inbox e salvos abertos na tela guardam o que mostravam até a
    próxima leitura.
  - Tarefa e decisão criadas a partir da mensagem são itens próprios: o título fica, ao
    mover e ao apagar.
  - O cartão de plugin não acompanha a mensagem movida, nem a prévia de link que ainda não
    estava pronta.
- Risk class: R3.
- Owner automático: Messaging + Files (C).
- Critério de resolução: `GoneMessageContentTests`, `GoneMessageContentIntegrationTests` e
  os casos novos das suítes de fila, ponte, bot, DLP, plugin e web passam, e falham sem a
  correção; finding `Done`.

### BUG-053 — Mesma chave de idempotência com outro conteúdo é aceita, e o conteúdo se perde

- Status: **Done** (build de 2026-12-31). Envio, encaminhamento e enquete comparam o conteúdo e respondem 409 `IdempotencyConflict`; o hash do envio ignora o `MessageId`, e registros anteriores (com o id no hash) continuam aceitos. Coberto por `MessageIdempotencyConflictIntegrationTests`.
- Severidade: **Média**. Quem chama a API recebe 202, mas o conteúdo novo não foi gravado.
  Não é **Alta**: a web cria uma chave por envio, e a fila offline só a repete com o mesmo
  conteúdo; a falha atinge integrações, bots e clientes de API que a reaproveitem. Não é
  **Baixa**: a mensagem se perde, e a resposta diz que entrou.
- Observado em: 2026-12-28, teste de integração em contêiner (API em memória, Postgres
  real), `main` em `feb0b355`. Passos: enviar, encaminhar ou criar enquete duas vezes, com
  a mesma chave e conteúdos diferentes. Esperado: 409 na segunda, como diz a tabela
  "Idempotência" de
  [fluxo-envio-mensagem.md](../architecture/fluxo-envio-mensagem.md#idempotência).
  Observado, nos três: 202 nas duas, com o id da primeira, e nenhuma linha com o segundo
  conteúdo. No envio e na enquete, a resposta ainda traz o texto novo.
- Causa: `SendAsync()` e `ForwardAsync()` de `MessageWriter` e a criação de enquete gravam
  o `RequestHash`, mas nunca o comparam. Outros comandos comparam e respondem 409
  `IdempotencyConflict`, como `ReplayAsync()` em `ChannelTopicEndpoints.cs`.
- Arquivos: `src/VibeChat.Infrastructure/Messaging/MessageWriter.cs`,
  `src/VibeChat.Infrastructure/PollsInfrastructure.cs` e
  `apps/api/Endpoints/MessagingEndpoints.cs`.
- Resultado esperado: outro conteúdo com a mesma chave responde 409 `IdempotencyConflict`
  e não grava nada; o mesmo conteúdo continua devolvendo o primeiro resultado. Quem já
  repete a chave de propósito continua aceito: a mensagem agendada (`sched:{id}`), o passo
  de automação (`AutomationPolicies.StepKey`) e a fila offline da web. O hash do envio
  inclui o `MessageId`: a regra para quando só ele muda vai para o contrato.
- Risk class: R2.
- Owner automático: Messaging (C).
- Critério de resolução: testes de integração do conflito nos três casos, que falham sem a
  correção, e da repetição legítima de mensagem agendada, automação e fila offline;
  `docs/architecture/contratos.md` descreve a regra; finding `Done`.

### BUG-052 — Duas pessoas criam a mesma thread, DM ou fixação juntas, e uma recebe erro 500

- Status: **Aberto**.
- Severidade: **Média**. Quem chega um instante depois recebe um erro do servidor numa ação
  comum. Não é **Alta**: o banco fica certo, com uma linha só, e tentar de novo funciona.
  Não é **Baixa**: ninguém fez nada de errado.
- Observado em: 2026-12-28, teste de integração em contêiner (API em memória, Postgres
  real), `main` em `feb0b355`, com duas pessoas diferentes ao mesmo tempo, 8 vezes em cada
  caso. Esperado: as duas recebem a mesma thread, DM ou fixação. Observado: uma delas
  recebe HTTP 500 ao
  - abrir a thread da mesma mensagem, em 6 de 8;
  - abrir a DM entre as duas, em 8 de 8;
  - fixar a mesma mensagem, em 7 de 8.
- Causa: os três endpoints procuram, não acham e inserem. A segunda inserção viola o índice
  único (`IX_threads_TenantId_ParentMessageId`, `IX_channels_WorkspaceId_Name` e o de
  `messaging.pinned_messages`), e a exceção vira 500.
- Arquivos: `apps/api/Endpoints/ConversationsEndpoints.cs` (thread e DM) e
  `apps/api/Endpoints/MessagingEndpoints.cs` (fixação).
- Resultado esperado: quem chega depois recebe o que a primeira pessoa criou, com o mesmo
  id, sem repetir inscrição, evento, auditoria nem mensagem de sistema. Mover mensagem já
  trava a chave com `IIdempotencyStore.ClaimAsync` antes de ler. A conversa é sempre a
  última trava, como em [contratos.md](../architecture/contratos.md#geração-do-seq).
- Risk class: R2.
- Owner automático: Messaging (C).
- Critério de resolução: nos três casos as duas pessoas recebem sucesso com o mesmo id, em
  testes de integração que falham sem a correção. Eles usam pessoas diferentes, porque os
  pedidos da mesma pessoa andam em fila (BUG-046). Finding `Done`.

### BUG-051 — Histórico que chega tarde tira o foco de onde a pessoa já está

- Status: **Aberto**.
- Severidade: **Média**. O que a pessoa digita na busca passa a cair no campo de mensagem,
  e Enter envia. Não é **Alta**: só acontece se ela for para a busca antes de o histórico
  chegar, e nada fica bloqueado. Não é **Baixa**: uma busca pode virar mensagem para outra
  pessoa.
- Observado em: 2026-12-24, stack isolada em Docker, na `main` e com o PR #254, com o
  histórico retido. Passos: Ctrl+K, escolher uma pessoa, clicar em `#vc-search` antes de a
  conversa carregar. Esperado: o foco fica na busca. Observado: quando o histórico chega, o
  foco vai para o campo de mensagem.
- Causa: `execute()` (pessoa) e `openChannel()` em `command-palette.ts`, e
  `cycleActiveChannel()` em `shell.page.ts` (Alt+↑/↓), só chamam `requestComposerFocus()`
  depois de `await messages.loadChannel(...)`. A regra do BUG-033 (`composerFocusDue`) só
  espera a paleta e a folha de atalhos.
- Arquivos: `apps/web/src/app/features/chat/command-palette/command-palette.ts` e
  `apps/web/src/app/layout/shell.page.ts`, os dois no teto de linhas de
  `tests/architecture/SourceLineLimits.cs`, e
  `apps/web/src/app/core/services/command-palette.service.ts`.
- Resultado esperado: o campo de mensagem recebe o foco na troca de conversa, e o histórico
  que chega depois não o tira de onde a pessoa estiver. O que for digitado logo após a
  troca não é apagado pela restauração do rascunho (`composer-drafts.ts`) nem cai no
  rascunho da conversa anterior.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: com o histórico retido, quem já está na busca continua nela; há
  teste unitário e um caso em `tests/e2e/specs/command-palette.spec.ts` que falham sem a
  correção; finding `Done`.

### BUG-050 — Conflito na base de conhecimento: o aviso fica fora da vista e o texto se perde

- Status: **Done** — PR #268. Depois de recarregar, reabrir a página ou restaurar uma versão, o
  que a pessoa escreveu espera ao lado da versão nova, até ela usar ou descartar. Um conflito
  seguinte guarda mais um texto, sem apagar o anterior. “Usar meu texto” põe de volta só o que
  ela mudou, e o que ainda não estava salvo no campo troca de lugar com ele. Na coedição, o
  texto entra no do grupo e só sai das notas quando o servidor o tem; “Desfazer” o tira do grupo
  e o devolve às notas. Cada erro sai uma vez, no bloco em que a pessoa clicou, e se traz para a
  vista. O foco do teclado vai para o texto guardado ou para “Salvar”. Coberto por
  `knowledge-drafts.spec.ts`, `knowledge.store.spec.ts`, `knowledge-panel.spec.ts`,
  `knowledge-panel-co-editing.spec.ts`, `canvas-session.spec.ts`, `text-changes.spec.ts` e
  `tests/e2e/specs/knowledge.spec.ts`.
- Corrigido junto, no mesmo caminho: BUG-055, BUG-056, BUG-057, BUG-058 e BUG-059, e mais quatro
  casos:
  - clicar em outra página antes de a primeira responder abria a primeira por cima;
  - apagar uma página e abrir outra antes da resposta fechava a outra;
  - o painel reaberto mostrava a página como estava antes de fechar, e salvar nela dava conflito;
  - quando criar uma coleção ou uma página falhava, o nome digitado sumia.
- Severidade: **Alta**. Quem salva depois de outra pessoa não vê por que a gravação foi
  recusada, e seguir o aviso ("Recarregue antes de salvar") apaga o que escreveu, sem
  perguntar e sem volta. Não é **Média**: é trabalho perdido.
- Observado em:
  - trace do E2E na CI da `main` em `937930df` (run
    [51699754056](https://github.com/Guigass/vibe-chat/actions/runs/51699754056)), em
    1280x720: depois do 409 a coluna do painel estava rolada 773 px, e nada mudou na parte
    visível. O aviso saiu duas vezes, com o mesmo texto, cada uma com `role="alert"`;
  - 2026-12-28, teste de unidade da web com o `KnowledgeStore` real e API falsa, `main` em
    `feb0b355`: depois do 409 o texto ainda está no campo. "Recarregar" o troca pelo da
    outra pessoa e apaga o rascunho local, sem avisar. Reabrir a página com um rascunho
    feito sobre a versão anterior perde o texto do mesmo jeito.
- Causa:
  1. `knowledge-panel.ts` desenha o erro e o conflito no topo do painel, e o botão Salvar
     fica bem abaixo. Todo erro ao salvar sai no mesmo lugar;
  2. `save()` e `restore()` ligam `conflictSignal` e `errorSignal` com o mesmo texto, e o
     painel desenha os dois;
  3. `reloadPage()` apaga o rascunho antes de buscar a página, e `selectPage()` descarta o
     que foi feito sobre outra versão.
- Arquivos: `apps/web/src/app/core/services/knowledge.store.ts` e
  `apps/web/src/app/features/chat/knowledge-panel/knowledge-panel.ts`.
- Resultado esperado: o conflito amigável e o rascunho local que a spec
  [B-120](specs/B-120-base-conhecimento.md) promete. Os erros ao salvar aparecem à vista de
  quem clicou, uma vez só, no computador e no celular. Nada apaga o texto sem a pessoa
  escolher, e ninguém grava por cima sem ver: o `PATCH` só passa com a versão atual. Vale
  também com a coedição ativa (`vc-canvas-editor`).
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: o E2E vê o aviso com `toBeInViewport()`, porque `toBeVisible()`
  passa com ele fora da tela; testes de unidade mostram que Recarregar, reabrir a página e
  recarregar o navegador não perdem o texto, e falham sem a correção; finding `Done`. A
  espera que faltava no teste é `OPS-E2E-KNOWLEDGE-RACE`, em
  [operational-findings.md](../roadmap/operational-findings.md#ops-e2e-knowledge-race).

### BUG-049 — Antivírus: a tela não acompanha a nova tentativa nem a liberação da quarentena

- Status: **Aberto**.
- Severidade: **Média**. Quem pede nova verificação fica em "Verificando arquivo" com o
  arquivo já limpo, e quem está no canal não vê o que saiu da quarentena. Não é **Alta**:
  só acontece com o antivírus ligado (`Files:MalwareScan:Enabled`, desligado por padrão), e
  recarregar mostra o estado certo. Não é **Baixa**: nada na tela diz que o arquivo já abre.
- Observado em: 2026-12-28, `main` em `feb0b355`:
  - web, teste de unidade com os stores reais e rede falsa: em "Arquivo indisponível", o
    autor clica em "Tentar de novo" e passa a ver "Verificando arquivo". O resultado limpo
    chega ao store, e a tela não muda. Se ele sai do canal e volta durante a nova
    verificação, o servidor diz `PendingScan`, e a tela mostra a falha antiga;
  - API, teste de integração em contêiner: liberar da quarentena responde 200, grava
    `Clean` e só publica `files.attachment.ready`, que a web não escuta. Excluir responde
    204 e não publica nada.
- Causa:
  1. em `message-attachments.ts`, `shown()` prefere sempre a resposta que `retry()` guardou,
     mesmo depois de o resultado chegar;
  2. em `known-attachments.ts`, `completeScan()` completa toda cópia em `PendingScan` com o
     último resultado lembrado, e a nova tentativa não o apaga;
  3. só `AttachmentScanRunner` publica `AttachmentScanCompleted`. A liberação e a exclusão,
     em `FilesEndpoints.cs`, não publicam.
- Arquivos: `apps/web/src/app/shared/ui/message-bubble/message-attachments.ts`,
  `apps/web/src/app/core/services/known-attachments.ts` e
  `apps/api/Endpoints/FilesEndpoints.cs`.
- Resultado esperado: autor e destinatários veem o estado certo depois da nova tentativa, da
  liberação e da exclusão, sem recarregar. O evento sai pelo outbox, na mesma gravação. O
  BUG-040 cobriu só a primeira verificação.
- Risk class: R2.
- Owner automático: Files (C) + Frontend (D).
- Critério de resolução: em três percursos (falha, nova tentativa e resultado; bloqueio e
  liberação; bloqueio e exclusão) as duas sessões mostram o estado certo; há testes na web e
  de integração que falham sem a correção; `docs/architecture/contratos.md` diz quem publica
  o evento; finding `Done`.

### BUG-048 — Contador de não lidas conta a mesma mensagem duas vezes ou deixa uma de fora

- Status: **Aberto**.
- Severidade: **Média**. O número na lateral fica errado até a próxima leitura do contador.
  Não é **Alta**: as mensagens chegam, e abrir o canal zera o número. Não é **Baixa**: é por
  ele que a pessoa decide o que ler, e o de menções erra igual.
- Observado em: 2026-12-24, no navegador, "5" para 4 mensagens, em duas versões da web; e
  2026-12-28, `main` em `feb0b355`, em teste de unidade da web com os stores reais e rede e
  hub falsos, controlando a ordem. Esperado: o total do servidor. Observado:
  - 4 mensagens, a leitura já conta a quarta e o evento dela chega depois: 5;
  - 4 mensagens, o evento da quarta chega e uma leitura mais antiga responde depois: 3;
  - uma mensagem com menção: 2 menções e 2 não lidas;
  - página aberta com 2 não lidas: 3.
- Causa: `syncOneChannelUnread()` e `refreshChannelUnreads()` gravam o total do servidor, e
  `bumpChannelUnread()` e `bumpChannelMention()` somam 1 a cada `MessageCreated`. Ninguém
  compara o `seq`. O evento sai pelo outbox até 750 ms depois de a mensagem ser gravada, e
  nesse intervalo as duas contas se cruzam.
- Arquivos: `channel-unread.ts` e `message-ingest.ts`, em `apps/web/src/app/core/services/`.
- Resultado esperado: nas duas ordens a tela mostra o total do servidor, em não lidas e em
  menções. Uma opção, não testada: o servidor devolver também o maior `seq` que contou, e a
  web só somar eventos acima dele. Ela muda o contrato de `unread-count`.
- Risk class: R2.
- Owner automático: Frontend (D) + Messaging/Realtime (C).
- Critério de resolução: testes de unidade das duas ordens, para não lidas e menções, que
  falham sem a correção; contrato atualizado, se mudar; finding `Done`.

### BUG-047 — Cada mensagem refaz os pedidos do canal e cancela a confirmação aberta

- Status: **Aberto**.
- Severidade: **Média**. Cada aba relê do servidor o que a mensagem não mudou, e quem vai
  desligar uma ponte num canal movimentado perde a confirmação a cada mensagem. Não é
  **Alta**: a conversa continua, e a confirmação pode ser refeita. Não é **Baixa**: o volume
  cresce com abas e mensagens e piora a fila do BUG-046.
- Observado em:
  - 2026-12-24, stack isolada em Docker, `main` em `ca02dc6f`: 20 mensagens no `#geral`, uma
    por vez, com 5 abas (4 da mesma pessoa), geraram 3.610 pedidos. Membros, fixados, rótulo
    de DLP, ponte e federação foram lidos, cada um, 2,3 vezes por mensagem na aba de quem
    tinha uma só e 5,2 vezes em cada aba de quem tinha quatro; `inbox`, 4,7 vezes;
  - 2026-12-28, `main` em `feb0b355`, teste de unidade da web com o `ChannelStore` real e
    rede falsa: 10 mensagens no canal aberto refizeram 10 vezes a leitura de ponte, de
    federação e de DLP; em outro canal, nenhuma. Reler o contador, mesmo sem mudança, também
    as refez. Com "Confirmar desligamento" na tela, a mensagem de outra pessoa voltou o
    botão para "Desligar ponte".
- Causa: quatro efeitos do shell leem `channels.activeChannel()`, que é outro objeto a cada
  atualização da lista de canais, e rodam de novo. Estão em `dlp-badge.ts`,
  `bridge-banner.ts`, `federation-banner.ts` e `shell.page.ts`; neste, a leitura vem de
  `refreshMemberCount()` e arrasta membros e fixados. Os dois banners ainda fazem
  `confirming.set(false)` no mesmo efeito. O comentário de `activeChannelId`, em
  `channel.store.ts`, já recomenda usá-lo ali. À parte, `syncAttachmentUrls()` repete um
  pedido em andamento: 14 para 10 imagens. Por que `inbox` é relida não foi apurado.
- Arquivos: os quatro acima, em `apps/web/src/app/layout/`, e
  `apps/web/src/app/shared/ui/message-bubble/message-media.ts`.
- Resultado esperado: cada rota só é relida quando mudam o canal, o workspace ou um campo
  que ela usa, ou quando chega um evento do assunto dela. Pedido em andamento não se repete,
  e mensagem nova não cancela confirmação.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: em testes de unidade que falham sem a correção, atualizar a lista
  sem trocar de canal não faz pedido, trocar de canal faz, e a confirmação aberta sobrevive
  a uma mensagem; membros, fixados, DLP e banners continuam se atualizando quando devem;
  finding `Done`.

### BUG-046 — Cada pedido grava o perfil de quem pede, e os pedidos da pessoa andam em fila

- Status: **Aberto**.
- Severidade: **Média**. Com várias abas abertas, o botão Enviar fica desligado por
  segundos. Não é **Alta**: o envio termina, e com a máquina livre é raro. Não é **Baixa**:
  atinge o envio, e toda leitura autenticada vira também uma gravação no banco.
- Observado em:
  - 2026-12-24, stack isolada em Docker, `main` em `ca02dc6f`, máquina ocupada: 5 abas no
    `#geral` (4 da mesma pessoa) e 20 envios com anexo, um por vez. O botão Enviar ficou
    desligado por 6,1, 8,1, 9,7 e 16,5 s em 4 dos 20, uma miniatura levou 34,7 s, e alguns
    comandos passaram dos 30 s do `CommandTimeout`. As 6.225 esperas acima de 0,3 s vistas
    no Postgres eram todas na linha do perfil, com até 28 pedidos na fila. Com a máquina
    livre, 1 de 20 envios travou, por 5,9 s;
  - 2026-12-28, teste de integração em contêiner, `main` em `feb0b355`: `UpdatedAt` mudou em
    3 de 3 `GET`, sem nome nem e-mail novo. Com a linha do perfil presa por outra transação,
    o `GET` só terminou depois que ela foi solta.
- Causa: `RequestAuth.EnsureProfileAsync` atualiza `UpdatedAt` e grava em todo pedido
  autenticado. Roda no filtro de permissão e de novo no endpoint, dentro da transação do
  RLS, que só fecha no fim do pedido. `SsoProfileLinker` faz o mesmo com o SSO ligado. No
  código só se achou quem grava `UserProfile.UpdatedAt`, e não quem o lê.
- Arquivos: `apps/api/RequestAuth.cs` e `src/VibeChat.Infrastructure/SsoProfileLinker.cs`.
- Resultado esperado: o perfil só é gravado quando nome, e-mail ou `Subject` mudam.
  Continuam iguais o primeiro login, a ligação do convite pendente (`pending:{email}`,
  B-068) e as regras de conflito do SSO.
- Risk class: R2.
- Owner automático: Directory (B).
- Critério de resolução: um pedido sem mudança termina com outra transação segurando a linha
  do perfil e não altera `UpdatedAt`; nome ou e-mail novo continua sendo gravado, com e sem
  SSO; os testes falham sem a correção; finding `Done`.

### BUG-045 — Evento que derruba o processo não conta tentativa e prende a fila

- Status: **Done** — PR #261. A tentativa é gravada antes do trabalho. A linha que derruba
  a API ou o worker, ou que não consegue ser gravada, chega às 20 tentativas e sai da fila,
  e as outras são entregues. Coberto por testes de integração.
- Severidade: **Alta**. A API e o worker caem em sequência, as mensagens param de chegar ao
  vivo em todos os tenants, e reiniciar não resolve. É prevenção: hoje não se conhece evento
  que derrube o processo.
- Observado em: 2026-12-24, teste de integração em contêiner, `main` em `937930df`. A
  reprodução, a causa, as medidas e o que fica de fora estão em `OPS-OUTBOX-CRASH`, em
  [operational-findings.md](../roadmap/operational-findings.md#ops-outbox-crash).
- Arquivos: `src/VibeChat.Infrastructure/Outbox/OutboxProcessor.cs` e
  `apps/api/Endpoints/AdministrationEndpoints.cs`, que não conta como falha a primeira
  tentativa em andamento.
- Risk class: R2.
- Owner automático: Backend (C).
- Critério de resolução: `OutboxUnfinishedAttemptTests` passa, e falha sem a correção;
  finding `Done`.

### BUG-044 — Mensagem movida ou encaminhada durante a verificação do arquivo chega sem ele

- Status: **Aberto**.
- Severidade: **Média**. Quem recebe não sabe que faltou um arquivo, e a resposta não avisa
  quem moveu ou encaminhou. Não é **Alta**: só acontece com o antivírus ligado
  (`Files:MalwareScan:Enabled`, desligado por padrão) e enquanto o arquivo não foi liberado.
  Não é **Baixa**: o arquivo faz parte da mensagem.
- Observado em: 2026-12-28, teste de integração em contêiner (API em memória, Postgres e
  MinIO reais), `main` em `feb0b355`, com o antivírus ligado e o arquivo em `PendingScan`.
  Esperado: o arquivo acompanha a mensagem, ou a operação é recusada com um motivo.
  Observado: mover responde 200 e encaminhar, 202; nos dois a mensagem chega ao destino com
  zero anexos.
- Causa: `CopyAttachmentsAsync()`, ao mover, e `ForwardAsync()` só copiam anexos com
  `Status == Ready`. Pelo código, um arquivo em `ScanFailed` cai no mesmo filtro; isso não
  foi medido.
- Arquivos: `MessageHistoryCommands.cs` e `MessageWriter.cs`, em
  `src/VibeChat.Infrastructure/Messaging/`.
- Resultado esperado: a cópia acompanha o estado da verificação e recebe o resultado, ou a
  operação é recusada com um código de erro claro e texto na tela. A cópia nunca libera um
  arquivo não verificado nem um em quarentena. Distinto do BUG-035, em que os anexos
  apareciam ao recarregar.
- Risk class: R2.
- Owner automático: Messaging + Files (C).
- Critério de resolução: mover e encaminhar com arquivo em `PendingScan`, `ScanFailed` e
  `Quarantined` têm comportamento definido, na API e na tela, com testes que falham sem a
  correção; finding `Done`.

### BUG-043 — "Buscar mensagens" pela paleta não leva à busca

- Status: **Aberto**.
- Severidade: **Média**. O foco volta para o campo de mensagem, e a busca digitada em
  seguida cai na conversa. Não é **Alta**: clicar no campo de busca funciona. Não é
  **Baixa**: Enter envia a busca como mensagem.
- Observado em: 2026-12-24, stack isolada em Docker, na `main`. Passos: com o cursor no
  campo de mensagem, Ctrl+K, "Buscar mensagens", Enter. Esperado: foco em `#vc-search`.
  Observado: o foco termina no campo de mensagem.
- Hipótese: `execute()` chama `focusSearch()` com o diálogo ainda aberto. Quando ele é
  destruído, o `cdkTrapFocusAutoCapture` devolve o foco a quem o tinha antes.
- Arquivos: `apps/web/src/app/features/chat/command-palette/command-palette.ts`
  (`execute`, `focusSearch`), no teto de linhas de `tests/architecture/SourceLineLimits.cs`.
- Resultado esperado: "Buscar mensagens" termina com o foco no campo de busca, esteja onde
  estiver o cursor antes de abrir a paleta. Distinto do BUG-051, em que o foco sai da busca
  quando o histórico chega.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: teste unitário e um caso em
  `tests/e2e/specs/command-palette.spec.ts`, com o cursor antes no campo de mensagem, que
  falham sem a correção; finding `Done`.

### BUG-042 — Cota do hub esgotada interrompe o tempo real até recarregar a página

- Status: **Done** — PR #267. A web pede de novo, sozinha, cada canal que a API não pôde
  responder, com espera de 1 s a 12 s, e para quando ela diz sim ou nega o acesso. Quando o
  canal entra, busca as mensagens perdidas e acerta o contador de não lidas. Uma chamada
  recusada não conta mais como queda, e a faixa não fica presa. Vale para a página que abre,
  para a conexão que cai e para outras falhas do servidor. A cota e o contrato do hub não
  mudaram. Coberto por testes unitários (`chat-hub-channels.spec.ts`,
  `chat-hub-connection.spec.ts`, `message.store.reconnect.spec.ts`,
  `message.store.load-channel.spec.ts` e `message-read-cursor.spec.ts`) e pelo E2E
  `hub-quota.spec.ts`.
- Corrigido junto, no mesmo caminho:
  - depois de qualquer queda da conexão, os outros canais não contavam o que chegou durante
    ela;
  - quando um servidor saía para manutenção, o aviso ficava na tela, e o que chegou durante a
    troca não aparecia no canal aberto;
  - o canal aberto sem rede continuava vazio depois que a conexão voltava;
  - a mensagem que chegava com a janela sem foco continuava não lida no servidor depois que a
    pessoa voltava;
  - a mensagem que a API já tinha contado somava de novo quando chegava ao vivo logo depois. Já
    acontecia ao abrir a página.
- Severidade: **Alta**. A pessoa deixa de receber mensagens ao vivo em parte dos canais, sem
  nenhum aviso, até recarregar. Com 60 canais e conversas, um F5 basta; com 120, basta abrir
  a página. Não é **Média**: receber mensagens é a tarefa principal, e a tela não mostra que
  parou.
- Observado em: 2026-12-24, stack isolada em Docker, com a web do PR #256, hoje na `main`.
  Cada pessoa tem 120 chamadas ao hub por minuto por tenant, somando abas e aparelhos, e
  abrir a página gasta uma por canal. Esperado: quando a cota volta, a página se recupera.
  Observado:
  - 65 canais, página aberta duas vezes em 13 s: 134 chamadas, 14 recusadas e 13 canais sem
    entrada. Com a cota já renovada, a mensagem chegou ao vivo em 20 de 20 canais com
    entrada e em 0 de 4 sem ela;
  - cota já esgotada ao abrir: a faixa "Reconectando ao tempo real…" continuava aos 105 s,
    com a cota renovada antes dos 45 s, e a mensagem de outra pessoa no canal aberto não
    apareceu. Só recarregar resolveu.
- Causa, lida no código: a API recusa com `HubException("Rate limit exceeded.")`, e a web
  não tenta de novo.
  1. `joinChannel()` põe o canal em `joinedChannelIds` antes da resposta. Recusado, ele
     continua contando como dentro, e `joinChannels()` não o pede outra vez;
  2. `rejoinAllChannels()` engole cada recusa e só roda ao conectar e ao reconectar;
  3. `startConnection()` trata a recusa do primeiro `Heartbeat` como queda. A nova tentativa
     (`HubRetrySession`) chama `connect()`, que desiste porque a conexão está aberta;
  4. no servidor, `EnsureHubRateLimitAsync` conta `JoinChannel`, `Heartbeat`, `SetAway` e
     `SendTyping` na mesma cota.
- Arquivos: `chat-hub.service.ts`, `chat-hub-channels.ts`, `channel-unread.ts`,
  `message-runtime.ts`, `message-timeline.ts`, `message-ingest.ts` e `message-read-cursor.ts`,
  em `apps/web/src/app/core/services/`. A cota fica em
  `src/VibeChat.Infrastructure/Redis/ChatHub.cs`.
- Resultado esperado: a web se recupera sozinha. Só conta como dentro o canal aceito, repete
  os recusados quando a cota volta e não confunde recusa com queda. Aumentar a cota não
  resolve. Entrar em todos os canais com uma chamada só é uma opção, com autorização canal a
  canal; ela muda o contrato do hub.
- Risk class: R2. Preservar a autorização por canal e o isolamento entre tenants.
- Owner automático: Frontend (D) + Realtime (C).
- Critério de resolução: com a cota esgotada, a página volta a receber ao vivo em todos os
  canais depois que ela renova, sem recarregar, e a faixa sai sozinha; há teste unitário e
  E2E que falham sem a correção; finding `Done`. Distinto do BUG-006, em que a conexão caía.

### BUG-041 — Imagem que carrega e troca de canal tiram a conversa do lugar

- Status: **Aberto**. É o B4 de [refatoracao-ui.md](refatoracao-ui.md), que não tinha sido
  reproduzido.
- Severidade: **Média**. A conversa abre ou fica antes do fim, com o botão "Ir para a mais
  recente" na tela, sem ninguém ter rolado; em outro caso, some a marca de onde começam as
  novas. Não é **Alta**: nada se perde, e o botão leva ao fim. Não é **Baixa**: acontece na
  maioria das vezes em conversa com imagens.
- Observado em: 2026-12-24, stack isolada em Docker, `main` em `f71c960e`, e de novo com o
  PR #256. Esperado: a conversa fica no fim, ou no divisor de não lidas. Observado:
  1. imagem que carrega. De 6 imagens enviadas em seguida, 5 deixaram a lista de quem envia
     de 180 a 414 px antes do fim. Ao abrir uma conversa que termina em 6 imagens, a lista
     parou de 181 a 1.635 px antes do fim em 5 de 6 vezes (6 de 6 com o PR #256);
  2. divisor "Novas mensagens". Quem está no fim de um canal longo e abre outro, menor, com
     não lidas, não o vê: 6 de 6 vezes. A lista para no lugar certo e o botão conta as
     novas, mas nada mostra onde elas começam.
- Causa: `onScroll()` mede a distância até o fim em qualquer evento de rolagem, também nos
  que o navegador ou o próprio app causaram, e trata o resultado como gesto da pessoa.
  1. a `<img>` de `attachment-preview.ts` nasce sem altura e cresce ao carregar. O evento
     chega um quadro depois e já lê mais que `NEAR_BOTTOM_PX` (80): `setNearBottom(false)`
     solta a lista do fim;
  2. a lista herda o `scrollTop` do canal anterior. `dismissUnreadIfPast()` acha o divisor
     acima da janela e o descarta antes da âncora de `afterChannelOpen()`.
- Arquivos: `timeline.ts` (no teto de linhas de `tests/architecture/SourceLineLimits.cs`) e
  `timeline-scroll.ts`, em `apps/web/src/app/features/chat/timeline/`, e
  `apps/web/src/app/shared/ui/attachment-preview/attachment-preview.ts`.
- Resultado esperado: a conversa só sai do fim por gesto da pessoa. A imagem ocupa o lugar
  dela antes de carregar, com a proporção que o placeholder já usa (`aspectRatio()`). O
  divisor só sai depois de ter aparecido. Quem lê o histórico não é puxado para o fim.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: os dois casos caem a zero nas mesmas condições; há teste unitário e
  E2E para cada um, que falham sem a correção; os E2E `timeline-*` passam com `--retries=0`;
  finding `Done`.

### BUG-040 — Lote do outbox desfeito ao terminar em outro tenant, e avisos antes de gravar

- Status: **Done** — PR #260. Cada transação do outbox leva linhas de um tenant só, uma
  transação depois da outra, e a que não consegue gravar não segura as outras. A varredura
  do antivírus saiu do lote das mensagens: vai antes dele, um arquivo por transação, como
  as miniaturas (BUG-034). O `AttachmentScanCompleted` e o `LinkPreviewReady` viram linhas
  do outbox, gravadas junto com o resultado. O `MessageCreated` e o `MessageMoved` levam o
  estado da varredura lido na hora de publicar, e na web `KnownAttachments` (o
  `KnownThumbnails` do BUG-034) guarda o resultado que chega antes da mensagem, no canal e
  na thread. Coberto por testes de integração na API e unitários na web.
- Severidade: **Alta**. Com mais de um tenant, um webhook ou o antivírus bastam para o lote
  ser desfeito a cada 750 ms. O webhook recebe a mesma mensagem sem parar, o arquivo não
  sai de "Verificando arquivo", e as linhas dos outros tenants que estão no lote também
  voltam para a fila. Não é **Média**: recarregar não resolve.
- Observado em: 2026-12-24, testes de integração em contêiner (API em memória, Postgres e
  MinIO reais), `main` em `f71c960e`. Esperado: cada linha sai da fila uma vez, e quem ouve
  um aviso encontra o que ele anuncia. Observado:
  - uma mensagem, um webhook e, no fim da fila, uma linha de outro tenant: 6 ciclos, 6
    lotes desfeitos, 6 POSTs da mesma mensagem;
  - o mesmo com um arquivo a varrer: 6 lotes desfeitos, e o anexo continua `PendingScan`;
  - quem pede o arquivo ao ouvir `AttachmentScanCompleted`, ou a imagem ao ouvir
    `LinkPreviewReady`, recebe 404;
  - com o antivírus ligado e o envio logo depois do upload, quem recebe ouve primeiro
    `Clean` e depois a mensagem com `PendingScan`. No navegador, 17 de 20 mensagens ficam em
    "Verificando arquivo" até recarregar.
- Causa: três.
  - `ProcessBatchCoreAsync` trocava o tenant da sessão a cada linha e só gravava depois da
    última. O que um tratador tinha mudado em outro tenant ficava fora do alcance do RLS, a
    gravação falhava e o lote inteiro voltava, sem contar tentativa.
  - Os dois avisos eram publicados no meio do lote, antes do commit. O da varredura ainda
    saía antes da mensagem que leva o arquivo.
  - O payload do `MessageCreated` é gravado no envio, com o estado daquela hora, e a web
    descartava o aviso de um anexo que ainda não conhecia.
- Arquivos: `src/VibeChat.Infrastructure/Outbox/OutboxProcessor.cs`,
  `src/VibeChat.Infrastructure/Files/AttachmentScanRunner.cs`,
  `src/VibeChat.Infrastructure/LinkPreviewGenerator.cs` e, em
  `apps/web/src/app/core/services/`, `known-attachments.ts`, `message-runtime.ts` e
  `thread.store.ts`.
- Resultado esperado: o lote que termina em outro tenant grava o que mudou e sai da fila;
  os dois avisos só saem depois de gravados; e quem recebe um arquivo com o antivírus
  ligado o vê liberado ou bloqueado sem recarregar, na ordem que for.
- Fora da correção: uma gravação que falha sempre continua sendo repetida sem contar
  tentativa. Antes ela parava a fila de todos. Agora para a do próprio tenant, e a dos
  outros só se ele juntar 20 linhas na frente delas. Corrigido no BUG-045.
- Risk class: R2.
- Owner automático: Files (C) + Frontend (D).
- Critério de resolução: os testes de `OutboxSavesThenTellsTests` e de
  `known-attachments.spec.ts` passam, e sem a correção acusam as três causas; finding
  `Done`.

### BUG-039 — Clipe de anexo vira o controle do navegador durante o envio

- Status: **Aberto**.
- Severidade: **Média**. A cada envio o ícone some, e no lugar aparece, cortado, o texto do
  campo de arquivo do navegador, no idioma dele. Não é **Alta**: nada fica bloqueado, e o
  clipe volta na confirmação. Não é **Baixa**: acontece em todo envio, para todos, na tela
  mais usada.
- Observado em: 2026-12-24, stack isolada em Docker, `main` em `ca02dc6f`. Passos: enviar
  uma mensagem e olhar o clipe até o servidor confirmar. Esperado: o clipe, esmaecido.
  Observado: no lugar dele fica "Choo", começo de "Choose Files". Pelo código, o mesmo deve
  acontecer com o limite de anexos atingido, porque o `[disabled]` é o mesmo; isso não foi
  medido.
- Causa: a regra global de campo desligado em `styles.scss`, com `opacity: 1 !important` e
  fundo próprio, vence o `.composer__attach input { opacity: 0 }` de `composer.scss`. No
  envio a `opacity` calculada vai de 0 a 1. Forçando 0, o clipe continua à vista.
- Arquivos: `apps/web/src/styles.scss` e
  `apps/web/src/app/features/chat/composer/composer.scss`.
- Resultado esperado: o campo fica escondido de um jeito que a regra global não desfaz, como
  o `clip-path` do `vc-file-input`, sem perder o clique, o foco por teclado nem o nome
  acessível. Outro campo escondido só com `opacity: 0` que fique desligado tem o mesmo
  defeito.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: com o envio retido e com o limite de anexos atingido, o clipe
  continua na tela, esmaecido, nos temas claro e escuro; há um teste que falha sem a
  correção; finding `Done`.

### BUG-038 — Digitar um texto longo tira a conversa do fim

- Status: **Aberto**.
- Severidade: **Média**. Com a conversa no fim, escrever várias linhas deixa a lista parada
  antes dele, sem a pessoa ter rolado. Não é **Alta**: nada se perde, e descer a lista
  resolve. Não é **Baixa**: acontece a cada texto longo num canal com rolagem.
- Observado em: 2026-12-24, stack isolada em Docker, `main` em `ca02dc6f` e com o PR #256; o
  `autosize()` não mudou até `feb0b355`. Passos: num canal com rolagem, no fim, digitar
  tecla por tecla um texto de várias linhas. Esperado: a lista acompanha o fim. Observado:
  - fora do fim em 674 de 820 quadros na `main` e em 780 de 941 com o PR #256;
  - a lista para 60 px antes do fim com o campo em algumas linhas e 98 px com ele mais alto.
    Com 98 px aparece o botão "Ir para a mais recente".
- Causa: `autosize()` põe `height: auto`, lê `scrollHeight`, o que força um layout, e só
  então define a altura, duas vezes por tecla: em `onInput()` e no efeito do valor. Durante
  a leitura o campo volta a uma linha, a janela da lista cresce, e o navegador reduz o
  `scrollTop`. Como a janela termina do mesmo tamanho, o `ResizeObserver` de
  `TimelineStickyBottomPin` não dispara, e a rolagem parece a pessoa saindo do fim.
- Arquivos: `apps/web/src/app/shared/ui/textarea/textarea.ts` (`autosize`).
- Resultado esperado: a altura do texto é medida sem encolher o campo na página e sem
  `setTimeout`. O `vc-textarea` continua crescendo e encolhendo nas outras telas, e quem lê
  o histórico não é puxado para o fim. Distinto do BUG-036, que tratou só o envio.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: digitando e apagando de uma linha até a altura máxima, a lista fica
  no fim em todos os quadros, e o botão não aparece; há um teste que falha sem a correção;
  finding `Done`.

### BUG-037 — Mensagens enviadas ao mesmo tempo na mesma conversa falham com erro 500

- Status: **Done** — PR #258. O `seq` agora é tomado com a linha da conversa travada no
  banco até o commit: quem chega junto espera a vez, e todas as mensagens são aceitas, com
  números seguidos. Vale para envio, encaminhamento, movimentação, enquete, mensagem de
  sistema, importação e backup. Dois pedidos simultâneos com a mesma chave de idempotência
  recebem a mesma mensagem. O que demora saiu do trecho travado. Coberto por testes de
  integração e de RLS.
- Severidade: **Alta**. A mensagem não é enviada: fica marcada como falha, e a pessoa
  precisa reenviar à mão. Ninguém fez nada de errado, e quanto mais movimentada a conversa,
  mais acontece. Não é **Média**: enviar mensagem é a tarefa principal do produto.
- Observado em: 2026-12-24, teste de integração em contêiner (API em memória, Postgres
  real), `main` em `ca02dc6f`, um canal e cada envio de uma pessoa diferente. Esperado:
  todos aceitos. Observado: em pares simultâneos, 9 de 24 envios recusados; em grupos de
  5, 39 de 60; em grupos de 20, 197 de 240. Em ritmo de conversa, 7 de 61 a 5 mensagens
  por segundo e 120 de 234 a 20 por segundo. Todas as recusas são `23505` em
  `IX_messages_ConversationId_Sequence`. Tempos antes e depois em
  [performance-escalabilidade.md](../architecture/performance-escalabilidade.md#envios-simultâneos-na-mesma-conversa).
- Causa: `ConversationSequenceStore.NextAsync` lia `LastSequence`, somava 1 em memória e só
  gravava no `SaveChanges` do fim do envio. Duas transações que se cruzavam na conversa
  calculavam o mesmo `seq`, e a segunda violava o índice único. A chave de idempotência
  tinha a mesma corrida: consultada no começo, gravada no fim.
- Arquivos: `src/VibeChat.Infrastructure/Persistence/ConversationSequenceStore.cs`,
  `EfStores.cs` (`ClaimAsync`), `src/VibeChat.Infrastructure/Messaging/MessageWriter.cs`,
  `MessageHistoryCommands.cs`, `src/VibeChat.Infrastructure/PollsInfrastructure.cs`,
  `Import/ImportPublisher.cs`, `Administration/ChatBackupService.cs`,
  `Integrations/AutomationService.cs` e os endpoints de envio em `apps/api`.
- Resultado esperado: envios simultâneos na mesma conversa (canal, DM, grupo, thread,
  tópico, conversa nova, encaminhamento) são aceitos, com `seq` contínuo e sem repetição.
  Regras em [contratos.md](../architecture/contratos.md#geração-do-seq).
- Risk class: R2.
- Owner automático: Messaging (C).
- Critério de resolução: os testes de `ConversationSequenceIntegrationTests` passam e falham
  sem a correção; o tempo do envio fora de disputa não piora; finding `Done`.

### BUG-036 — Mensagem em envio aparece acima do histórico, e a lista pode parar antes do fim

- Status: **Done** — PR #256, em três partes:
  1. a mensagem em envio entra no fim da lista, onde vai ficar, e a que falhou
     continua onde estava (`compareMessagesBySeq`);
  2. a lista vai para o fim no mesmo quadro em que cresce, e não no seguinte
     (`TimelineStickyBottomPin`, `TimelineScrollAnchorController`). Numa conversa
     com não lidas, ela solta o fim antes de ir ao divisor "Novas mensagens":
     passar por ele o tiraria da tela;
  3. o que acabou de chegar é decidido mensagem a mensagem, e não pela última
     linha (`TimelineArrivals`).

  Coberto por testes unitários e pelo E2E `timeline-send.spec.ts`, que retém o
  envio e atrasa a exclusão do rascunho. Sem qualquer uma das partes, ele falha.
  O divisor é coberto pelo `timeline-anchor.spec.ts`.
- Severidade: **Média**. Quem envia não vê a própria mensagem durante o envio e,
  às vezes, nem depois. Não é **Alta**: nada se perde, e descer a lista mostra a
  mensagem. Não é **Baixa**: acontecia em todo envio num canal com rolagem.
- Observado em: 2026-12-24, stack isolada em Docker, `main` em `ca02dc6`, UI em
  pt-BR. Passos: abrir um canal com mais mensagens do que cabem na janela e
  enviar uma. Esperado: ela aparece no fim, e a lista fica lá. Observado:
  - em 24 de 24 envios, a mensagem ficou na primeira posição da lista, fora da
    tela, até o servidor confirmar;
  - em 7 desses 24, a lista parou a 45 ou 115 px do fim, com 3 a 10% da mensagem
    visível; em 5, com o botão "Ir para a mais recente" na tela;
  - quem lia o histórico e enviava a primeira mensagem da página continuou lá em
    6 de 6 vezes, a mais de 500 px do fim.
- Causa:
  1. a mensagem só recebe `seq` do servidor. Sem ele, contava como 0 e ia para o
     começo. A última linha não mudava, e a lista tratava a entrada como página
     antiga: não rolava;
  2. enviar esvazia o campo de texto, a janela da lista cresce e o navegador muda
     o `scrollTop` sozinho. A lista só ia para o fim no quadro seguinte, e o
     evento de rolagem chegava antes: parecia que a pessoa tinha saído do fim;
  3. com a mensagem em envio no lugar certo, a última linha deixa de dizer se
     chegou algo: a mensagem de outra pessoa entra acima dela.
- Arquivos: `message-sync.ts`, `message-commands.ts` e `thread-send.ts` em
  `apps/web/src/app/core/services/`; `timeline.ts`, `timeline-scroll.ts` e
  `timeline-arrivals.ts` em `apps/web/src/app/features/chat/timeline/`.
- Resultado esperado: a mensagem aparece inteira no fim da lista assim que é
  enviada e não sai de lá na confirmação. Quem lê o histórico só vai para o fim
  com o próprio envio; o que os outros mandam é contado no botão.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: com o envio retido, a mensagem é a última e está inteira
  na tela; depois da confirmação, continua assim e sem o botão "Ir para a mais
  recente"; os testes novos falham sem a correção; finding `Done`.

### BUG-035 — Mensagem movida chega sem os anexos no canal de destino

- Status: **Done** — PR #257. O `MessageMoved` leva os anexos da cópia, com a miniatura
  lida na hora de publicar, como o `MessageCreated` (BUG-034). A cópia de um anexo com a
  miniatura ainda `Pending` ganha o próprio job. Envio, encaminhamento e movimentação
  montam essa parte no mesmo lugar, `AttachmentEvents`. Coberto por testes de integração:
  mensagem e thread, com a miniatura pronta antes do envio, antes do evento e depois dele,
  e a mensagem movida no meio da geração, que não espera por ela.
- Severidade: **Média**. Quem está no canal de destino não sabe que a mensagem tem arquivo
  até recarregar. Não é **Alta**: recarregar resolve, menos quando a mensagem é movida
  antes de a miniatura do original ficar pronta, coisa de um ou dois segundos. Não é
  **Baixa**: acontece com toda mensagem movida que tem anexo.
- Observado em: 2026-12-24, stack isolada em Docker, no código do PR #255, Alice
  (Moderator) e Bob via DevAuth, Bob com o canal de destino aberto, UI em pt-BR. Passos:
  Alice envia uma imagem e um PDF e move a mensagem, ou a thread, com a miniatura pronta
  ou ainda `Pending`. Esperado: Bob vê a imagem, a página do PDF e o número de páginas.
  Observado: só o texto, em 8 de 8. Recarregar resolve com a miniatura pronta; com ela
  `Pending`, 4 de 4 ficam no bloco cinza, que não abre o arquivo. O painel da thread
  movida busca as mensagens ao abrir, então nele só o bloco cinza aparece.
- Causa: duas.
  - O payload do `MessageMoved` não levava `attachments`, e a web monta a mensagem só com
    o que vem no evento.
  - A cópia herda o `ThumbnailStatus`, e o job do `files.attachment.ready` atualiza só o
    anexo original. A cópia feita enquanto ele estava `Pending` não tinha job nenhum.
- Arquivos: `src/VibeChat.Infrastructure/Messaging/MessageHistoryCommands.cs`,
  `MessageWriter.cs`, `src/VibeChat.Infrastructure/Files/AttachmentEvents.cs` e
  `src/VibeChat.Infrastructure/Outbox/OutboxProcessor.cs`.
- Resultado esperado: a mensagem movida aparece com a imagem, o PDF e o número de páginas
  sem recarregar, no canal e na thread.
- Fora da correção: cópias que já estavam presas em `Pending` no banco continuam assim.
- Risk class: R2.
- Owner automático: Messaging + Files (C).
- Critério de resolução: com duas sessões abertas, quem está no destino vê a imagem e o PDF
  da mensagem movida, com a miniatura pronta e ainda pendente; os testes novos falham sem a
  correção; finding `Done`.

### BUG-034 — Miniatura do anexo não aparece para quem recebe até recarregar

- Status: **Done** — PR #255. O outbox grava as miniaturas antes do lote das mensagens,
  cada uma na própria transação; o aviso vira uma linha do outbox, gravada junto com a
  miniatura. O `MessageCreated` leva a de cada anexo, lida na hora de publicar
  (`RefreshThumbnailsAsync` em `OutboxProcessor`). Na web, `KnownThumbnails` guarda o
  `AttachmentThumbnailReady` que chega antes da mensagem e completa as cópias que chegam
  sem resultado, no canal e na thread. A cópia encaminhada com a miniatura ainda
  `Pending` ganha o próprio job, e a miniatura fica na pasta `_thumb/` do original, a
  mesma para todas as cópias. Coberto por testes unitários na web e de integração na API,
  nas duas ordens dos eventos.
- Severidade: **Média**. Quem recebe vê o cartão no lugar da página do PDF, ou baixa a
  imagem original inteira, mas abre o arquivo. Não é **Alta**: o único caso que impede
  abrir é o da cópia encaminhada antes de a miniatura do original ficar pronta, coisa
  de um ou dois segundos. Não é **Baixa**: acontece em quase todo envio com o canal
  aberto.
- Observado em: 2026-12-24, stack isolada em Docker, `main` em `55776d4`, Alice e Bob
  via DevAuth, os dois com o `#geral` aberto, UI em pt-BR. Passos: Alice anexa e envia,
  na hora ou 2,5 s depois. Esperado: Bob vê a miniatura e, no PDF, o número de páginas.
  Observado: cartão em 10 de 10 PDFs e a imagem original em 10 de 10 PNGs; igual na
  thread e no encaminhamento. Alice perde o número de páginas do PDF. Recarregar
  resolve, menos na cópia encaminhada com a miniatura `Pending`: 10 de 10 ficam no
  bloco cinza, que não abre o arquivo.
- Causa: cinco, somadas.
  - O payload do `MessageCreated` é gravado no envio e não levava os campos da
    miniatura.
  - O `AttachmentThumbnailReady` sai uma vez só, e a web o descartava quando a mensagem
    ainda não estava na lista. Com o gerador rápido, ele quase sempre chega antes.
  - O aviso saía antes de o resultado estar gravado, porque o lote do outbox grava só no
    fim. Quem pedia a miniatura nesse intervalo recebia 404 e ficava com o cartão ou com
    a imagem original.
  - O job do `files.attachment.ready` atualiza só o anexo original. A cópia feita
    enquanto ele estava `Pending` não tinha job nenhum.
  - O fim do lote grava com o tenant da última linha. Se ela era de outro tenant, o RLS
    escondia o anexo e o lote inteiro era desfeito, a cada nova tentativa.
- Arquivos: `src/VibeChat.Infrastructure/Outbox/OutboxProcessor.cs`,
  `src/VibeChat.Infrastructure/Messaging/MessageWriter.cs` (`ForwardAsync`),
  `modules/Files/FilesDomain.cs` (`BuildThumbnailKey`),
  `apps/web/src/app/core/services/known-thumbnails.ts`, `message-runtime.ts`,
  `thread.store.ts` e `chat-hub-payload.ts`.
- Resultado esperado: a miniatura aparece sem recarregar, na ordem que for, no canal, na
  thread e no encaminhamento, e o autor mantém o número de páginas.
- Fora da correção:
  - cópias que já estavam presas em `Pending` no banco continuam assim;
  - com a varredura de malware ligada (vem desligada), quem recebe ficava em "Verificando
    arquivo" pelo mesmo motivo. Corrigido no BUG-040.
- Risk class: R2.
- Owner automático: Files (C) + Frontend (D).
- Critério de resolução: com duas sessões abertas, quem recebe vê a miniatura do PDF e
  da imagem nas duas ordens; os testes novos falham sem a correção; finding `Done`.

### BUG-033 — Paleta reaberta perde o foco para o campo de mensagem

- Status: **Done** — PR #254. O pedido de foco do campo de mensagem agora espera
  o overlay fechar (`composerFocusDue` em `CommandPaletteService`). Com a paleta
  ou a folha de atalhos aberta, o foco fica nela; quando ela fecha, vai para o
  campo da conversa escolhida. Escolher outro item descarta o pedido anterior.
  Coberto por testes unitários no serviço, na paleta e no composer, e pelo E2E
  `command-palette.spec.ts`, que segura o histórico.
- Severidade: **Média**. O que a pessoa digita cai na conversa recém-aberta, e
  Enter envia o texto como mensagem. Não é **Alta**: só acontece se a paleta for
  reaberta antes de o histórico chegar, e nada fica bloqueado. Não é **Baixa**:
  uma busca pode virar mensagem para outra pessoa.
- Observado em: 2026-12-24, stack isolada em Docker, `main` em `cda41d6`, Alice via
  DevAuth, UI em pt-BR. Passos: Ctrl+K, escolher o Bob, Ctrl+K de novo antes de a
  conversa carregar, digitar. Esperado: o texto entra na paleta. Observado, com o
  histórico retido: o foco foi para o `textarea` com a paleta aberta, e `demo`
  virou rascunho para o Bob. Em outra rodada, `geral` e Enter enviaram a mensagem
  `geral`. Na suíte E2E, era a falha intermitente de `command-palette.spec.ts:45`
  em máquina carregada.
- Causa: `execute()` (pessoa) e `openChannel()` em `command-palette.ts`, e
  `cycleActiveChannel()` em `shell.page.ts` (Alt+↑/↓), chamam
  `requestComposerFocus()` depois de `await messages.loadChannel(...)`. O efeito
  do composer focava o campo na hora, sem olhar se havia overlay aberto.
- Arquivos: `apps/web/src/app/core/services/command-palette.service.ts`
  (`composerFocusDue`, `consumeComposerFocus`, `closePalette`),
  `apps/web/src/app/features/chat/composer/composer.ts` (efeito de foco).
- Resultado esperado: a paleta aberta mantém o foco, por mais que o histórico
  demore. Ao fechar com Escape, o foco vai para o campo da conversa escolhida.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: com o histórico retido, a paleta reaberta mantém o foco
  e recebe o que é digitado; Escape leva o foco ao campo de mensagem; os testes
  novos falham sem a correção; finding `Done`.

### BUG-032 — Drawer de perfil de membro não fecha com Escape

- Status: **Done** — PR #245. O drawer passou a escutar Escape no próprio
  componente (`host: '(document:keydown.escape)'`), com guard para não agir
  fechado. Verificado no lab (DM com Bob, Ver perfil, Escape): o drawer e o
  backdrop somem e o foco volta para Ver perfil; Fechar painel segue
  funcionando. Coberto por `member-profile-drawer.spec.ts` (3 testes).
- Severidade: **Baixa**. Ver perfil abre e Close panel fecha o drawer. Escape
  não fecha, e o backdrop cobre o resto da página até o botão. Não é
  **Média**: o contorno é um clique em Close panel, sem reload e sem painel
  empilhado. Não é **Alta**: abrir o perfil, ler e voltar ao chat seguem.
- Observado em: 2026-10-27, ~19:20 America/Sao_Paulo; lab Compose (`apps` /
  `http://localhost:4200`), viewport ~1280×800, Alice via DevAuth, UI em
  inglês, `main` em `6c90a70`. Passos: abrir a DM com Bob, clicar View
  profile (`ui.profileView`, `data-testid="dm-profile-open"`), apertar
  Escape. Esperado: Escape fecha o drawer, como a busca e os outros painéis.
  Observado: o drawer permanece aberto; o backdrop
  (`.profile-drawer__backdrop`) bloqueia cliques no resto da página; só o
  botão Close panel fecha. Distinto de **BUG-027** (Settings e depois My
  profile empilham, e o overlay só sai com reload) e de **BUG-028** (My
  profile corta o formulário e esconde Save profile). Aqui o drawer é o de
  outro membro, aberto na DM, e o defeito é a tecla Escape.
- Hipótese: `vc-member-profile-drawer` não escuta Escape. `cdkTrapFocus`
  segura o foco e não dispensa o diálogo. `onGlobalKeydown` em
  `shell.page.ts` trata Escape para status, paleta, threads, saved, pins,
  settings, o painel de DM e a busca, e não chama `profiles.close()`. O
  backdrop é `position: fixed; inset: 0` e cobre a página. O botão Close
  panel chama `store.close()`. O template também liga
  `(click)="store.close()"` no backdrop. Hipótese a verificar se esse
  clique fecha; no passe o fechamento observado foi o botão.
- Arquivos: `apps/web/src/app/features/chat/member-profile/member-profile-drawer.ts`,
  `apps/web/src/app/layout/shell.page.ts` (`onGlobalKeydown`,
  `openPeerProfile`), `apps/web/src/app/layout/shell.page.html`
  (`dm-profile-open`), `apps/web/src/app/layout/shell-dialogs.ts`,
  `apps/web/src/app/core/services/member-profile.store.ts` (`open`, `close`).
- Resultado esperado: Escape fecha o drawer de membro e tira o backdrop,
  como a busca. Close panel continua fechando. Distinto de **BUG-027** e
  **BUG-028**.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: no lab, DM com Bob, View profile, Escape fecha o
  drawer e o backdrop; Close panel segue fechando; finding `Done`. Distinto
  de **BUG-027** e **BUG-028**.

### BUG-031 — Knowledge base renderiza fora do layout do shell

- Status: **Done** — PR #245. A terceira coluna do shell deixou de depender da
  lista de stores em `shell--context-open` e passou a `:has(vc-shell-context
  aside)`, o mesmo predicado de `vc-shell-context:has(aside)`. Verificado no
  lab (Compose `apps`, 1280×800, Alice via DevAuth, pt-BR): Conhecimento abre
  na coluna de contexto, com cabeçalho e Fechar, como Inbox e Membros; Fechar
  continua fechando. Decisions, Tasks e Forms entram pela mesma regra.
- Severidade: **Média**. O painel abre, os campos respondem e Close fecha. A
  tarefa de abrir a base ainda se completa. Não é **Alta**: não trava o
  shell, não exige reload e não bloqueia ler nem enviar em `#geral`. Não é
  **Baixa**: o painel não ocupa a coluna de contexto. Cai no canto inferior
  esquerdo, fora do grid, sem o chrome de painel lateral dos outros work
  views — atrapalha achar e usar a base no lugar esperado.
- Observado em: 2026-10-27, ~19:20 America/Sao_Paulo; lab Compose (`apps` /
  `http://localhost:4200`), viewport ~1280×800, Alice via DevAuth, UI em
  inglês, em `#geral`, `main` em `6c90a70`. Passos: logado como Alice, em
  `#geral`, clicar Knowledge na sidebar (work views,
  `data-testid="knowledge-nav"`). Esperado: abrir como os outros painéis de
  work view (Inbox, Saved, Decisions, Tasks, Forms), dentro do layout.
  Observado: o painel Knowledge base (Search pages, Collection name, select
  Workspace, New collection, botão Close) aparece abaixo do app, no canto
  inferior esquerdo, fora do grid do shell e sem estilo de painel lateral ou
  overlay, como se estivesse fora do container. O painel funciona e fecha
  no Close.
- Hipótese: `shell--context-open` em `shell.page.html` não inclui
  `knowledge.panelOpen()`. Sem a classe, `.shell` continua em duas colunas
  e `vc-shell-context` (terceiro filho) cai na linha implícita, coluna 1 —
  canto inferior esquerdo. O viewport ~1280×800 está acima do breakpoint
  estreito (960px), então a regra de overlay fixo de `vc-shell-context` não
  entra. Inbox, Saved e Followed entram em `shell--context-open` e ganham a
  terceira coluna. Decisions (`commitments`), Tasks e Forms também ficam de
  fora dessa classe; o passe não os abriu — hipótese a verificar se o mesmo
  deslocamento vale para eles. A lista `.shell__context > vc-*-panel` que
  estica o conteúdo não inclui `vc-knowledge-panel`. O componente tem estilo
  próprio, mas no lugar errado não parece a coluna de contexto. Close chama
  `knowledge.closePanel()`. Hipótese a verificar.
- Arquivos: `apps/web/src/app/layout/shell.page.html`
  (`shell--context-open`), `apps/web/src/app/layout/shell.page.scss`
  (`.shell`, `.shell--context-open`, `.shell__context`, `vc-shell-context`),
  `apps/web/src/app/layout/shell-context.ts` (`knowledge.panelOpen()`),
  `apps/web/src/app/features/chat/knowledge-panel/knowledge-panel.ts`,
  `apps/web/src/app/features/chat/channel-list/nav-shortcuts.ts`
  (`openKnowledge`), `apps/web/src/app/core/services/knowledge.store.ts`
  (`openPanel`, `closePanel`).
- Resultado esperado: Knowledge abre na coluna de contexto, dentro do grid,
  como Inbox e Saved. Close continua fechando.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: no lab, em `#geral`, Knowledge abre na coluna
  lateral do shell; Close fecha; finding `Done`.

### BUG-030 — Keycloak não sobe em volume novo: id de client duplicado

- Status: **Aberto**
- Severidade: **Média**. Num banco do Keycloak novo o import do realm falha,
  o container reinicia e o login OIDC não abre. Não é **Alta**: no lab a API
  sobe (health 200) e o DevAuth continua — entrar, ler e enviar na tela
  seguem. O efeito é instalação nova do Keycloak. Volume que já importou o
  realm antes não deve ser afetado (hipótese: `--import-realm` ignora realm
  existente). Não é **Baixa**: o servidor de login oficial não fica healthy;
  não é polimento de tela.
- Observado em: 2026-10-20, ~19:15–19:30 America/Sao_Paulo; lab Compose
  (`apps`, volumes novos), `main` em `32977f0`. Container `keycloak`
  (`quay.io/keycloak/keycloak:26.0.2`, `start-dev --import-realm`) não sobe
  e fica reiniciando. Log: `ERROR: Failed to start server in (development)
  mode` / `ERROR: Duplicate resource error` /
  `A different object with the same identifier value was already associated
  with the session: [org.keycloak.models.jpa.entities.ClientEntity#22222222-2222-2222-2222-222222222204]`.
  A API responde health 200. Login DevAuth segue. Login OIDC via Keycloak
  não há, porque o servidor não fica de pé.
- Hipótese: em `infra/keycloak/realm-vibechat.json` o id
  `22222222-2222-2222-2222-222222222204` está em dois clients:
  `vibechat-sso-directory` (~linha 259) e `account-console` (~linha 300).
  O client `vibechat-sso-directory` entrou no PR #203 (`842d864`, B-164 SSO
  broker, 18/10/2026) e reusou o id que `account-console` já tinha. O
  Hibernate recusa a segunda `ClientEntity` com o mesmo identificador e o
  import aborta. `realm-vibechat.staging.json` tem esse id só em
  `account-console`. Hipótese a verificar em deploy já importado:
  `--import-realm` ignora realm existente, então volume antigo não
  reimporta e não bate nesse erro.
- Arquivos: `infra/keycloak/realm-vibechat.json` (`vibechat-sso-directory`,
  `account-console`).
- Resultado esperado: cada client do realm com id único. Com volume novo o
  Keycloak fica healthy e o login OIDC abre. DevAuth de Development segue.
- Risk class: R1.
- Owner automático: Infra (A).
- Critério de resolução: ids únicos no realm (o
  `22222222-2222-2222-2222-222222222204` fica num client só); no lab,
  Keycloak healthy com volume novo; login OIDC funciona; um check (teste ou
  validação de CI) falha se o realm tiver id de client duplicado; finding
  `Done`. Distinto do DevAuth, que já segue neste lab.

### BUG-029 — Busca trata hífen no meio da palavra como exclusão

- Status: **Aberto**
- Severidade: **Baixa**. A busca ainda acha a mensagem pelo começo da palavra
  (`Bem`). O hífen no meio vira exclusão e a consulta inteira volta vazia.
  Contorno: buscar parte da palavra. Não é **Média**: achar a mensagem
  continua possível sem o hífen. Não é **Alta**: buscar, ler e trocar de
  conversa seguem.
- Observado em: 2026-10-15, ~19:00–19:10 America/Sao_Paulo; lab Compose
  (`apps` / `http://localhost:4200`), build local em `bc2229a` (atrás de
  `main` em `d85da4d`), Alice já logada (DevAuth), em `#geral`. Passos: no
  campo de busca do header, digitar `Bem-vindo`. Esperado: a mensagem
  existente `Bem-vindo ao VibeChat Demo.`, de Demo. Observado: `Nothing
  found`. A consulta `Bem` acha a mensagem, e o destaque sai `Bem -vindo`.
  A dica da busca diz `-word to exclude` (catálogo `shell.searchEmpty`:
  `-palavra para excluir`), então o hífen dentro da palavra parece ser lido
  como exclusão. Distinto de **BUG-023** / B-188 (relevância: prefixo,
  acento, pessoa, anexo — já **Done**), de **BUG-022** e de **BUG-026**
  (comportamento do painel do header: alinhamento, fechar ao selecionar,
  painel que permanece ao trocar de conversa).
- Hipótese: `messaging.prefix_tsquery` chama `websearch_to_tsquery`, e o
  Postgres converte `-` no operador `!`. O token `Bem-vindo` vira termo
  positivo `Bem` e negação de `vindo`; a mensagem contém os dois e não
  entra. `Bem` sozinho casa, e o headline marca só esse trecho
  (`Bem -vindo`). `parseSearchQuery` no header não parte esse hífen — o
  corte está na tsquery. A dica descreve `-palavra` como operador, não o
  hífen interno.
- Arquivos: `src/VibeChat.Infrastructure/Persistence/Migrations/20261002180000_VersatileMessageSearch.cs`
  (`prefix_tsquery`, `versatile_tsquery`),
  `src/VibeChat.Infrastructure/SearchInfrastructure.cs`,
  `apps/web/src/app/core/i18n/strings.ts` (`shell.searchEmpty`).
- Resultado esperado: `Bem-vindo` acha `Bem-vindo ao VibeChat Demo.`. O
  hífen no meio da palavra não exclui o trecho seguinte. `-palavra` com o
  operador explícito continua excluindo.
- Risk class: R1.
- Owner automático: Backend (C).
- Critério de resolução: no lab, `Bem-vindo` em `#geral` devolve a mensagem
  de Demo; `Bem` continua achando; `-palavra` ainda exclui; finding `Done`.
  Distinto de **BUG-023** / B-188, **BUG-022** e **BUG-026**.

### BUG-028 — Painel My profile corta o formulário e esconde Save profile

- Status: **Aberto**
- Severidade: **Média**. O painel abre e fecha, e Close panel tira o
  overlay. Salvar o perfil na tela não ficou ao alcance do mouse (caminho
  de teclado não verificado). Não é **Alta**: a tela ainda abre e fecha o
  perfil; o que falha é alcançar Save profile com o mouse, sem travar o
  shell até reload.
- Observado em: 2026-10-15, ~19:00–19:10 America/Sao_Paulo; lab Compose
  (`apps` / `http://localhost:4200`), build local em `bc2229a` (atrás de
  `main` em `d85da4d`; nenhum commit nesse intervalo alterou o painel de
  perfil), Alice já logada (DevAuth). Passos: (1) recarregar
  `http://localhost:4200/app` sem abrir Settings; (2) clicar My profile no
  canto inferior esquerdo. Esperado: o formulário cabe no painel, com Name,
  Role, About, Highlight, Change photo e Save profile visíveis e
  alcançáveis. Observado: o fundo cinza cobre o app; o conteúdo corta
  depois de Change photo; um Save profile parcial fica sob o recorte; a
  roda do mouse não rola o painel; uma faixa branca atravessa o chat por
  volta do meio da tela. Close panel fecha o painel e o overlay some.
  Distinto de **BUG-027** (Settings e depois My profile empilham, e o
  overlay só sai com reload): aqui o caso é um reload limpo, sem Settings,
  e o overlay some ao fechar. Distinto de **BUG-007** (tokens do modo
  escuro).
- Hipótese: o drawer (`vc-member-profile-drawer`, `.profile-drawer`) é
  `position: fixed` com `overflow: auto` e o host é `display: contents`. O
  formulário (nome, cargo, sobre, destaque, foto, salvar) passa da fatia
  visível. No lab o recorte para depois de Change photo, Save profile fica
  parcial e a roda não desloca o conteúdo. A faixa branca no meio do chat
  aparece com o painel aberto e some junto com o overlay. Não há segundo
  painel aberto — distinto do empilhamento de **BUG-027**.
- Arquivos: `apps/web/src/app/features/chat/member-profile/member-profile-drawer.ts`,
  `apps/web/src/app/layout/shell.page.ts` (`openOwnProfile`),
  `apps/web/src/app/layout/shell-dialogs.ts`.
- Resultado esperado: abrir My profile num reload limpo mostra Name, Role,
  About, Highlight, Change photo e Save profile alcançáveis no painel (ou
  o painel rola até o salvar). Close panel tira o overlay e a faixa branca.
  Sem reload.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: no lab, após reload, My profile mostra e deixa
  clicar Save profile com o mouse; a roda rola se o conteúdo passar da
  altura; Close panel limpa overlay e faixa; sem Settings aberto; finding
  `Done`. Distinto de **BUG-027** e de **BUG-007**.

### BUG-027 — Painéis Settings + My profile empilham e travam overlay até reload

- Status: **Aberto**
- Severidade: **Média**. O perfil ainda abre e fecha, mas a UI fica presa com
  overlay escuro e painéis empilhados até Reload — atrapalha o fluxo. Não é
  **Alta**: a tela ainda cumpre a tarefa (abrir e fechar o perfil); só o
  shell fica sujo.
- Observado em: 2026-10-13, ~19:25–19:28 America/Sao_Paulo; lab Compose
  (`apps` / `http://localhost:4200`), Alice em sessão já logada (DevAuth),
  `main` em `bc2229a` (após squash #189 B-117 inbox e #188 B-154). Inbox,
  Saved, Followed, DMs, `#geral`, busca e settings responderam; uma mensagem
  de teste em `#geral`: "passe alice 13/10". Passos do defeito: (1)
  engrenagem Settings; (2) clicar My profile na sidebar; (3) Close panel —
  o perfil fecha, mas Settings, o overlay e o drawer de agendados podem
  ficar. O Close de Settings deixa de ser clicável. Aparecem dois Close
  panel. Só Reload limpa.
- Hipótese: o drawer de perfil (`MemberProfileStore` /
  `vc-member-profile-drawer`, backdrop próprio e `cdkTrapFocus`) e o painel
  de Settings (`NotificationPreferencesStore`, aberto por
  `togglePreferences`) são independentes — `openOwnProfile` não fecha
  Settings, e Settings não fecha o perfil. Não há exclusão mútua. O overlay
  não some ao fechar só o painel de cima; o drawer de agendados
  (`ScheduleStore`) também fica de fora desse fechamento.
- Arquivos: `apps/web/src/app/layout/shell.page.ts` (`togglePreferences`,
  `openOwnProfile`), `apps/web/src/app/layout/shell-context.ts`,
  `apps/web/src/app/layout/shell-dialogs.ts`,
  `apps/web/src/app/features/chat/member-profile/member-profile-drawer.ts`,
  `apps/web/src/app/core/services/notification-preferences.store.ts`,
  `apps/web/src/app/core/services/schedule.store.ts`.
- Resultado esperado: um painel de contexto por vez — abrir My profile fecha
  Settings e o inverso. Fechar remove o overlay. Sem precisar de Reload.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: no lab, abrir um painel fecha o outro; Close tira
  o overlay e não deixa segundo Close panel; sem Reload; finding `Done`.

### BUG-026 — Busca do header: painel permanece aberto ao trocar de conversa

- Status: **Aberto**
- Severidade: **Baixa**. A busca funciona e Escape fecha o painel quando o
  foco está na conversa; o popover só atrapalha visualmente ao navegar. Não
  é **Média**: a troca de conversa e a leitura seguem, sem reload. Não é
  **Alta**: buscar, trocar de canal e ler continuam.
- Observado em: 2026-10-13, ~19:25–19:28 America/Sao_Paulo; lab Compose
  (`apps` / `http://localhost:4200`), Alice em sessão já logada (DevAuth),
  `main` em `bc2229a` (após squash #189 B-117 inbox e #188 B-154). Com a
  busca "bem" e o resultado de `#geral` aberto, clicar @Bob (ou @Demo) na
  sidebar deixa o popover sobre a DM, ainda com
  "1 RESULT · #GERAL · Bem-vindo ao VibeChat Demo". Escape fecha quando o
  foco está na conversa. Distinto de **BUG-022** (desalinhamento na 1ª
  abertura; selecionar opção fecha a barra): aqui o sintoma na navegação é
  o inverso — o popover **não** fecha ao clicar outra conversa.
- Hipótese: `searchOpen` / `searchFocused` não reagem a `activeChannelId`
  nem à navegação da sidebar. O effect de troca de canal fecha DM, membros,
  threads, pins, saved e inbox, mas não a busca. Com query que já pode
  rodar, o effect de busca força `searchOpen.set(true)` e não depende do
  foco. O blur do input (`(blurred)` → `searchFocused.set(false)`) não
  dispara ao clicar um item da rail.
- Arquivos: `apps/web/src/app/layout/shell.page.ts` (`searchOpen`,
  `searchFocused`, effect de `activeChannelId`),
  `apps/web/src/app/layout/shell.page.html` (`(blurred)`, painel de busca).
- Resultado esperado: trocar de canal ou DM com a busca aberta fecha o
  painel (ou limpa os resultados da conversa anterior). Abrir e fechar a
  busca, inclusive Escape, continua. Distinto de **BUG-022**.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: no lab, com o painel aberto, clicar outra conversa
  na sidebar fecha o painel ou descarta o resultado anterior; regressão de
  abrir/fechar a busca; finding `Done`.

### BUG-025 — Filtro da sidebar loga TypeError em setActiveChannel

- Status: **Aberto**
- Severidade: **Baixa**. O filtro ainda estreita a lista e a conversa aberta
  continua usável; a exceção só vai para o console. Não é **Média**: nada no
  fluxo atrapalha — o match aparece e o canal aberto não troca. Não é
  **Alta**: filtrar, ler e enviar seguem.
- Observado em: 2026-09-29; lab Compose (`apps` / `http://localhost:4200`),
  Alice via DevAuth, `main` em `ca4de51` (antes do squash #165). Digitar no
  filtro da rail (placeholder `nav.filterPh`, na sessão “Filter channels,
  recents and members”) estreita a lista (Bob, depois Demo) e `#geral`
  permanece usável. Cada mudança do filtro loga
  `TypeError: i.toLowerCase is not a function`, atribuído a
  `setActiveChannel`. O squash #165 (B-040) não mexe nesse trecho.
- Hipótese: `vc-sidebar-nav` expõe `select = output<string>()`, o mesmo nome
  do evento DOM `select`. O `(select)="onSelect($event)"` do `ChannelList`
  escuta os dois — o output e o `select` nativo que borbulha do `<input>` do
  filtro. O `$event` (um `Event`) segue para `selectChannel` →
  `setActiveChannel`. O objeto é truthy, então o guarda de id vazio não
  retorna, e `idsEqual` chama `toLowerCase` sem exigir string. No bundle de
  produção (nginx) o método `setActiveChannel` conserva o nome e o parâmetro
  vira `i`. O throw ocorre antes de `activeChannelIdSignal.set`, por isso
  `#geral` não muda. `matchesFilter` não entra nesse stack: não chama
  `setActiveChannel`, e a lista que estreita mostra que os nomes deste lab
  (`#geral`, Bob, Demo) são string.
- Arquivos: `apps/web/src/app/shared/ui/sidebar-nav/sidebar-nav.ts`
  (`select`, input do filtro),
  `apps/web/src/app/features/chat/channel-list/channel-list.ts` (`onSelect`),
  `apps/web/src/app/core/services/channel.store.ts` (`setActiveChannel`),
  `apps/web/src/app/core/services/message-sync.ts` (`idsEqual`).
- Resultado esperado: mudar o filtro não loga TypeError e não chama
  `selectChannel`. A lista continua estreitando; o canal aberto não muda.
  Distinto de B-184 (filtro da rail já entregue).
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: no lab, cada mudança no filtro da rail estreita a
  lista sem `TypeError` no console; o canal ativo permanece; regressão do
  filtro (match e vazio) coberta; finding `Done`.

### BUG-024 — Comandos slash não traduzem com o locale

- Status: **Aberto**
- Severidade: **Média** (envio e leitura seguem; quem troca o idioma ainda
  vê `/topico`, `/convidar`, `/ajuda` e o usage em português).
- Observado em: 2026-09-09; relato de produto no lab Compose
  (`apps` / `localhost:4200`). Trocar Configurações → idioma (`en` e outros
  de B-100) atualiza o restante da UI; o menu de `/` no composer, o
  `/ajuda` e as dicas de uso continuam com tokens PT-BR.
- Hipótese: B-087 / `contratos.md` congelam `name` e `usage`
  (`/topico <texto>`, `/convidar <email>`, `/ajuda`). Só `description`
  passa por `SlashCommandCatalog.Describe` + `me.locale`. O autocomplete
  mostra `usage` + `description`; o catálogo web (`slash.unknownHelp`,
  `slash.topicUsage`, `slash.inviteUsage`, `slash.aiDisabled`) ainda cita
  `/ajuda`, `/topico`, `/convidar`, `/resumir`. `DEMO_COMMANDS` e o
  endpoint `GET …/commands` repetem o usage fixo. Distinto de B-100
  (catálogo da UI) — a descrição já localiza; o comando visível não.
- Arquivos: `apps/api/Program.cs` (`GET …/commands`),
  `modules/Conversations/SlashCommandCatalog.cs`,
  `apps/web/src/app/features/chat/composer/slash-commands.service.ts`,
  `apps/web/src/app/features/chat/composer/slash-autocomplete.ts`,
  `apps/web/src/app/core/i18n/strings.ts` + `public/locale/messages.*.json`.
- Resultado esperado: com locale ≠ `pt-BR`, o menu, o `/ajuda` e as dicas
  de uso seguem o idioma (aliases no locale, placeholders localizados).
  Tokens canônicos no fio podem permanecer estáveis. Distinto de B-087
  (descoberta) e de B-100 (catálogo geral).
- Risk class: R1.
- Owner automático: Frontend (D) + Conversations (C).
- Critério de resolução: locale `en` (e um terceiro) — autocomplete e
  ajuda sem token PT-BR solto; aliases aceitos no parser; regressão do
  discovery + i18n; finding `Done`.

### BUG-023 — Busca: resultados rígidos, pouco versáteis

- Status: **Done** — B-188 (W10-16). Prefixo, acento, websearch e hits de canal/pessoa/anexo no FTS, com a ACL de membership.
- Severidade: **Média** (a busca responde, mas o matching não acha o que o
  usuário espera no dia a dia).
- Observado em: 2026-09-09; relato de produto no lab Compose após B-027/B-098
  Done. Consultas comuns devolvem vazio ou hits pouco úteis: termo parcial,
  acento (`reuniao` vs `reunião`), pessoa, canal ou nome de arquivo.
- Hipótese: `PostgresSearchQuery` usa `PlainToTsQuery` só em `Body`
  (`SearchInfrastructure.cs`); lexema inteiro, sem prefixo `:*`, sem
  `unaccent`, sem `websearch_to_tsquery` e sem índice de canal/autor/anexo.
  Filtros B-098 só restringem o recorte — não melhoram relevância.
- Arquivos: `src/VibeChat.Infrastructure/SearchInfrastructure.cs`,
  `modules/Search/SearchDomain.cs`, `apps/web/src/app/shared/search/search-query.ts`.
- Resultado esperado: busca versátil no Postgres FTS (prefixo, acento, frase,
  OR/`-termo`, hits de canal/pessoa/anexo com a mesma ACL). Distinto de
  **BUG-022** (painel do header) e de **B-121** (semântica/RAG).
- Risk class: R2.
- Owner automático: Backend Messaging + Frontend (C/D).
- Critério de resolução: B-188 Done + este finding `Done` no mesmo PR;
  regressão de filtros/ACL de B-098 coberta.

### BUG-022 — Busca do header: painel desalinhado e fecha ao selecionar

- Status: **Aberto**
- Severidade: **Média** (a busca por digitação ainda funciona; filtro/sugestão
  e o dropdown da primeira abertura atrapalham o fluxo de B-098).
- Observado em: 2026-09-09; relato de produto no lab Compose (`apps` /
  `localhost:4200`). Clicar no campo de pesquisa do header: na **primeira**
  abertura o painel (`shell__search-panel`) fica desalinhado do input. Escolher
  uma opção (recente, sugestão de operador, toggle) fecha a barra.
- Hipótese: o painel é `position: absolute; right: 0` com largura
  `min(28rem, 86vw)` enquanto o campo é `min(22rem, 42vw)` — sobra à esquerda
  e a animação `shell-search-in` (`translateY`) marca o primeiro open. Fechar
  cedo: `(blurred)` zera `searchFocused`; o effect de busca faz
  `searchOpen.set(searchFocused())` quando a query ainda não roda (ex.:
  `de:` / recente curto); `openSearchHit` também força close. Não há
  click-outside dedicado — o blur do input faz as vezes e dispara no
  `mousedown` da opção.
- Arquivos: `apps/web/src/app/layout/shell.page.html`,
  `apps/web/src/app/layout/shell.page.ts` (`onSearchFocus`, `applySuggestion`,
  `applyRecent`, `openSearchHit`),
  `apps/web/src/app/layout/shell.page.scss` (`.shell__search-panel`).
- Resultado esperado: o painel alinha com o campo já na primeira abertura.
  Selecionar opção (recente, filtro, escopo/ordem) **não** fecha a barra —
  aplica e mantém o dropdown. Fecha só ao clicar fora ou ao começar a
  digitar o termo.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: primeiro clique alinhado ao input; escolher
  recente/sugestão/toggle deixa o painel aberto; click fora e digitação
  fecham; regressão no shell da busca; finding `Done`. Distinto de B-098
  (filtros/FTS já entregues), de **BUG-023** / B-188 (qualidade dos hits) e
  da paleta `Ctrl+K`.

### BUG-021 — Convidado para DM em grupo: front não atualiza

- Status: **Aberto**
- Severidade: **Média** (o membership grava no servidor; F5 mostra a conversa.
  Sem reload, o convidado não vê o grupo na sidebar nem entra no hub).
- Observado em: 2026-09-09; relato de produto no lab Compose (`apps` /
  `localhost:4200`). Alice adiciona Bob (ou cria o grupo incluindo Bob): a
  sessão de Alice atualiza; a de Bob permanece sem o item até recarregar.
- Hipótese: `ChannelStore.addGroupDmParticipants` / `openGroupDm` só fazem
  `upsertChannel` + `joinChannel` no cliente que chamou o HTTP. A API persiste
  o membro e, no add, emite mensagem de sistema no **grupo do canal**
  (`MessageCreated`). O convidado ainda não fez `JoinChannel`, então não
  recebe o eco. O hub não tem evento user-targeted de membership
  (`AddedToChannel` / equivalente) e o store não reidrata a lista ao vivo.
- Arquivos: `apps/web/src/app/core/services/channel.store.ts`,
  `apps/web/src/app/core/services/chat-hub.service.ts`,
  `apps/web/src/app/layout/shell.page.ts` (`addGroupDmParticipants`),
  `apps/api/GroupDmEndpoints.cs` (`AddParticipants` / `CreateGroupDm`),
  `docs/architecture/contratos.md` (eventos do hub — só `MessageCreated` etc.).
- Resultado esperado: ao ser incluído (criar grupo ou “Adicionar” numa
  GroupDm), o front do convidado insere a conversa na sidebar, faz
  `JoinChannel` e passa a receber mensagens sem F5. Quem já estava no grupo
  atualiza nomes/contagem no cabeçalho.
- Risk class: R2.
- Owner automático: Frontend (D) + Messaging/Realtime (C).
- Critério de resolução: duas sessões (DevAuth Alice/Bob) — convite aparece
  ao vivo no cliente do convidado; regressão unit/E2E do upsert + join;
  finding `Done`. Distinto de **BUG-020** / B-186 (roster de canal
  público/privado) e de B-040 (convidado externo).

### BUG-020 — Sem membros do canal nem add / PV no painel

- Status: **Done** — B-186 (W10-15).
- Severidade: **Média** (não quebra envio/leitura; impede gerir quem está no
  canal e puxar um PV a partir do roster).
- Observado em: 2026-09-09; relato de produto + código do shell Compose
  (`apps` / `localhost:4200`). Canal público/privado não tem contagem clicável
  nem aside de membros; “Adicionar” no header só existe em GroupDm
  (`addMemberOpen` / `data-testid="group-dm-add-toggle"`). `GET …/channels/{id}/members`
  serve autocomplete de menção (máx. 8), não roster paginado nem POST/DELETE.
- Hipótese: B-020 criou o canal e membership do criador; a fatia de roster
  (lista + add/remove em privado + painel B-171 + DM via B-021) ainda não
  foi implementada. Confunde-se fácil com convite de workspace (`/admin`
  membros) ou com add de GroupDm.
- Arquivos: `apps/web/src/app/layout/shell.page.html`,
  `apps/web/src/app/layout/shell.page.ts`,
  `apps/web/src/app/core/api/api.service.ts` (`getChannelMembers`),
  endpoints `…/channels/{channelId}/members` na API.
- Resultado esperado: cabeçalho “N membros” abre o painel direito com o
  roster; em privado, gestor adiciona/remove gente do workspace; em cada
  outro membro, **Mensagem direta** abre ou cria o DM 1:1 (B-021).
- Risk class: R2.
- Owner automático: Directory (B) + Frontend (D).
- Critério de resolução: B-186 Done + este finding `Done` no mesmo PR;
  aceite da spec (painel, add, PV) coberto por teste.

### BUG-001 — Mensagens duplicadas no envio

- Status: **Done**
- Observado em: `http://localhost:4200/app` (Compose profile `apps`), 2026-08-10;
  relato de produto + inspeção de código.
- Hipótese: race entre mensagem otimista no cliente e fan-out SignalR
  `MessageCreated` sem `clientMessageId` no payload do hub — o dedupe por id de
  cliente falha e a timeline mostra duas bolhas; Enter rápido também abre janela
  de double-submit no composer.
- Arquivos: `apps/web/src/app/core/services/message.store.ts`,
  `apps/web/src/app/core/services/chat-hub.service.ts`,
  `apps/web/src/app/features/chat/composer/composer.ts`,
  outbox `MessageCreated` em `src/VibeChat.Infrastructure/`.
- Resultado esperado: um envio = uma bolha; idempotência de servidor preservada;
  hub e HTTP reconciliam pelo mesmo correlacionador.
- Risk class: R2.
- Owner automático: Frontend (D) + Messaging/Realtime (C).
- Critério de resolução: regressão (unit/E2E) cobrindo optimistic + hub overlap;
  sem duplicata visual nem segunda linha no banco para a mesma
  `Idempotency-Key`.
- Resolução: lock síncrono no composer/thread + clear draft early; dedupe
  case-insensitive por `id`/`clientMessageId` (`message-sync.upsertRemoteMessage`);
  outbox/hub ecoa `clientMessageId`; unit `message-sync.spec` + E2E count===1.

### BUG-002 — Unread / notificações após reload

- Status: **Done** — B-094 (persistência definitiva em `messaging.read_cursors`).
- Severidade: **Média** (sintoma F5 do caminho principal mitigado; escopo
  completo de recibos/DM/mark-unread permanece em B-094).
- Observado em: sidebar com badges após F5 / novo load; probe Playwright
  2026-08-10 em `localhost:4200` (badges presentes pós-login).
- Hipótese: `ApiService.upsertReadCursor` existe e **não é chamado**;
  `selectChannel` zera badge só em memória; `refreshUnreads` reidrata contagens
  do servidor com `lastReadSeq` antigo.
- Arquivos: `apps/web/src/app/core/services/message.store.ts`,
  `apps/web/src/app/core/services/channel.store.ts`,
  `apps/web/src/app/core/api/api.service.ts`, endpoints `read-cursor` /
  `unread-count` na API.
- Resultado esperado: abrir/ler canal persiste cursor; F5 e multi-device
  refletem unread correto (contrato B-094).
- Risk class: R2.
- Owner automático: Messaging (C) + Frontend (D).
- Critério de resolução: B-094 Done + este finding `Done` no mesmo PR (ou PR
  seguinte de docs se o merge de B-094 já fechou o sintoma).
- Alívio (2026-08-10): `MessageStore.loadChannel` e `ingestRemote` (canal ativo)
  chamam `upsertReadCursor`; PUT monotônico com `Math.Max` na API; regressão
  `message.store.read-cursor.spec.ts`. Não substitui B-094 (debounce de scroll,
  DM “visto”, mark-unread, privacy, endpoint agregado).
- Próxima ação: quando W9-7 / B-094 for elegível, implementar a spec.

### BUG-003 — Upload de arquivo com erro

- Status: **Done**
- Observado em: relato de produto no lab Compose; stack MinIO healthy em
  2026-08-10; logs recentes da API sem exceção clara de attachment (ruído de
  outbox).
- Hipótese: fluxo presign → PUT XHR direto em `Minio:PublicEndpoint` (`:9000`);
  falha tipicamente por CORS/origin, URL pública inacessível do browser, ou
  headers assinados divergentes. Nginx do web não faz proxy do objeto.
- Arquivos: `apps/web/src/app/features/chat/composer/attachment-queue.service.ts`,
  `apps/web/src/app/core/api/api.service.ts`, `MinioObjectStorage` /
  `RewritePublicUrl`, CORS do bucket no Compose.
- Resultado esperado: anexar arquivo comum (imagem/PDF allowlist) completa
  upload e aparece na mensagem.
- Risk class: R2.
- Owner automático: Files (C) + Frontend (D) + Infra (A) se CORS/endpoint.
- Critério de resolução: upload E2E ou integração verde; erro de UI específico
  se falhar; doc/env coerente com endpoint público.
- Resolução: presign/download assinam com `MinioPresignClient` no
  `PublicEndpoint` (sem rewrite pós-assinatura); CORS do `createbucket`
  falha-fechado; `resolveContentType` no initiate da fila; TestHost
  Endpoint=`127.0.0.1` / PublicEndpoint=`localhost` + assert de host/PUT.

### BUG-004 — Áudio do microfone não envia

- Status: **Done** (reaberto e corrigido de novo em 2026-08-10)
- Observado em: relato de produto + repro ao vivo em `localhost:4200` (Compose
  `apps`), 2026-08-10 — grava, clica **Enviar áudio** (ou Parar) e cai em
  “Não foi possível finalizar a gravação.” / sem prévia.
- Hipótese (confirmada): o `effect` de troca de canal no `Composer` chama
  `audioRecorder.reset()`, e `reset()` lê o signal `previewUrl`. Quando
  `onstop` monta a prévia, o effect re-dispara e zera a gravação. O hand-off
  por polling de `phase()` em `waitForRecordingPreview` perde a corrida e
  reporta falha. Fixes parciais anteriores (MinIO, `activeChannelId`) não
  cobriam esse caminho.
- Arquivos: `apps/web/src/app/features/chat/composer/composer.ts`,
  `audio-recorder.service.ts`, specs `composer.spec.ts` /
  `audio-recorder.spec.ts`.
- Resultado esperado: gravar → Parar mostra prévia estável; gravar → Enviar
  áudio (sem Parar) finaliza, faz upload e cria mensagem `Audio`.
- Risk class: R2.
- Owner automático: Frontend (D) + Files (C).
- Critério de resolução: `stop()` resolve `Promise<RecordedAudio|null>` no
  `onstop`; effect de canal usa `untracked` nos side-effects; regressão
  Vitest do ciclo MediaRecorder + `onSubmit` com `phase===recording`.
- Resolução: `untracked` no effect de canal; `AudioRecorderService.stop()`
  retorna Promise resolvida no `onstop`; `onSubmit` faz `await stop()` em
  vez de polling; regressão Vitest (`composer.spec`, lifecycle
  MediaRecorder em `audio-recorder.spec`); validado ao vivo Parar→prévia→
  Enviar e Enviar-durante-gravação.

### BUG-005 — Página admin não entra

- Status: **Done**
- Observado em: Playwright 2026-08-10 — DevAuth **Alice** em `/admin` redireciona
  para `/app`; DevAuth **Demo** abre `/admin/overview` (“Visão geral”).
- Hipótese: authZ por design — seed Alice/Bob = `Member`, Demo =
  `WorkspaceOwner`; `adminRouteGuard` exige claim `admin.dashboard` e redireciona
  **sem feedback**. Usuário Member percebe como “admin não entra”.
- Arquivos: `apps/web/src/app/features/admin/admin.guard.ts`,
  `admin-permissions.ts`, `admin-context.service.ts`, seed de papéis,
  rotas `/admin` em `app.routes.ts`.
- Resultado esperado: Admin/Owner/Auditor acessam o shell; Member recebe
  feedback claro (ou deep-link explicado) em vez de redirect silencioso; docs de
  lab apontam Demo para admin.
- Risk class: R1 (feedback/DX) — não enfraquecer authZ.
- Owner automático: Frontend (D) + Directory/Admin (B).
- Critério de resolução: Member não “some” sem explicação; caminho Demo/Admin
  documentado e verificável; authZ de API intacta.
- Resolução: `adminGuard` libera o shell; `adminLandingGuard` manda
  Owner/Admin/Auditor à primeira área e Member permanece em `/admin`;
  `adminAreaGuard` evita loop (`/admin` em vez de `overview`); empty-state
  explica DevAuth Demo; regressão em `admin.guard.spec.ts`.

### BUG-006 — Conexão em tempo real caindo com frequência

- Status: **Done**
- Observado em: relato de produto; cliente tem `withAutomaticReconnect` +
  gap-fill (B-070). Console do lab também reporta CSP bloqueando inline
  handlers (possível correlato a UI/eventos, não necessariamente ao hub).
- Hipótese: drops por Redis/backplane, proxy sem Upgrade em algum caminho,
  timeout de idle, ou UX de reconnect/gap-fill percebida como “caindo toda
  hora”.
- Arquivos: `apps/web/src/app/core/services/chat-hub.service.ts`,
  hub `/hubs/chat`, Redis backplane, `infra/proxy/nginx.conf` (`/hubs/`),
  `docs/architecture/signalr-ha.md`.
- Resultado esperado: conexão estável no lab Compose; reconnect raro e
  transparente; mensagens não somem (gap-fill); indicador de estado se offline.
- Risk class: R2.
- Owner automático: Realtime (C) + Frontend (D) + Infra (A) se proxy.
- Critério de resolução: evidência de sessão estável (logs/trace) + regressão
  de reconnect; sem storm de disconnect no caminho oficial `task apps`.
- Resolução: timeouts SignalR explícitos na API (`KeepAlive` 15s /
  `ClientTimeout` 90s) alinhados no cliente; backoff com jitter;
  retry manual após falha de `start()` / `onclose` (antes ficava
  `disconnected` até F5); retry em `online` e ao voltar a aba visível;
  proxy `/hubs/` já tinha Upgrade + timeout 3600s; regressão
  `chat-hub-reconnect.spec.ts`.

### BUG-007 — Modo escuro / layout sem tokens

- Status: **Done** (reaberto e corrigido de novo em 2026-08-10)
- Observado em: relato de produto + repro ao vivo em `localhost:4200` (imagem
  `vibechat-web:local` pós-commits de tema), 2026-08-10 — UI “estranha”,
  superfícies sem fundo/borda; `getComputedStyle(html)` retorna `--vc-*`
  vazio em light e dark.
- Hipótese (confirmada): build production do Angular
  (`optimization.styles.inlineCritical`, default on) emite
  `<link rel="stylesheet" href="styles-*.css" media="print"
onload="this.media='all'">`. O CSP em
  `infra/nginx/security-headers.conf` tem `script-src 'self'` (sem
  `'unsafe-inline'`), então o `onload` nunca roda e o CSS global fica preso
  em `media=print`. Forçar `link.media='all'` via DevTools restaura o layout.
  Ajustes de seletor/`ThemeService` sozinhos não bastam.
- Arquivos: `apps/web/angular.json`, `infra/nginx/security-headers.conf`,
  `apps/web/src/styles.scss`, `apps/web/src/styles/_tokens.scss`,
  E2E `tests/e2e/specs/theme-tokens.spec.ts`.
- Resultado esperado: após load, `--vc-ink` / `--vc-brand` / `--vc-surface`
  preenchidos; toggle dark/light troca a superfície de forma visível e
  persistente; stylesheet com `media=all` (ou equivalente efetivo).
- Risk class: R1.
- Owner automático: Frontend (D) + Infra (A) se CSP.
- Critério de resolução: `inlineCritical: false` na config production;
  rebuild da imagem web; E2E/smoke que falha se `--vc-ink` vier vazio.
- Resolução: `optimization.styles.inlineCritical: false` em
  `apps/web/angular.json` (production); CSP intacto; index deixa de emitir
  `media=print`/`onload`; E2E `theme-tokens.spec.ts`; validado ao vivo
  `--vc-ink` preenchido em light e dark.

### BUG-008 — Ausente imediato ao minimizar

- Status: **Done**
- Observado em: relato de produto, 2026-08-10 — ao minimizar a janela/aba o
  usuário passa a **ausente** imediatamente; esperado só após idle prolongado
  ou quando a sessão/máquina fica bloqueada (não por minimize/troca de foco
  breve).
- Hipótese: `ChatHubService` escuta `visibilitychange` e chama `SetAway` no
  mesmo instante em que `document.visibilityState === 'hidden'` (minimize,
  troca de aba, etc.), sem debounce/grace period nem distinção de lock de
  tela / inatividade real.
- Arquivos: `apps/web/src/app/core/services/chat-hub.service.ts`
  (`visibilityHandler` / `setAway`), hub `SetAway` /
  `Heartbeat`, presence Redis (B-026).
- Resultado esperado: minimize/troca de aba curta mantém **online**; **away**
  só após threshold de idle (ex.: minutos sem interação) e/ou sinal de
  bloqueio de tela / sessão; voltar a focar cancela o timer e restaura online
  via heartbeat.
- Risk class: R1.
- Owner automático: Frontend (D) + Realtime (C).
- Critério de resolução: minimizar não marca away na hora; after timer (ou
  lock) marca away; regressão cobrindo o grace period do visibility handler.
- Resolução: `visibilityState === 'hidden'` agenda `SetAway` após
  `AWAY_GRACE_MS` (120s); `visible` cancela o timer e chama `heartbeat`;
  limpeza em `stopPresenceLoop`. Regressão `chat-hub-presence.spec.ts`.

### BUG-009 — Reply de thread sem update em tempo real

- Status: **Done**
- Observado em: relato de produto + inspeção de código, 2026-08-10 — ao
  responder numa thread o peer não vê a reply nem o contador na timeline sem F5.
- Hipótese: `MessageStore.ingestRemote` só faz bump de `replyCount` quando o
  pai local já tem `threadId`; peers que não abriram a thread ficam com pai
  `threadId: null`. `ThreadStore.ingestRemote` usa `===` em vez de `idsEqual`
  e só injeta com o painel aberto; abrir thread não publica evento hub.
- Arquivos: `apps/web/src/app/core/services/message.store.ts`,
  `thread.store.ts`, `message-sync.ts`; outbox `MessageCreated` com
  `parentMessageId`.
- Resultado esperado: replyCount sobe no peer sem abrir a thread; com painel
  aberto a reply aparece via hub; reconnect faz gap-fill da thread aberta.
- Risk class: R2.
- Owner automático: Frontend (D) + Messaging/Realtime (C).
- Critério de resolução: unit do bump por `parentMessageId`/`replyToMessageId`;
  E2E ou integração cobrindo fan-out; finding `Done`.
- Resolução: `bumpChannelParentForThreadReply` + `parentMessageId` no hub;
  `idsEqual` no `ThreadStore`; gap-fill da thread aberta no reconnect; B-084
  no mesmo trabalho.

### BUG-010 — Abrir conversa sem scroll para o fim

- Status: **Done** (2026-08-11)
- Observado em: relato de produto, 2026-08-10 — ao abrir um canal/conversa a
  timeline **não** posiciona nas mensagens mais recentes; o usuário vê
  histórico antigo (topo) e precisa rolar manualmente até o fim.
- Hipótese: `Timeline.afterChannelOpen` chama `scrollToBottom` (ou
  `scrollIntoView` no divisor de não lidas) em `queueMicrotask`, antes do
  layout/altura final da lista (imagens, agrupamento B-088, sticky de data) —
  `scrollHeight` ainda está baixo e o `scrollTop` fica no topo; o rAF único
  em `scrollToBottom` não cobre carga assíncrona posterior.
- Arquivos: `apps/web/src/app/features/chat/timeline/timeline.ts`
  (`afterChannelOpen`, `scrollToBottom`), possivelmente
  `timeline-items.ts` / shell flex que define a altura do scroller.
- Resultado esperado: abrir canal (sem unread divisor, ou após dismiss) deixa
  a viewport no fim (mensagens mais recentes + composer); com divisor “Novas
  mensagens”, ancora no divisor como B-088, sem deixar o scroll no topo por
  engano.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: regressão E2E/unit que abre canal com histórico
  maior que a viewport e afirma `scrollTop` perto do fim; finding `Done`.
- Causa confirmada: a ancoragem acontecia antes da estabilização do layout e
  o único rAF não acompanhava mudanças tardias de altura.
- Resolução: controller cancelável reaplica a âncora por frames e
  `ResizeObserver`, prioriza o divisor de não lidas e cede imediatamente em
  wheel/pointer/touch/teclado. Regressão em `timeline-scroll.spec.ts` e E2E
  `timeline-anchor.spec.ts` com histórico maior que a viewport.

### BUG-011 — Membros não veem o botão Admin

- Status: **Done** — decisão de produto alinhada a B-106 (Member sem `/admin`)
- Observado em: relato de produto, 2026-08-10 — usuário com papel **Member**
  (ex.: DevAuth Alice/Bob) **não vê** o botão/link **Admin** no shell; só
  consegue chegar ao admin com conta Owner/Admin (ex.: Demo) ou URL direta.
- Hipótese: entrada Admin no footer da sidebar fica fora da viewport (lista
  de canais / viewport estreita / sidebar recolhida no narrow) ou o ator
  Member não encontra o link e interpreta como “não existe”; distinto de
  **BUG-005** (Done — redirect silencioso em `/admin`), que corrigiu feedback
  na rota mas não garante descoberta do botão. Spec B-106 prevê Member sem
  áreas admin; landing explicativa ainda depende do link ser visível.
- Arquivos: `apps/web/src/app/layout/shell.page.html` (footer Admin),
  `shell.page.scss` (`.shell__sidebar` / `.shell__sidebar-footer`),
  `apps/web/src/app/features/admin/admin.guard.ts`, seed de papéis.
- Resultado esperado (fechamento): Member **não** vê o link Admin (matriz
  B-106); Owner/Admin/Auditor veem o link; deep-link `/admin` por Member
  mantém empty-state de BUG-005 sem abrir áreas privilegiadas.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: Member sem link Admin no shell; Owner/Admin/Auditor
  com link; regressão unit/smoke; finding `Done`.
- Resolução: `shell.page` renderiza Admin só com `hasAdminDashboard` nos
  workspaces; smoke em `shell-responsive.spec.ts` (Member vs WorkspaceOwner).

### BUG-012 — Toolbar de hover fica em cima das mensagens

- Status: **Done** (2026-08-11)
- Observado em: relato de produto + capturas no lab Compose (`localhost:4200`),
  2026-08-10 / 2026-08-11 — no hover, a barra de reações rápidas + **Responder**
  - ⋯ **não fica ao lado/acima da bolha de forma limpa**; cobre o conteúdo da
    própria mensagem. Sintomas vistos nas capturas:
  1. **Cobre o corpo** — barra atravessa o meio/fundo da bolha (ex.: Alice
     “opaaa / falara galera / ta paz?”), obscurecendo a última linha e o
     badge de reação (✅ 1).
  2. **Cobre o topo** — em bolhas mine (ex.: “Olaaa”, “Demo / opaaa”) a barra
     corta a borda superior ou inferior da bolha teal; cabeçalho/texto ficam
     parcialmente ilegíveis.
  3. **Mensagem curta some atrás** — em uma palavra (ex.: “ae”) a toolbar
     ocupa quase toda a bolha; o texto quase desaparece sob a barra.
  4. **Âncora solta no stack** — em timeline agrupada (B-088) a barra flutua
     no vazio entre linhas / perto do divisor da sidebar, longe do texto
     hoverado (ex.: pill `e2e-hist-…` e barra acima da bolha da Alice),
     parecendo “solta” em cima do fluxo.
     Percepção de produto: “não fica legal, fica em cima das msgs — dá para
     melhorar muito.”
- Hipótese (duas âncoras quebradas no mesmo componente):
  - Bolha padrão (`.vc-msg__toolbar`): `position: absolute; top: -0.45rem` e,
    no hover, `transform: translateY(0)` — a barra **permanece sobreposta** à
    borda da bolha em vez de sair do retângulo do conteúdo.
  - Superfície `plain` / stack (`.vc-msg--plain .vc-msg__toolbar`):
    `top: 0.35rem; right: 0; transform: translate(0.35rem, -100%)` ancorada em
    `.vc-msg__column`, que herda a largura do
    `timeline__stack-body` (`width: max-content`). Em linha curta dentro de
    bloco mais largo, `right: 0` cola a barra na borda do **stack**, não do
    texto; o `-100%` + padding comprimido em `groupRole` `middle`/`end` faz a
    barra invadir a linha de cima, cobrir a própria linha ou flutuar no vazio.
- Arquivos: `apps/web/src/app/shared/ui/message-bubble/message-bubble.ts`
  (`.vc-msg__toolbar`, variantes `--plain` / `--grouped` / mine|theirs),
  `apps/web/src/app/features/chat/timeline/timeline.ts`
  (`.timeline__stack-body`), `timeline-items.ts` (agrupamento B-088).
  Spec de intenção: B-163 (toolbar discreta no hover, sem chrome em cima do
  conteúdo).
- Resultado esperado: hover/focus revela toolbar **fora** do retângulo legível
  da mensagem — tipicamente acima ou no inline-end da bolha/linha, com folga
  clara — sem cobrir texto, nome/hora, badge de reação nem linha vizinha do
  stack; estável em mine/theirs, curta/longa, agrupada e touch (long-press / ⋯).
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: regressão visual/unit ou E2E com (a) bolha curta,
  (b) bolha multi-linha com reação, (c) stack com linha curta após linha longa;
  em todos, a toolbar não intersecta o texto nem o badge de reação;
  finding `Done`.
- Causa confirmada: o posicionamento absoluto se ancorava à coluna compartilhada
  do stack e inevitavelmente invadia conteúdo próprio ou vizinho.
- Resolução: a toolbar expansível foi substituída por um único gatilho `⋯`,
  apresentado como handle circular compacto no lado externo livre da bolha
  (à esquerda para mine e à direita para theirs), sem reduzir a área do texto.
  O gatilho abre um popover CDK
  estável com reações, responder
  e demais ações; não existe gap de hover nem mudança de geometria. Cada item
  agrupado preserva sua própria bolha, mensagens do autor atual mantêm o mesmo
  inline-end e a largura útil chega a 44rem sem ocupar a timeline inteira. A
  primeira mensagem mostra autor + hora no cabeçalho; continuações revelam a
  hora no gutter em hover/foco, sem sobrepor ou criar uma segunda linha. Unit e
  E2E `timeline-toolbar-layout.spec.ts` cobrem mensagem longa do Demo, curta,
  agrupada, reação e popover dentro da viewport em 1280/900/390px; inspeção no
  Chrome em 1920px cobre também o alinhamento do grid largo.

### BUG-013 — “Ir até” mensagem fixada buga o scroll

- Status: **Done** (2026-08-11)
- Observado em: relato de produto, 2026-08-11 — no painel de mensagens fixadas,
  ao clicar **Ir até**, a timeline tenta ancorar na mensagem e o **scroll fica
  quebrado** (posição errada, trava, ou deixa de responder de forma estável
  depois do salto).
- Hipótese: `PinStore.jumpToPin` → `jumpToSequence` faz `replace` da página
  `around` + `queueMicrotask` → `jumpToMessage` (`scrollIntoView` smooth) antes
  do layout/altura final da lista; conflito com `setViewingLatest(false)`,
  sticky de data, load older no topo e/ou o mesmo timing frágil de **BUG-010**.
  Fechar o painel no meio do salto pode ainda alterar a largura do scroller.
- Arquivos: `apps/web/src/app/core/services/pin.store.ts` (`jumpToPin`),
  `apps/web/src/app/core/services/message.store.ts` (`jumpToSequence`,
  `jumpToMessage`), `apps/web/src/app/features/chat/pins-panel/pins-panel.ts`,
  `apps/web/src/app/features/chat/timeline/timeline.ts`.
- Resultado esperado: **Ir até** ancora a mensagem fixada no centro (ou
  visível) da viewport; scroll da timeline continua suave e utilizável
  (cima/baixo, jump to latest, load older) após o salto; highlight temporário
  sem travar o scroller.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: regressão E2E/unit que fixa mensagem fora da página
  atual, clica **Ir até**, afirma elemento visível e scroll ainda operável;
  finding `Done`.
- Causa confirmada: o store consultava o DOM antes de a página `around` e o
  resize causado pelo painel estarem estabilizados; auto-scrolls concorrentes
  podiam substituir o salto.
- Resolução: pedido interno tipado e versionado (`channelId`, `messageId`,
  `requestId`) é consumido pela timeline após render/layout; pedidos antigos
  são descartados, o painel fecha antes do salto e o pedido mantém prioridade
  até terminar a janela de estabilização (inclusive paginação tardia). Units
  cobrem lifecycle e ordem; E2E `timeline-anchor.spec.ts` valida
  centro/highlight, painel fechado e scroll utilizável após o salto.

### BUG-014 — Bolha de áudio sem waves na reprodução

- Status: **Done** (2026-08-11)
- Observado em: relato de produto, 2026-08-11 — na timeline, a bolha de
  mensagem de áudio **não exibe as waves** (waveform) do áudio enquanto
  toca; o player sobe (play/pause, tempo, scrubber), mas o canvas da
  waveform fica vazio, com linha plana ou sem progresso visual nas barras.
- Hipótese: `vc-audio-message` desenha o canvas uma vez via `effect` com
  `drawAudioWaveform(canvas, attachment.waveform)`; se `waveform` vier
  `undefined`/vazio (não persistido no envio, perdido no map HTTP/hub, ou
  ainda não reidratado), o util só pinta uma linha horizontal fraca. Além
  disso, o desenho é estático — `ontimeupdate` atualiza só `elapsedMs` /
  range, **sem** redesenhar barras com progresso (played vs restante), então
  mesmo com samples o usuário não vê “waves tocando”.
- Arquivos: `apps/web/src/app/shared/ui/audio-message/audio-message.ts`,
  `apps/web/src/app/shared/utils/audio.ts` (`drawAudioWaveform`),
  gravação/`waveform` em `audio-recorder.service.ts` e initiate em
  `attachment-queue.service.ts`, map de attachment em `api.service.ts` /
  `chat.models.ts`.
- Resultado esperado: bolha de áudio mostra waveform com barras; durante a
  reprodução o progresso fica visível nas waves (ou equivalente claro);
  áudio sem samples ainda tem fallback legível, não canvas “morto”.
- Risk class: R1.
- Owner automático: Frontend (D); Files (C) se o payload `waveform` não
  estiver chegando.
- Critério de resolução: mensagem `Audio` com waveform persistido renderiza
  barras; play atualiza visual de progresso na wave; regressão unit do
  draw/progresso; finding `Done`.
- Causa confirmada: o canvas era estático e o cleanup do próprio efeito
  interrompia o áudio quando um redesenho reativo era necessário; ausência de
  samples produzia apenas uma linha quase invisível.
- Resolução: `drawAudioWaveform` aceita progresso opcional, diferencia barras
  tocadas/restantes e usa samples fallback determinísticos. O componente
  redesenha em `timeupdate`, scrub e término, e limpa o áudio somente no
  destroy. Units cobrem samples, fallback, clamp, reprodução, scrub e término.

### BUG-015 — Load older devolve o scroll às mais recentes

- Status: **Done**
- Severidade: **Média**
- Observado em: relato de produto, 2026-08-11 — ao rolar a timeline para cima
  (histórico) e disparar o carregamento de mensagens mais antigas, o scroll
  **salta de volta** para as mensagens mais recentes (drift da viewport).
- Hipótese: (1) o `effect` de chegada em `timeline.ts` trata o crescimento da
  lista no prepend (`loadOlderMessages`) como “mensagens novas”:
  `list.slice(-added)` pega a cauda já visível; se alguma for `mine`, chama
  `scrollToBottom`. (2) a compensação `scrollTop += delta` após o prepend usa
  um único `rAF` e compete com skeleton/`ResizeObserver`/auto-scroll, então a
  âncora visual de B-089 falha.
- Arquivos: `apps/web/src/app/features/chat/timeline/timeline.ts`
  (`maybeLoadOlder`, effect de `forActiveChannel`),
  `apps/web/src/app/core/services/message.store.ts` (`loadOlderMessages` /
  prepend), `timeline-scroll.ts`.
- Resultado esperado: carregar página anterior preserva a mensagem sob o
  viewport (B-089); prepend nunca dispara auto-scroll para o fim nem infla
  contagem de novas.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: regressão unit/E2E — rolar ao topo, load older, a
  mesma âncora visual permanece; finding `Done`.
- Resolução: effect ignora prepend (`loadingOlder` / cauda estável); âncora
  `kind: 'prepend'` reaplica via double rAF + `ResizeObserver` curto sem
  competir com `scrollToBottom`. Regressão em `timeline-scroll.spec.ts`.

### BUG-016 — Tarja “Novas mensagens” estranha com novas chegando

- Status: **Done**
- Severidade: **Média**
- Observado em: relato de produto, 2026-08-11 — com a tarja/divisor “Novas
  mensagens” visível, ao chegarem outras mensagens novas a tarja **salta ou
  fica inconsistente** (posição e/ou contagem do botão “Ir para a mais
  recente”).
- Hipótese: `buildTimelineItems` recoloca o divisor como “antes das últimas N
  mensagens” (`unreadDividerAfterSeq` + `unreadSnapshot` fixo). Cada append
  no fim empurra o “bloco de N” para baixo e a tarja **migra** em direção ao
  bottom. Em paralelo, prepend de histórico (BUG-015) inflava `newWhileAway`
  com o tamanho da página, deixando o botão de salto com contagem absurda.
- Arquivos: `apps/web/src/app/features/chat/timeline/timeline.ts`,
  `timeline-items.ts` (`unreadDividerAfterSeq` / `dividerAfterSeq`).
- Resultado esperado: divisor congela no `afterSeq` da abertura do canal
  (B-088) até dismiss por scroll; novas no fim só atualizam o botão “Ir para
  a mais recente (N)”; load older não mexe na contagem.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: unit com `dividerAfterSeq` congelado sob append;
  contagem `newWhileAway` só sob append real; finding `Done`.
- Resolução: `frozenUnreadAfterSeq` na abertura; effect distingue prepend vs
  append; unit `timeline-items.spec.ts` cobre divisor congelado sob append.

### BUG-017 — “Responder” não foca o composer

- Status: **Done**
- Severidade: **Média**
- Observado em: relato de produto, 2026-08-11 — ao clicar **Responder** na
  bolha (toolbar/menu), a barra de citação aparece no composer (B-084), mas o
  foco **não** vai para o textarea; o usuário precisa clicar de novo no
  composer para digitar.
- Hipótese: `Timeline.onReply` / `ThreadPanel` só chamam
  `setReplyTarget(message)`; o `Composer` reage a `replyTarget` para mostrar a
  barra de citação, mas não há `focus()` no `vc-textarea` após o reply (mesmo
  padrão esperado em B-173 para edição).
- Arquivos: `apps/web/src/app/features/chat/timeline/timeline.ts` (`onReply`),
  `apps/web/src/app/features/chat/thread-panel/thread-panel.ts`,
  `apps/web/src/app/core/services/message.store.ts` (`setReplyTarget`),
  `apps/web/src/app/features/chat/composer/composer.ts`.
- Resultado esperado: ao iniciar resposta (canal ou thread), o composer recebe
  foco no textarea imediatamente, com a citação já visível, pronto para digitar.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: unit/component — “Responder” → `document.activeElement`
  é o textarea do composer; finding `Done`.
- Resolução: `effect` no `Composer` foca o `vc-textarea` quando `replyTarget`
  fica preenchido (canal e thread); regressão em `composer.spec.ts`.

### BUG-018 — Scroll sticky ao enviar/receber

- Status: **Done**
- Severidade: **Média**
- Observado em: relato de produto, 2026-08-12 — às vezes ao enviar ou receber
  mensagem o scroll **não permanece colado** no fim, mesmo com a viewport já
  nas mensagens mais recentes. Esperado: colado enquanto o usuário está no
  fundo; descola só quando ele rola para cima e navega o histórico.
- Hipótese (confirmada): o effect de chegada em `timeline.ts` remedia
  `isNearBottom(el)` **depois** do append no DOM; o `scrollHeight` já cresceu,
  então quem estava no fim passa do threshold (`NEAR_BOTTOM_PX`) e o stick
  falha de forma intermitente (pior com bolha alta/mídia).
- Arquivos: `apps/web/src/app/features/chat/timeline/timeline.ts`,
  `timeline-scroll.ts` (`shouldStickTimelineToBottom`,
  `TimelineStickyBottomPin`).
- Resultado esperado: no fim, enviar/receber mantém o fundo; rolando para cima
  não força o fim; voltar ao fim (scroll/botão) recoloca o pin.
- Risk class: R1.
- Owner automático: Frontend (D).
- Critério de resolução: latched `nearBottom` (sem remedir pós-append);
  `ownArrival` sempre cola; pin contínuo via `ResizeObserver` enquanto colado;
  regressão unit; finding `Done`.
- Resolução: decisão `ownArrival || nearBottom()` antes do microtask; pin
  contínuo enquanto `nearBottom`; unit em `timeline-scroll.spec.ts`.

## Fechados

### BUG-019 — Falha autenticada da API exibe dados locais fictícios

- Status: **Done** (2026-08-12)
- Severidade: **Alta**
- Observado em: staging — após login OIDC, uma resposta inválida da API fazia o
  shell mostrar `Atlantic Ops`, Alice e Bob, dando a impressão de que o backend
  havia carregado corretamente.
- Causa confirmada: `ChannelStore.load` e `MessageStore.loadChannel`
  substituíam qualquer erro autenticado por fixtures locais. O fallback não era
  limitado ao modo demo explicitamente selecionado.
- Resolução: fixtures permanecem disponíveis apenas em DevAuth/offline demo;
  falha autenticada limpa o estado, preserva `isDemo=false` e apresenta erro
  recuperável. Regressão em `channel.store.fail-closed.spec.ts`.
- Risco: R1.

| ID      | Área                | Achado                                            | Severidade | Status |
| ------- | ------------------- | ------------------------------------------------- | ---------- | ------ |
| BUG-001 | Composer / timeline | Mensagens aparecem duplicadas ao enviar           | Alta       | Done   |
| BUG-003 | Anexos              | Upload de arquivo falha com erro                  | Alta       | Done   |
| BUG-004 | Composer / áudio    | Áudio do microfone não envia / prévia some        | Alta       | Done   |
| BUG-005 | Admin               | Página `/admin` “não entra” (Member sem feedback) | Alta       | Done   |
| BUG-007 | Theme / layout      | Layout quebrado — CSS global bloqueado pelo CSP   | Alta       | Done   |
| BUG-009 | Threads / realtime  | Reply de thread sem update em tempo real          | Alta       | Done   |
