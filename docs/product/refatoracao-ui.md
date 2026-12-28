# Refatoração de UI — o que está ruim

Lista viva do que o dono do produto apontou, mais o que a varredura mediu.
Ordenada por natureza, não por ordem de chegada. O ajuste fino fica para depois
que tudo isto estiver de pé.

Quem trabalhar nisto: medir **e olhar**. Métrica dentro da escala não quer dizer
tela boa — o perfil abrindo atrás das mensagens passou por toda uma varredura de
espaçamento sem ser notado, porque ninguém tinha aberto o perfil.

## Bugs

| # | o que acontece | estado |
| --- | --- | --- |
| B1 | O perfil abria **atrás** das mensagens, com o fundo escuro sem escurecer nada: `display: contents` no host anulava o `z-index` de modal que ele mesmo declarava. | corrigido |
| B2 | O composer abria o seletor de emoji e o menu de mais ações **empilhados no mesmo canto**, um por cima do outro, e nenhum cancelava o outro. | corrigido |
| B4 | Ao abrir uma conversa a rolagem não fica na mensagem mais recente. | **reproduzido** com imagens — é o BUG-041 de [bug-findings.md](bug-findings.md) |
| B3 | Cada elemento focado mostrava **dois anéis ao mesmo tempo**: o `outline` global, com `!important` e por isso impossível de desligar, e um halo `--vc-focus-ring` por cima, de outra cor. | corrigido |
| B5 | Texto formatado sai com espaços a mais: em `São **30 dias** por ano` são **dois de cada lado** do negrito, e um código no fim da frase se separa do ponto. Os espaços são do template de `markdown-inlines.ts`, e o `pre-wrap` do parágrafo os mostra. | aberto |
| B6 | O aviso dentro do app mostra a marcação crua: `> @Alice …`, `**30 dias**`. | aberto |
| B7 | Na thread, responder citando mostra o id de quem foi mencionado, `<@…>`, no lugar do nome: falta ao `citePreview` de `thread-panel.ts` o que `composer-context-bar.ts` já faz. | aberto |
| B8 | Um bot aparece como **offline** nos detalhes do canal, embora responda. | aberto |
| B9 | Faltam no admin as telas de B-162: scorecard da avaliação (casos, gates, regressões, custo e latência), diff de versão com os grants, lista de templates com o que falta configurar e controle do canary (iniciar, parar, promover, voltar). A API já entrega os dados (`…/eval/*`, `…/rollouts*`, `/admin/ai/bots/templates`). Até lá, com a flag ligada, **Publicar** e **Reativar esta versão** só mostram o erro genérico quando falta a avaliação (`BotEvalGate*`). | aberto |
| B10 | Na paleta (Ctrl+K) sem nada digitado, o item escolhido aparece destacado **em dois lugares** quando está em "Recentes" e no próprio grupo: `command-palette.ts` compara só o `id`, na cor e no `aria-selected`. As setas funcionam. | aberto |

## Layout

| # | o que acontece | estado |
| --- | --- | --- |
| L1 | O rodapé do menu lateral ocupa **216px de 900 — 24% da coluna** com cinco itens empilhados (status, Recuperar o dia, Compliance, Meu perfil, Sair). Slack e Discord põem tudo isso atrás de um clique no avatar, em ~40px. Pergunta em aberto: precisa ficar ali? | aberto |
| L2 | Os sete painéis da terceira coluna escreviam cada um o seu cabeçalho: **três alturas (48/36/34) e duas fontes (16/14)** para a mesma peça, e o Conhecimento fechava numa palavra enquanto os outros fechavam no "×". | corrigido: `.vc-panel__head` compartilhado — 40px e 14px nos sete |
| L4 | **Declarar incidente** era uma faixa de 1128×34 atravessando o topo de todas as telas, acima do cabeçalho do canal, para todo admin, o tempo todo — um botão da largura da tela para uma ação que se usa quase nunca. | corrigido: o topo só avisa de incidente ativo; declarar mora nos detalhes do canal |
| L5 | **Nova conversa** usava um ícone de lápis — que ao lado de um campo de texto se lê "editar a busca" — e tinha a mesma borda e o mesmo fundo do campo, então parecia um botão *do* campo, não a ação primária da barra. | corrigido: lápis sobre folha, e o peso de ação primária |
| L6 | A barra da **conversa privada** media 127px: `@Bob`, "Mensagem direta", "Ver perfil" e "Offline" empilhados um sob o outro, enquanto a busca ao lado media 38. | corrigido: em linha, 76px, como a de um canal |
| L7 | **Recuperar o dia** estava invertido: a tela promete "o que mudou nas conversas" e abria num formulário de preferências — agendamento, horário, entrega, salvar — com o resumo escondido atrás de "Gerar agora", lá no fim. | corrigido: o resumo é buscado ao abrir e fica no topo; as preferências ficam recolhidas depois dele |
| L3 | O conjunto não se compara bem a outros apps de chat. | aberto |

## Admin

| # | o que acontece | estado |
| --- | --- | --- |
| A1 | A regra de alvo WCAG forçava **toda** caixa de checkbox a 24×24 — 1,7× a altura do próprio rótulo — sem ganhar área clicável, porque o alvo é o rótulo. | corrigido |
| A2 | Metade dos campos das Configurações passava de 700px, o maior com **1137px** — uma linha que ninguém lê. | corrigido |
| A3 | As Configurações não tinham hierarquia: 4.600px, 15 seções, títulos de seção e de bloco separados por **2 pixels** (16,8 e 14,72), mesmo peso e mesma cor. O estilo das classes morava em três lugares e o `<style>` do próprio template vencia os outros. | corrigido: estilo só no compartilhado; seção 20px, bloco 12px caixa-alta muted — salto de 1,14x para **1,67x** |
| A4 | **Servidores MCP** e **Guardrails de bots** (B-160): os defeitos graves saíram no próprio PR; onze menores ficaram. | aberto — lista em [As telas de bots](#as-telas-de-bots-o-que-ficou-por-fazer) |

## O que já foi medido e está de pé

Não refazer sem motivo — há teste guardando cada um:

- Espaçamento na escala de 4px: 304 medidos na tela principal, zero fora; o
  mesmo nas 21 páginas do admin.
- Os onze diálogos fecham com Esc, prendem o foco e se anunciam.
- As camadas que passam por cima de outro componente têm nome.
- Campo de texto e `select` fecham os dois em 40px.
- O vazio de um painel fala sempre do mesmo jeito, em dois modos.
- Os nove locales cobrem tudo que o app declara, e nenhuma tradução ficou órfã.
- Nenhum host que não desenha (`display: contents`) declara `position`/`z-index`.
- O anel de foco é um só.
- As gavetas flutuantes do composer abrem uma de cada vez.

## B4: a rolagem que não abre no mais recente

**Atualização de 2026-12-28:** a primeira das duas pistas do fim desta seção estava
certa. Numa conversa que termina em imagens, a lista parou antes da mensagem mais
recente em 5 de 6 aberturas. Medidas, causa e correção esperada estão no BUG-041, em
[bug-findings.md](bug-findings.md). Abaixo, o que tinha sido medido antes.

Não consegui reproduzir, e isso é informação, não desistência. O que medi:

| cenário | resultado |
| --- | --- |
| canal com 3 mensagens, ao carregar a página | chega ao fim em ~1s |
| o mesmo com a janela a 400px de altura | chega ao fim |
| canal com 28 mensagens, ao carregar | chega ao fim em 1,2s |
| trocando de canal e voltando | chega ao fim |

A âncora existe e funciona: `applyTimelineScrollAnchor` com `kind: 'bottom'`
põe `scrollTop = scrollHeight`, e um `ResizeObserver` reaplica enquanto o
layout assenta. Há um caminho legítimo em que ela **não** vai ao fim: quando há
divisor de não lidas, ancora nele — como o Slack faz. Nos meus testes não havia
divisor.

Duas pistas para quem continuar: conteúdo que **cresce depois** de carregar
(áudio, imagem, embed) pode empurrar o fim para além da âncora; e
redimensionar a janela durante a abertura cancela o controlador. Falta saber de
quem vem o relato: qual conversa, e se tinha mídia ou não lidas.

## O padrão por trás de quase todos estes bugs

Cinco telas, cinco causas diferentes na superfície — e a mesma por baixo:
**o estilo estava escrito, mas no lugar errado.**

| onde | o que estava escrito | por que não valia |
| --- | --- | --- |
| perfil | `z-index` no `:host` | `display: contents` apaga a caixa, e com ela o z-index |
| largura dos campos do admin | regra em `admin-shared.scss` | encapsulada; a classe é do componente pai |
| hierarquia das Configurações | três cópias em três arquivos | a do `<style>` do template vinha por último e vencia |
| menu de cada tela | um menu por componente | nada compartilhado para herdar |
| rodapé da coluna | cinco links e cinco iniciais | nunca foi decidido que aquilo é um menu |

Daí as duas regras que valem para o resto da refatoração:

1. **Um lugar só por decisão visual.** Menu → `.vc-menu` em `styles.scss`.
   Vazio → `vc-empty-state`. Hierarquia do admin → `admin-shared.scss`. Uma
   cópia a mais não é redundância inofensiva: é a que vai vencer a cascata.
2. **Olhar, não medir.** Toda métrica desta página estava dentro da escala
   enquanto as telas estavam ruins. Cada problema real apareceu em minutos
   depois de abrir a tela e olhar — e três sondas minhas por `querySelector`
   deram falso positivo onde o screenshot mostrou a verdade.

## A altura de um controle (resolvido)

Eram **onze alturas na tela do app** e três no admin, não as "três" que eu
tinha reportado antes de medir direito.

A causa era uma só, e não era falta de token: `--vc-control-height` existia, e
estava aplicado em quase todo lugar — **como `min-height`**. Só que a conta de
cada lugar já passava dele: entrelinha 24 + padding 16 + bordas 2 = 42. O
mínimo de 40 nunca entrava em ação. O token era decorativo, e quem decidia a
altura era o padding de cada arquivo.

Com `height` no lugar de `min-height`, a caixa fecha na altura pedida. Agora
há três alturas, cada uma com nome e motivo:

| token | valor | para |
| --- | --- | --- |
| `--vc-control-height` | 40px | campo, select, botão de ação |
| `--vc-control-height-sm` | 36px | barras densas, como a fileira do composer |
| `--vc-density-row` | 34px | linha de lista (canais, salvos) |

O admin fechou em **33 controles numa altura só**. No app sobram quatro
alturas fora dessas três, e todas têm razão própria: o player de áudio (28px,
densidade interna), o botão do avatar (51px, duas linhas), a caixa de mensagem
(30px, cresce com o texto) e a contagem de membros (24px, que não é controle).

Dois enganos meus nessa medição, que valem como aviso: um `transform:
scale(0.88)` fazia os botões da barra de mensagem medirem 21px, e cheguei a
tomar isso por furo de alvo mínimo — é o estado **oculto** da barra, com
`pointer-events: none`, e no hover ela vai a `scale(1)`. E medir com
`getBoundingClientRect` sem filtrar o que está invisível conta controles que
ninguém pode clicar.

## Débito que atrapalha o resto

`apps/web/src/app/layout/shell.page.scss` vive a 15,97 kB de um teto rígido de
16 kB, e **toda** mudança no shell esbarra nele. A parte natural a extrair é a
busca: 3,3 kB de CSS e 169 linhas de template próprias. Enquanto isso não sair,
cada melhoria no shell custa raspar bytes de outro lugar.

## Diálogos e overlays (resolvido)

Onze diálogos, e cada um decidia por conta própria **o quanto escurecer a
tela** (35%, 40%, 45%, 55%), **em que camada ficar** (overlay 30, modal 40, e a
paleta de comandos em skip 60, acima até dos avisos) e **que sombra usar** (uma
escrita à mão, duas pedindo `--vc-shadow-md`, que é outra sombra).

A explicação está num só arquivo: `shared/ui/modal/modal.ts`. O componente
compartilhado existe, tem a estrutura certa — backdrop, foco preso, Esc,
cabeçalho com título e fechar — e **não tinha estilo nenhum**: `.vc-modal` e
`.vc-modal__backdrop` estavam escritas no HTML e definidas em lugar nenhum. A
peça comum era uma casca, então ninguém a usava: só a página de design system.

O que ficou:

| decisão | onde mora agora |
| --- | --- |
| escurecer a tela | `--vc-scrim` e `--vc-scrim-strong` |
| a caixa | `.vc-dialog` e `.vc-dialog__head` em `styles.scss` |
| a camada | `--vc-z-modal`, em todos os que escurecem a tela |
| a sombra | `--vc-shadow-overlay` |

**Modal e popover não são a mesma coisa**, e os testes passaram a dizer isso: o
huddle, a busca semântica e o seletor de emoji são presos a um botão, e é certo
que tenham camada e sombra mais leves. O que separa os dois é escurecer a tela.

Dois achados de tabela: o editor de status chamava a si mesmo de "painel" e
fechava com a palavra escrita, enquanto os painéis de verdade fecham no "×"; e
há **seis chaves de i18n diferentes** com o mesmo texto "Fechar".

### A barra de rolagem

Enquanto media os diálogos, a barra de rolagem da paleta saltava à vista:
grossa e clara sobre o tema escuro. Não havia estilo de barra em lugar nenhum
do app — só num `textarea`. Todas as outras eram a do sistema. Agora é uma só,
fina, pedida uma vez na raiz, com a cor vindo de um token para acompanhar o
tema.

## Formulários e campos (parcial)

### A opção que não parecia uma opção

No Onboarding, escolher um template mostrava a bolinha numa linha, o nome
embaixo dela e a explicação embaixo do nome — três coisas soltas em vez de uma
escolha. A causa era `display: grid` de uma coluna só em `.admin-choice label`.

Tentei consertar com uma peça nova, `.vc-choice`, e **não mudou nada na tela**.
Havia uma regra anônima, `label:has(> input[type='checkbox'])`, dizendo a mesma
coisa com `display: flex` — e vencendo, porque **um `:has` leva a especificidade
do que está dentro dele**: `(0,1,1)` contra `(0,1,0)` da classe. Marcar a classe
no HTML era inócuo.

As duas viraram a mesma regra. Agora é grid de duas colunas: o controle à
esquerda, o nome na linha dele, e a explicação alinhada ao nome — não ao
controle. Vale para todo `label` com checkbox ou rádio dentro, sem precisar
marcar classe: 31 opções nas Configurações e 4 no editor de status, nenhuma
desalinhada.

**O padrão volta a aparecer**: uma regra anônima e uma peça nomeada dizendo a
mesma coisa, e a anônima vencendo em silêncio.

### Erros

Dos lugares que mostram erro, nove pintam de `--vc-danger`. Três banners
(bridge, e2ee, federation) tinham a regra `__error` agrupada com outras,
definindo só margem: **o erro saía na cor do texto em volta**. O painel de
aparência tinha duas regras `.appearance__error`, a primeira pedindo
`ink-muted` — um erro mais apagado que o texto comum — vencida pela segunda.
E quatro arquivos escreviam o tamanho à mão: 0,75 / 0,8 / 0,82 / 0,85rem para a
mesma coisa.

Um susto que não era: achei que o login anunciasse erro com `role="status"`.
Não: o erro usa `role="alert"`, e o `status` é do aviso de SSO indisponível,
onde é o papel certo.

### O vc-input completo (resolvido)

O componente só tinha rótulo. Por isso 53 arquivos escreviam o próprio
`<label>` — era o único jeito de mostrar uma ajuda ou um erro ao lado do campo.

**O preço disso não aparecia na tela.** No app inteiro havia **um**
`aria-describedby` e **nenhum** `aria-invalid`. A ajuda estava escrita e não
chegava a quem usa leitor de tela; um campo inválido não se anunciava inválido.
E não havia **nenhuma** marca de obrigatório: um campo que precisa ser
preenchido era igual a um que pode ser pulado.

O componente agora recebe `hint`, `error` e `required`, e faz o que ninguém faz
à mão em 53 lugares:

- gera um id e liga o `<label for>` a ele, sempre;
- aponta `aria-describedby` para a ajuda ou para o erro, e **o alvo existe**;
- põe `aria-invalid` e `role="alert"` quando há erro, com borda vermelha no
  campo — inválido se vê, não só se anuncia;
- esconde a ajuda enquanto há erro, porque dois textos sob o mesmo campo
  competem e o erro é o que importa naquele momento;
- marca o obrigatório com uma estrela decorativa e a palavra para quem ouve;
- **não** põe `aria-label` quando há rótulo visível, que venceria o texto da
  tela e permitiria que os dois divergissem sem ninguém notar.

Os oito testes olham o DOM montado, não o texto do arquivo.

**De quebra, um bug achado no caminho:** a classe de texto só para leitor de
tela é `.vc-sr-only`, mas dois lugares usavam `sr-only`, sem prefixo — que não
existe. Esses dois textos, escritos para ninguém ver, estavam visíveis na tela.

### A primeira leva de migrações

Antes de migrar, contei o que os campos deste app de fato usam: `name` em 48,
`data-testid` em 23, `autocomplete` em 17, `maxlength` em 8 e `min` em 4. Sem
isso no componente, migrar um formulário significa perder um teste ou o
preenchimento automático do navegador — e aí ninguém migra. Estender uma vez
sai mais barato que contornar a cada migração.

Migrados: editor de status (2 campos), diálogo de tarefa, diálogo de
compromisso e os campos de agendamento do composer.

**Cada migração encontrou algo que a escrita à mão escondia.**

No agendamento, a dica dizia quando a mensagem sai e vivia num `<p>` solto. Ao
ligá-la ao campo, "Fuso horário" passou a aparecer **duas vezes seguidas** —
como ajuda do campo de data e como rótulo do campo de baixo. A causa é
anterior: o fallback de `hint`, quando não há data escolhida, era
`ui.composerTimeZone` — o nome de um campo, não uma frase de ajuda. O mesmo
`computed` existe no `thread-panel`, e lá o fallback sempre foi outro. Código
duplicado, e um dos dois com o fallback errado. Solto num `<p>`, ninguém
reparava.

Nos diálogos de tarefa e compromisso, o `required` **já estava no HTML** — sem
marca nenhuma na tela. Agora tem.

E os três diálogos (tarefa, compromisso, perfil) fechavam com a palavra
"Fechar painel" escrita no cabeçalho: nome errado e padrão diferente dos
painéis de verdade, que fecham no "×". Dois deles ainda chamavam de "Fechar
painel" o botão que, ao lado de "Criar", é **Cancelar**.

### As Configurações do admin

A página tem 44 campos, e migrar a tag de cada um não era o trabalho. Olhando
a tela, o que estava errado era outra coisa.

**A largura de um campo vinha do container, não do que ele guarda.**
`.settings__fields` é um grid de uma coluna, então tudo que cai dentro dele
estica. Resultado na mesma página: "Anexos / mensagem", cujo maior valor é
**10**, tinha 120px; "Dias de retenção", cujo maior valor é **3650**, tinha
**640px**. Oito campos numéricos atravessavam a tela para caber quatro
dígitos, enquanto quatro outros, idênticos em natureza, ficavam estreitos. Um
campo largo promete uma resposta longa.

Agora a largura vem do tipo — o `max` de cada campo numérico já dizia quantos
dígitos cabem, e o maior da página (10485760) cabe folgado em 9rem:

| grupo | largura | o que é |
|---|---|---|
| número | 144px | os 12, do "10" ao "10485760" |
| texto curto | 266px | host, usuário, remetente |
| texto médio | 384px | nome, subject |
| longo | 640px | URLs, chaves, segredos |

Três coisas atrapalharam no caminho, e cada uma é uma regra para a próxima vez:

- **O CSS lê o atributo, não a propriedade.** Dois campos não declaravam
  `type`: para o DOM são `text`, para `input[type='text']` não são nada.
- **`min-width` vence `max-width`**, por CSS e não por especificidade. A regra
  base dava `min-width: 11rem` a todo campo, então nenhum teto encolhia nada.
- **`:has()` leva a especificidade do argumento.**
  `:has(input[type='text'])` é (0,2,1) e vencia `:has(.settings__field-long)`,
  que é (0,2,0) — nomear o elemento empata, e aí a ordem decide.

**Dez rótulos estavam escritos direto no template** — Provider, Host, From,
URL, Batch, Subject, Timeout (ms), STARTTLS e a base URL do OpenRouter. A
página não traduzia. Agora são chaves, nos nove locales.

**O alvo de clique de uma opção tinha 977px**, a largura da coluna: clicar no
vazio a centenas de pixels do texto alternava a opção, e o cursor dizia que
ali não havia nada para clicar. E `.settings__check` estava definida **três
vezes** — a cópia do painel de auditoria com `align-items: flex-start`, que
deixava as duas opções dele com a caixa 2,8px acima do texto, entre 29
centradas. Como a opção se monta já mora em `.vc-choice`; as cópias saíram.

### O textarea e o select

Os dois componentes **já existiam** — `shared/ui/textarea` e `shared/ui/select`.
O que não existia era alguém usando:

| componente | usado em | o que se via na tela |
|---|---|---|
| `vc-input` | 12 lugares | a aparência do componente |
| `vc-select` | **1: a própria vitrine** | nunca numa tela real |
| `vc-textarea` | 2 lugares | **a aparência vinha de fora nos dois** |

E os três declaravam **as mesmas classes** — `.vc-field`, `.vc-field__label`,
`.vc-field__control` — cada um por conta própria, com valores diferentes: o
rótulo em `0.85rem` num e `0.875rem` noutro, o fundo em `--vc-composer-bg` num
e `--vc-surface-elevated` noutro, a altura em `2.75rem` num e
`--vc-control-height` noutro. Mesmo nome, três aparências. Lado a lado não
casavam, e quem migrasse um formulário amanhã herdaria a divergência sem saber.

A divergência passou despercebida **porque a vitrine só mostrava dois dos
três**. O textarea nunca apareceu nela. Agora aparece.

`.vc-field` é uma definição só, em `styles.scss`, e por ser global também
alcança os `<textarea>` e `<select>` ainda escritos à mão: basta dar-lhes a
classe. Foi o que fiz com o único campo do diálogo de tarefa que não migrou —
a escolha múltipla de responsáveis, que guarda uma lista e não um valor.

Textarea e select ganharam o que o input tinha: id próprio, rótulo ligado por
`for`, ajuda e erro com `aria-describedby`, `aria-invalid`, e a marca de
obrigatório.

**Migrados:** o diálogo de tarefa (7 campos) e o de compromisso (5). Os dois
seguiam o padrão `<label>texto<select aria-label="mesmo texto">` — o rótulo
escrito duas vezes, e quem usa leitor de tela ouvindo só o `aria-label`. No
diálogo de tarefa, a dica do checklist era `placeholder`: sumia no primeiro
caractere digitado, justamente quando serve.

Dois detalhes que só aparecem fazendo:

- A peça global dá `resize: vertical`, que ajuda num textarea escrito à mão.
  No `vc-textarea` ela atrapalha: ele cresce sozinho, e o próximo caractere
  desfaz o que o usuário arrastou. Lá é `resize: none`.
- Cada diálogo tinha regras próprias para `input`, `textarea` e `select`, de
  quando tudo era à mão. Depois da migração elas já não alcançavam nada —
  o seletor de um componente não entra em outro — **exceto** o último campo à
  mão, que ficava com outro fundo e outro raio, o único diferente entre sete.

### O que ainda fica

O `vc-select` não cobre escolha múltipla. Faltam os formulários do
`admin-members` e os demais textarea e select do admin —
**29 classes distintas** de ajuda/erro/descrição e os formulários restantes —
entre eles `admin-settings.page.html`, com 44 campos, que é um passo próprio
pelo tamanho. Os `textarea` e `select` continuam escritos à mão: o componente
cobre `input`, e dar-lhes o mesmo tratamento é a continuação natural.

## O campo do admin e o campo do app

Os selects do admin não divergiam entre si: as sete páginas com formulário
mostravam a mesma coisa. Divergiam do resto do produto, e medindo o que havia
atrás deles o motivo apareceu.

| | fundo atrás | fundo do campo | raio | rótulo |
|---|---|---|---|---|
| admin, antes | `--vc-surface-elevated` | `--vc-surface` (mais escuro) | 6px | 12,5px / 600 |
| app, antes | `--vc-surface` | `--vc-surface-elevated` (mais claro) | 10px | 14px / 500 |

**No admin o campo afundava; no app o campo levantava.** Duas metáforas opostas
para a mesma coisa, no mesmo produto, e o usuário passa de uma à outra pelo menu.

O design system já tinha resolvido isso antes de qualquer um dos dois existir:

> `--vc-surface-elevated` — Painéis e cartões
> `--vc-surface-sunken` — **Fundo de controle**, barra inferior

Nenhum dos dois seguia o documento. A peça `.vc-field`, escrita há dois commits,
herdou `elevated` do primeiro componente em vez de consultar a tabela. Os dois
passaram a `--vc-surface-sunken`: o campo afunda no painel, como estava escrito.

Alinhados junto: o raio (`--vc-radius-md` nos dois, e no botão que fica ao lado
dos campos na barra de filtros) e a voz do rótulo (14px / peso 500). Eram sete
cópias da mesma aparência, uma por página — `admin-shared`, `admin-members`,
`admin-settings`, `admin-onboarding`, `admin-plugin-registry`.

### O que destravou a migração

Os formulários do admin são **não-controlados**: o campo fica fora do `<form>` e
se liga a ele pelo atributo `form="admin-settings-form"`, e o submit lê tudo com
`FormData`. Os componentes não repassavam esse atributo, então migrar um campo
de lá o tiraria do envio em silêncio — nada quebra, o valor só não chega.

Com `formId` nos três, o primeiro campo do admin virou `<vc-select>`, e a prova
é o `FormData` continuar com `aiProvider` entre as 32 chaves.

### O que fica

- Os outros 22 selects e os inputs do admin ainda são tags cruas. A aparência já
  é a mesma; o que falta é o rótulo ligado por `for` e as chaves de ajuda/erro.
- `--narrow` nas Configurações não tem efeito: o pai é um grid de uma coluna, e
  `flex` ali não vale. Está no HTML de treze campos sem fazer nada.
- O `vc-cluster` e o `vc-select` são usados **só na vitrine** fora do que
  migramos. Um grupo de campos agora alinha pelo topo, não pelo centro: num
  grupo de quatro, o único sem linha de ajuda descia oito pixels.

## O admin por dentro

A tarefa era migrar os 110 campos crus do admin para os componentes. A medição
mudou o trabalho duas vezes.

### Primeiro: metade do admin não aparecia

Treze das 23 páginas mostravam entre 100 e 213 caracteres — título, um parágrafo
e mais nada. Não era tela faltando: dezoito features estavam `false`, e o
`compose.yaml` passa oito delas por variável de ambiente, que vence o
`appsettings`. Declarar as dez restantes no `compose.dev.yaml` (mesmo default de
hoje, `:-false`) permite ligá-las no `.env`, que é local. Cinco páginas
acordaram; **nove campos de duas delas nunca tinham sido vistos por ninguém.**

### Segundo: migrar as tags não resolveria nada

Com as telas à mostra, a auditoria de 74 campos deu:

| | antes | depois |
|---|---|---|
| sem nome acessível | 0 | 0 |
| `aria-label` repetindo o rótulo visível | **16** | 0 |
| fora de 40px | **5** (42px ×3, 24px ×1) | 0 |
| aparências distintas | **2** (uma sem borda, raio nem fundo) | 1 |

Nenhum desses se resolve trocando `<input>` por `<vc-input>`. Um `<label>` que
envolve o campo **já o nomeia** — os 67 filtros do admin não ganhariam nada com
a troca, e cada uma das 110 seria uma chance de perder um handler.

O que estava quebrado:

- **16 `aria-label` iguais ao rótulo visível** — o leitor de tela dizia o nome
  duas vezes seguidas. Era o mesmo bug dos diálogos.
- **`.admin-form` vestia só o `textarea`** — `input` e `select` recebiam altura
  e nada mais. Nove campos pareciam caixas cruas do navegador.
- **Os filtros vestiam só `input` e `select`** — cinco textarea de fora.
- **`.invite__field` sem `height`**: entrelinha 24 + padding 16 + bordas 2 = 42.
- **Um select do Importar sem classe nenhuma**, com os 24px do navegador.
- **Botão esticando num grid de uma coluna**: 992px para "Re-encriptar".

### Terceiro: o extremo oposto

As Configurações tinham **56 campos numa rolagem de 4991px** — cinco seções e um
painel empilhados. Viraram seis abas, de 812 a 1909px.

As seções somem com `[hidden]`, não com `@if`. Aqueles formulários são
não-controlados: o campo fica fora do `<form>` e se liga a ele pelo atributo
`form`, e o submit lê tudo com `FormData`. Fora do DOM, o campo sai do envio em
silêncio — salvar uma aba apagaria o que estivesse nas outras. Medido: 32 chaves
no `FormData` antes e depois.

O `vc-tabs` já existia, com teclado e ARIA, usado só na vitrine. Junto com o
`vc-cluster`, o `vc-select` e o `vc-empty-state`, são quatro peças prontas que o
app não usava.

### O vazio

108 `<p class="admin-empty">` no admin, contra o `vc-empty-state` em catorze
arquivos do chat e nenhum do admin. Os catorze que ocupam a página inteira
("desligado nesta instalação") passaram ao componente: centralizado, com
respiro, parece decisão em vez de abandono. Os outros 94, que são notas ao lado
de uma lista, ficam para uma passada própria — o componente tem o modo `inline`
exatamente para eles.

## Uma classe para cinco coisas

Os 94 vazios restantes do admin não eram 94 vazios. A classe `.admin-empty`
marcava cinco coisas diferentes nas 24 páginas:

| o que era | quantos | foi para |
|---|---|---|
| vazio de lista | 25 | `vc-empty-state` inline |
| **carregando** | 26 | `.admin-loading` com `role="status"` |
| **erro de carga ou de gravação** | 18 | `.admin-error` com `role="alert"` |
| dica, aviso ou conteúdo | 21 | `.admin-note` |
| **título de seção** | 3 | `<h3 class="admin-section">` |
| sucesso | 1 | `.admin-feedback` |

Os três títulos são o pior caso: "Canais de invocação", "Histórico de
publicação" e "Ordem efetiva" eram o cabeçalho das suas seções, escritos com a
classe de "não há nada aqui". Para quem usa leitor de tela aquelas seções não
tinham cabeçalho nenhum; na tela, eram cinza miúdo onde deveria haver um título.

O erro vinha logo atrás: "Não foi possível carregar o audit log" chegava com o
mesmo peso visual de "ainda não há nada", e sem `role="alert"` não interrompia
ninguém. E "Carregando…" dizia, para quem ouve, a mesma coisa que "vazio".

Seis usos não eram texto fixo e sim interpolação: o **system prompt do bot** na
tela de revisão, o plano de backup, o maior arquivo do armazenamento. Conteúdo
que a pessoa precisa ler, pintado como ausência. Foram para `.admin-note`, que
ao menos não mente — mas o system prompt, que o administrador revisa antes de
publicar, ainda merece tratamento próprio.

`.admin-empty` deixou de existir, e um teste garante que não volta.

### O que fica

- `ai-skills` salta de `h1` para `h3`: falta o nível do meio.
- Os 94 inline do chat seguem como estavam; só o admin foi separado.

## Nada muito extenso

Medidas as 23 páginas do admin, duas destoavam.

**Registro de auditoria: 3242px, quatro telas.** Não era desorganização — é uma
tabela de 80 eventos sem limite de altura. Quem lia a última linha tinha os
filtros quatro telas acima. O `thead` já se declarava `sticky` desde sempre e
nunca grudou: sem um contêiner que role na vertical não há do que grudar.
Com `overflow-y` e um teto de 30rem, a página voltou a 812px, o cabeçalho
passou a grudar e os filtros ficam à mão. As 26 tabelas do admin receberam o
mesmo — todas crescem com os dados do tenant, não só a auditoria.

**Portal de desenvolvedores: nove assuntos numa rolagem.** Do primeiro passo ao
changelog, empilhados. Agrupados em quatro abas — começar, testar, construir e
o que mudou — cada uma cabe em uma tela (812–1056px).

### Os saltos de cabeçalho

Três páginas iam de `h1` direto para `h3`. O `vc-empty-state` nasceu `h3`
porque vive dentro de um painel que já tem o seu `h2`; quando o vazio é a
página inteira, logo abaixo do `h1`, pula um nível. O componente ganhou
`level`, e os 15 vazios de página inteira do admin usam 2.

Ao dar o nível eu quase quebrei o componente: deixei a descrição dentro do ramo
do `h3`, e com nível 2 ela sumia. Um teste que já existia pegou — o do "sem
acesso ao admin", que procura o texto do corpo.

### Sobre as duas tabelas

`.vc-table` e `.admin-table` são duas implementações do mesmo componente. A do
admin é a mais completa: tem zebra, hover e `thead` grudado; a do design system
não tem nenhum dos três e **não é usada em lugar nenhum**. Unificar é peça
própria, e quem herda de quem já está claro.

## Vinte e três destinos numa lista corrida

A navegação do admin aparece em toda tela e era uma lista de 23 itens sem
nenhuma divisão: 1008px numa viewport de 900. A barra rolava — então nada
estava inalcançável —, mas rolar até o fim **levava embora a marca e o
"← Voltar ao chat"**, o único caminho de saída do admin.

A ordem era a de chegada: os cinco destinos de IA no fim porque foram os
últimos a existir, "Marca" entre "Desenvolvedores" e "Armazenamento".

Agora são cinco seções — Workspace (5), Segurança (4), Inteligência artificial
(5), Integrações (5), Sistema (4) —, e quem rola é a `<nav>`, não a barra: a
marca e o caminho de volta ficam parados onde a pessoa espera encontrá-los.

## O prompt que ninguém conseguia ler

Na última tela antes de publicar um bot, o system prompt — o texto que diz o
que o bot vai fazer, e a razão daquela tela existir — aparecia sem rótulo, em
`.admin-note`, a cor que o admin usa para "não há nada aqui", com as quebras de
linha achatadas: um prompt de dez linhas chegava como um parágrafo só.

Agora tem rótulo, cor de texto normal, fundo de controle, e as quebras onde
quem escreveu as pôs. Ao lado dele, o provedor e o modelo, que a revisão não
mostrava.

### O que fica

- Na revisão, provedor e modelo aparecem como `none` — o id, não um rótulo
  traduzido. Os selects do formulário mostram o mesmo.
- Um bot sem nome mostra " · Rascunho", com o ponto órfão à frente.

## O checkbox que eu mesmo estiquei

"O admin tá tudo cagado checkbox" era a reclamação. Medidos os 25 do admin,
eram **quatro formas diferentes**:

| forma | quantos | onde |
|---|---|---|
| 16×16 | 14 | Configurações, Onboarding |
| **16×40** | 10 | Plugins, Bots de IA, Conectores… |
| 18×18 | 1 | Registro de plugins |

A de 16×40 — caixa esticada ao dobro e meio da altura, com borda e fundo de
campo em volta — **saiu do meu próprio commit de dois dias atrás**. Ao vestir
os campos crus do admin escrevi `.admin-form input { height: 2.5rem }`, e isso
alcança `input[type="checkbox"]` junto. O `styles.scss` já fazia essa exclusão
na regra de largura máxima do admin; eu não a repeti.

Pior: na verificação daquele commit eu medi "alturas: todos 40px, `fora: []`" e
dei por bom. Os checkbox estavam na conta, e os 40px que celebrei eram, para
dez deles, a deformação.

As quatro formas são uma: 16×16, sem borda, nas 25 ocorrências.

## `email.configuredIgnoradoDesligado por configuração`

É o que o Diagnóstico mostrava — a tela que se abre quando alguma coisa está
errada. Três `<span>` sem classe nenhuma dentro de um `<li>`, e `span` é
inline: nome técnico, resultado e explicação saíam grudados numa palavra só.

Agora cada linha tem o código à esquerda, o resultado à direita e a explicação
embaixo, com borda separando. Um `Fail` lê em vermelho e um `Warn` em âmbar —
antes os três resultados tinham a mesma cor de texto.

## "Botão declarar incidente tá ruim"

Primeiro: ele não fica no topo do admin. Fica no **painel de membros do
canal**, no chat — só aparece para quem pode gerir o canal, e é por isso que
custou achá-lo.

Encontrado, o diagnóstico foi pior que o esperado. O painel inteiro não usava
nenhuma peça do sistema:

- **Nove botões** `<button>` crus, vestidos por um CSS local que refazia o
  botão à mão: `min-height: 2rem` — que não é nem `--vc-control-height` (40px)
  nem a variante pequena (36px) —, borda e fundo próprios, e um fallback para
  `--vc-radius-sm`, que existe desde sempre.
- **Dois inputs e um select** que herdavam só `font` e `color`: caixas cruas do
  navegador, sem borda, sem fundo, sem rótulo ligado.
- Os passos e a linha do tempo com `<span>` nus — **o mesmo defeito do
  Diagnóstico**, encontrado no mesmo dia em outra parte do produto.

Agora são `vc-button`, `vc-input` e `vc-select`: o "Declarar incidente" tem
40px e a cor da marca, o formulário tem rótulo e marca de obrigatório, e o
"Abrir sala" casa de altura com o campo ao lado.

### Duas coisas que o trabalho ensinou

**O `data-testid` para no embrulho.** Migrar um campo para a peça move o
atributo para o host, e o `fill()` do Playwright deixa de achar algo editável.
A peça já tinha `testId` para isso desde a primeira leva — eu não sabia, e
tentei acrescentar o que já existia. O script passou porque o `assert` conferia
o vizinho, não o que eu ia inserir.

**O barril `shared/ui` fecha ciclo.** Ele exporta o `update-banner`, que
importa o `incident-banner`; importar o barril de dentro do incident-banner
deixava o Shell sem definição em tempo de teste — nove testes do shell caíram
com "Cannot read properties of undefined". Para um componente que o barril
alcança, o caminho é direto.

## A barra superior do canal

Medidos os botões de uma tela do chat, **doze formas diferentes**. A maioria é
legítima — um ícone de ação de mensagem não é um botão de formulário, um item
de canal não é um botão. Mas na barra superior, numa linha só:

| item | altura | topo |
|---|---|---|
| Buscar mensagens | **40** | 18 |
| **Iniciar huddle** | **27** | **24** |
| Compacta, tema, configurações | 36 | 20 |

Três alturas e três topos. O botão do huddle não declarava altura nenhuma: os
27px eram o texto mais `padding: 0.25rem 0.6rem` — nem um nem outro um token.

Uma barra de ferramentas usa a altura compacta, e o campo nela também: o
`vc-input` ganhou `size="sm"`. Agora a barra inteira tem 36px e um só topo.

### A regra que era aplicada e ignorada

Escrevi `.vc-field__control--sm` **antes** de `.vc-field__control`. As duas têm
a mesma especificidade, então vence a última: a classe aparecia no elemento, a
inspeção confirmava que estava lá, e a altura continuava 40. Só a medição na
tela pegou.

### Sobre os `outline: none`

Doze lugares do app apagam o anel de foco sem pôr nada no lugar. Parecia o
achado do dia — mas o `styles.scss` tem `:focus-visible { outline: 2px solid
!important }`, que vence todos. Confirmado navegando por teclado: catorze
elementos seguidos, todos com anel de 2px. As doze regras são ruído morto, não
defeito; ficam para uma limpeza, não para uma correção.

## O perfil, e o véu de todos os diálogos

"O perfil buga a página inteira." Abri, medi: a página não quebra — largura,
altura e rolagem ficam iguais. Mas o app atrás **fica lavado**.

A causa não é do perfil:

```scss
--vc-scrim: color-mix(in srgb, var(--vc-ink) 40%, transparent);
```

`--vc-ink` é a **cor do texto**: escura no tema claro, **clara** no escuro. No
tema escuro o véu virava um lençol quase branco a 40% sobre o app inteiro — e
**dez diálogos** usam esse token. Quem já tinha passado por ali unificou quatro
opacidades soltas (35/40/45/55) em duas intenções, o que estava certo; só
ancorou na cor errada. Agora vem de um quase-preto com a tonalidade das
superfícies da marca.

### O painel em si

| controle | antes | depois |
|---|---|---|
| Nome, Cargo, Sobre, Destaque | 42px, raio 6, sem classe | 40px, raio 10, a peça |
| Salvar perfil | 42px, cru | 40px, primary |
| Trocar foto | **controle do SO** | a peça nova |

## Uma peça para o campo de arquivo

`<input type="file">` cru desenha o controle do **sistema operacional**: outra
fonte, outro botão, e "Nenhum arquivo escolhido" no idioma do SO, não no do
app. Estava em sete telas — a foto do perfil, os três logos da Marca, o
restauro do backup, a importação.

`vc-file-input` esconde o input e mostra o botão do sistema com o nome do
arquivo ao lado. O evento sai como veio (`$event.target.files`), então nenhum
dos chamadores teve o método reescrito.

O composer fica de fora, e com razão: lá o input cobre o ícone de anexo,
invisível por `opacity`. É um botão, não um campo.

### Dois erros no caminho

Vesti o `<label>` com `class="vc-btn vc-btn--subtle"` — e `.vc-btn` vive
**encapsulado** no componente de botão, então não pegou: saiu um rótulo sem
fundo nem borda, 24px em vez de 40. A medição e o olho pegaram juntos. Agora
usa `<vc-button>` de verdade.

E escrevi um comentário HTML com crases dentro de uma template string de
crases, o que fechou a string no meio do template.

## O composer: o que era queixa e o que não era

"O composer abre umas coisas muito juntas sem cancelar." Fui testar cada
afirmação separadamente, e **a parte do cancelar não se confirmou**:

- Esc fecha o painel aberto.
- Clique fora fecha.
- Abrir o segundo painel fecha o primeiro — emoji e "Mais ações" nunca
  aparecem juntos.

Também contei 27 `.cdk-overlay-pane` vazios no DOM e quase os chamei de
vazamento: eles **já existem ao carregar a página** e não crescem com o uso
(abri e fechei cinco vezes seguidas, sempre 27). É desperdício de DOM, não um
defeito do composer. Fica anotado, não corrigido.

### O que se confirmou

O clipe de anexar tinha **27×27 entre cinco vizinhos de 36×36**, com o raio
menor da escala enquanto os vizinhos usam o médio — e `width: 1.7rem`, um
valor solto que não vem de token nenhum. É o mesmo padrão do botão do huddle:
um controle que ninguém mediu ao lado dos outros.

De caminho, `vc-icon-btn` escrevia `2.25rem` quatro vezes. O token
`--vc-control-height-sm` **é** 2.25rem; o número repetido só permite que os
dois se separem um dia em que alguém mude a escala e não pense nesse arquivo.

Agora a fila tem uma altura só e um topo só, com o Enviar (40px) centrado com
os cinco ícones.

### O rodapé da sidebar

Medido: 51px, enquanto um item de canal tem 34. É maior, mas é um cartão de
conta com avatar, nome e status — o lugar é o mesmo que Slack e Discord usam.
Não é defeito; é a pergunta de produto que ficou em aberto.

## O cartão de conta no rodapé do menu

51px num canto onde um item de canal tem 34. A altura não vinha do
`min-height` de 2.5rem — o conteúdo já passava dele. Vinha das duas linhas de
texto: **o nome herdava o corpo da página** (16px com entrelinha 1.5 = 24) e o
status somava 19.

Com o corpo do próprio canto — `sm` para o nome, `xs` para o status — o cartão
desce a **42px**. Não os 40 de um controle: duas linhas mais o respiro não
alcançam isso, e preferi dizer o número verdadeiro a espremer a entrelinha
para fechar uma conta bonita. O `min-height` fica como piso para quem não tem
status e só mostra o nome.

Os quatro valores da regra eram soltos (`0.5rem`, `2.5rem`, `0.25rem`,
`0.8rem`) e a escala tem todos. O `0.8rem` do status nem sequer existia nela:
ficava entre o `xs` e o `sm`.

### O erro que já tinha cometido três vezes

O teste procurava `0.8rem` na regra e **encontrou no comentário que explica por
que o 0.8rem foi embora**. Quarta vez nesta refatoração. Em vez de limpar o
comentário mais uma vez, o `replace` que eu vinha repetindo solto ganhou nome
— `semComentarios()` — e os três lugares passaram a usá-lo.

## "Recuperar dia, precisa ser repensado"

Medido antes de mexer:

| | antes | depois |
|---|---|---|
| título da página | **16px** (o corpo do texto) | 24px |
| "Salvar" | **24px, sem borda, sem fundo** | 40px, primary |
| "Gerar agora" | 34px, estilo próprio | 40px, ghost |
| frequência, horário, entrega | 24px, controles crus do SO | 40px, as peças |
| sem nada novo | um `<p>` solto | `vc-empty-state` |
| cada assunto | parágrafos numa coluna corrida | um bloco com título e moldura |

O "Salvar" merece nota: vinha com `class="vc-btn"`, e **essa classe vive
encapsulada no componente de botão**. Na tela ele saía como um botão do
navegador sem estilo nenhum. É exatamente a armadilha em que eu caí hoje no
campo de arquivo — e aqui ela já estava em produção.

O rótulo da frequência era `{{ daily }} / {{ weekly }}` — "Diário / Semanal"
como nome do campo. Virou uma chave própria, `catchup.cadence`, nos nove
idiomas.

A lógica eu não toquei: quem passou por aqui antes já tinha feito a parte
difícil, pondo o resumo na frente do formulário de agendamento. O que faltava
era a tela em si.

### O que não dava para ver na tela

A conta de demonstração nunca mostra as seções: só há o que mostrar quando há
algo novo desde a última visita, e ao abrir vê-se sempre o vazio. Em vez de
declarar o caminho principal "pronto" sem olhar, ele ganhou quatro testes de
componente que montam o resumo à mão — dois blocos viram dois cartões, uma
seção sem itens não vira cartão vazio, e os controles são os do sistema.

## As sete ferramentas da barra lateral

Caixa de entrada, Salvos, Threads seguidas, Decisões, Tarefas, Formulários e
Conhecimento: sete painéis que abrem do mesmo lugar e que, vistos lado a lado,
pareciam sete produtos. A doença era a mesma nos sete, e tem um nome.

### Uma regra que vestia campo e botão junto

Em cinco deles existia uma regra assim:

```scss
.task-panel select,
.task-panel button {
  border: 1px solid var(--vc-line);
  border-radius: var(--vc-radius-sm);
  padding: 0.25rem 0.5rem;
}
```

Um `<select>` e um `<button>` com a mesma borda, o mesmo raio e o mesmo
enchimento. O efeito aparecia dos dois lados: os filtros desciam para a altura
de um botão pequeno — 32px medidos na tela, onde um campo do sistema tem 40 —
e os botões subiam para a aparência de um campo. No Conhecimento o resultado
era o pior possível: **"Nova coleção" parecia uma caixa de texto vazia**. No
painel de Formulários a regra não dava altura nenhuma, e os botões saíam com
**26px**.

Medido antes: 2 selects de 36 na Caixa, 3 de 32 em Decisões, 2 de 32 em
Tarefas, botões de 26 em Formulários e de 28 em Salvos. Nenhum número desses
está na escala.

### O que entrou no sistema em vez de em cada painel

Três coisas, para que os painéis parem de inventar:

- **A variante compacta.** `size="sm"` no campo, no select e no botão, todos
  em `--vc-control-height-sm`. Uma barra de filtros num painel de 300px não
  comporta três controles de 40px com rótulo; comporta três de 36 sem.
- **`.vc-row-action`.** A ação que mora dentro de uma linha de lista —
  "Marcar lido", "Abrir origem", "Concluir", "Remover". Não é um `vc-button`:
  numa lista densa, cinco botões de 40px por item afogam o item. Alvo de
  clique de `--vc-density-row`, cor discreta, fundo só no hover, e uma
  variante `--danger` para o que apaga. Doze botões em cinco painéis usavam,
  cada um, a sua própria versão disso.
- **As abas de verdade em Salvos.** "Pendentes / Concluídos" eram dois botões
  com `role="tab"` escritos à mão. Tinham o papel de ARIA e não a promessa
  dele: não andavam com as setas do teclado. Agora usam a peça `vc-tabs`, que
  já traz setas, Home e End.

### O painel de Formulários

O maior dos sete: 23 controles crus num construtor de formulários inteiro
(título, campos, revisores, modo de aprovação, resultado, responder, aprovar,
arquivar), tudo numa coluna corrida sem um título de seção.

Refeito em blocos: **Campos** (cada campo com moldura própria, porque são
quatro controles que pertencem um ao outro), **Revisores**, **Aprovação**, e a
prévia. Medido depois: 9 campos, todos 40px e todos `vc-field__control`;
botões de 36 e as ações de linha em 34.

Dois defeitos só apareceram ao olhar a tela, depois de pronto: o bloco de
campos tinha herdado como título o rótulo de um campo — dizia **"Rótulo"** —
e o bloco de Revisores, num canal sem membros, ficava com a legenda e mais
nada, 18px de altura e a cara de algo que falhou. Os dois ganharam chave
própria (`form.fields`, `form.reviewersEmpty`).

### A suíte estava a estourar o relógio

No meio disto, três testes passaram a falhar sem que nada neles mudasse:
`Test timed out in 5000ms`. Não era defeito do código — é que a suíte de
camadas lê os mesmos arquivos dezenas de vezes (78 chamadas a `leia()` e três
varreduras do projeto inteiro), e cada `it()` refazia tudo. Com o projeto
crescendo, passou do limite. Leitura e varredura agora ficam guardadas; o
arquivo que era o mais lento voltou a correr em milissegundos.

## Medidas escritas à mão, e regras que mentem

Varredura de todas as alturas de controle do app, fora de comentários:
42 lugares escreviam um número em vez do token. Quinze deles escreviam
**exatamente o valor do token** — `2.5rem` onde existe `--vc-control-height`,
`2.25rem` onde existe `--vc-control-height-sm` — livres para se separar do
sistema no dia em que alguém mude a escala e não pense naquele arquivo.

Três regras não escreviam só um número: mentiam.

- `.composer__actions ::ng-deep .vc-icon-btn { width: 1.7rem; height: 1.7rem }`
  pedia 27px aos botões de ícone do composer. **Medidos na tela: 36.** A peça
  ganhou `min-width`/`min-height` numa passada anterior, e esta regra deixou
  de vencer sem que ninguém a apagasse. O mesmo na barra de formatação.
- `.shell__dm-popover-footer ::ng-deep .vc-btn` encolhia o botão do sistema à
  mão para 29,6px de altura e 13,1px de corpo — nenhum dos dois na escala.
  Agora os dois botões usam `size="sm"`, que é o mesmo pedido feito à peça em
  vez de contra ela.

Uma regra morta é pior do que uma regra errada: quem lê o arquivo acredita
nela, e quem mede não passa por ali.

## Uma tabela, não duas

`.vc-table` (a peça do sistema, usada só na página de demonstração) e
`.admin-table` (usada em dezesseis telas) eram quase a mesma coisa — mesmo
enchimento, mesma borda, mesmo `th` em maiúsculas — mas a do admin tinha três
coisas que a do sistema não tinha: cabeçalho que gruda ao rolar, linhas em
zebra, realce ao passar o rato, e uma variante com altura máxima e rolagem
própria. As regras passaram para `styles/_controls.scss`, com as duas classes
no mesmo seletor: uma definição, e o que o admin aprendeu vale para qualquer
tabela do produto.

## Vinte e um nós invisíveis, e uma hipótese que não se confirmou

Ao carregar o app, o DOM traz 21 `<div class="cdk-overlay-pane">` vazios. A
primeira hipótese era o seletor de emoji de reação, montado uma vez por
mensagem: cada `cdkConnectedOverlay` cria o seu pane assim que é montado,
aberto ou não. Escrevi a correção — envolver o seletor num `@if` — e só
então fui medir com a mesma régua de sempre.

**Com zero mensagens na tela, os 21 panes continuavam lá**, ao lado de um
único seletor de emoji e dois gatilhos de menu. A causa é outra, e a correção
teria mudado o comportamento de posicionamento de um popover sem resolver
nada. Foi revertida.

Fica anotado como dívida com o diagnóstico ainda por fazer, e como lembrete do
método: a medição vem antes da correção, mesmo — sobretudo — quando a
explicação parece óbvia.

### O aviso que tinha razão

A diretiva de tooltip saiu dos imports do shell, onde o template não a usava: cada build avisava `NG8113` e o aviso tinha razão. Os
dois `provide*` ficam, porque descem para os filhos que a usam.

### Um aviso que não é defeito

`Locale data for 'pt-BR' cannot be found. Using locale data for 'pt'` aparece
em todo build e parece um bug de localização. Não é: no CLDR, `pt` **é** o
português do Brasil — Portugal é `pt-PT`. O `DatePipe` formata
`dd/MM/aaaa` como se espera. Fica registado aqui para ninguém gastar uma
tarde a perseguir isso.

## A língua-fonte era a pior das dez

O app fala dez línguas, e o português — a língua em que é escrito — era a
única com remendos de inglês.

- **"Novo channel"** na barra lateral, meio em português meio em inglês. Nos
  outros nove locales estava certo: *New channel*, *Nuevo canal*, *Neuer
  Kanal*, *新しいチャンネル*. Só a fonte estava torta.
- **"preview" e "prévia"** para a mesma coisa, em telas diferentes: sete
  chaves diziam "Prévia" e quatro diziam "preview". Também aqui, as nove
  traduções já usavam uma palavra só.
- **"Ajustes runtime"** no topo de uma tela chamada "Configurações".
- E, achados pelo próprio teste que escrevi para travar isto: **"Nome do
  channel"**, **"Informe o nome do channel."** e **"Sem permissão para alterar
  settings sensíveis."**

A lição é sobre onde olhar: num app traduzido, a língua-fonte é a que ninguém
revê. Os tradutores leram cada chave — em inglês, espanhol, alemão, japonês
está tudo certo — e o texto original nunca passou por isso. O teste agora
recusa inglês solto no meio de uma frase em português, e recusa "preview"
onde o app diz "prévia".

## O botão que parecia um canal

Na barra lateral, "Novo canal" ficava entre os canais e as mensagens diretas —
mesma altura, mesma cor, mesmo alinhamento que um item da lista. Não só se
lia como um canal chamado "Novo canal": partia ao meio um bloco que é para
ser lido de seguida, já que canais e DMs vivem sob o mesmo "Conversas" quando
há um só espaço.

Ganhou um "+" num quadrado da cor da marca e um respiro acima. Continua onde
estava — é ali que pertence — mas agora lê-se como uma ação.

## Quarenta e quatro, de quando quarenta e quatro era a regra

Quatro lugares pediam `2.75rem` — 44px — de altura mínima: o item de
anúncio pendente na barra lateral, o botão de confirmar um anúncio, o botão
de confirmar no composer e o esqueleto de uma prévia de link a carregar.

44 foi durante anos o alvo de toque recomendado. Este app decidiu outra
coisa: `--vc-touch` são 40px, iguais a `--vc-control-height`. Os quatro
valores vinham de antes do token existir e ninguém os reviu depois.

Passam a nomear o token. **Mas não os vi na tela:** os três primeiros só
aparecem com um anúncio pendente, que o ambiente de demonstração não tem, e
o quarto só durante o carregamento de uma prévia. Medi os tokens — ambos
2,5rem — e o build passa; o que não posso afirmar é como os quatro ficam no
layout em volta. Fica dito.

## Um bloco que não se anunciava

No painel de Conhecimento, seis blocos tinham título — COLEÇÕES, PÁGINAS,
PRÉVIA, REFERÊNCIAS, HISTÓRICO, RESULTADOS — e o sétimo, o editor da página,
tinha só a moldura. A moldura passava a significar duas coisas na mesma
coluna: ora "isto é uma parte com nome", ora "isto está dentro de uma
caixa".

Ganhou um "Editar página", nas dez línguas. Um teste novo recusa qualquer
`__bloco` que abra sem `h3` ou `legend`.

## O editor partilhado era um produto à parte

Criei uma coleção e uma página para ver o painel de Conhecimento com
conteúdo — e por baixo do editor apareceu outra coisa: `vc-canvas-editor`,
o editor de texto partilhado, com **zero classes** em todos os seus
elementos. Botões crus a 16px e peso 400. Um `<textarea>` com um `<label>`
escrito à mão. E a doença que já tirei de sete painéis, aqui outra vez:

```
.canvas textarea, .canvas button { border: 1px solid …; border-radius: …; }
```

Uma regra a vestir campo e botão da mesma maneira — a razão de, no app
inteiro, um campo e um botão se parecerem e ninguém saber onde clicar.

Passou a usar as peças: `vc-textarea`, dois `vc-button` (um fantasma, um
primário), e `.vc-row-action` na lista de versões. Medido depois: **zero
elementos crus**, textarea com `vc-field__control`, botões de 36px, linha de
versão de 34px.

### O que a peça não tinha, e passou a ter

O editor precisava de duas coisas que `vc-textarea` não dava, e nenhuma era
um capricho dele:

- **`readonly`.** Não é `disabled`: um campo desligado não recebe foco nem
  deixa selecionar o que lá está. Uma página partilhada que não se pode
  editar ainda é para ler e copiar.
- **`caretMove`.** Numa edição a dois, onde está o cursor é informação que
  se mostra aos outros. Emite em escrever, navegar com as setas e clicar.

### Dois defeitos que só se viram com conteúdo na tela

- `window.confirm` para confirmar um restauro: um diálogo do sistema
  operativo por cima do produto, com a sua tipografia e os seus botões.
  Passou a ser `vc-modal`, que já existia e só a página de design-system
  usava. (Sobra um, em `admin-mcp.page.ts`.)
- A data de cada versão saía em cru: `2026-12-16T17:01:04.88821+00:00`. As
  outras onze datas do app já passam por `date:'short'`. Um teste novo
  recusa qualquer `createdAt` e companhia impressos sem formatação.

## A tela que ninguém tinha olhado

`/compliance` — legal hold, eDiscovery, DLP, exportação para SIEM, policy
packs e administração delegada. Mil e setenta e três linhas em cinco
ficheiros, e **zero peças do sistema** em qualquer um deles.

Na tela: tudo numa coluna só, seis assuntos empilhados que nada têm a ver uns
com os outros. Selects de **24px ao lado de outros de 40**, na mesma tela.
`h2` e `h3` com o mesmo tamanho e o mesmo peso — nenhuma hierarquia. Dados
tabulares escritos como texto corrido com pontos médios: `users · 0 ·
Estável · Nenhuma ação`, `requested · workspace · motivo`. E um botão de
criar caso cujo rótulo era o título da própria secção.

### Por que 24 e 40 na mesma tela

A página vestia os seus campos com duas regras de elemento:

```
button, input, select, textarea { font: inherit; max-width: 100%; }
input, select, textarea, button { min-height: var(--vc-control-height); }
```

A doença que já tirei de sete painéis e do editor de canvas — mas aqui com
um agravante: estilos de componente são **encapsulados**. A regra alcançava
os campos da própria página e deixava **nus** os dos quatro painéis filhos.
Daí 40px de um lado e 24 do outro, a dois centímetros de distância.

### O que ficou

- **Seis abas** em vez de uma coluna: quem vem pedir um hold já não rola por
  DLP, SIEM e policy packs para lá chegar. A aba que abre é a primeira que a
  pessoa pode ver — um responsável de DLP não aterra numa negação.
- Campos e botões pelas peças, nos cinco ficheiros. Medido na Delegação:
  **4 campos, 2 botões, 6 blocos**, todos do sistema. Os únicos elementos
  sem classe são os checkbox e rádios dentro de `.vc-choice`, que é como o
  sistema os quer.
- `.compliance__bloco` e companhia mudaram-se para `styles.scss`: é o único
  ficheiro sem encapsulamento, e por isso o único que alcança os filhos.
- As listas de pontos médios viraram linhas com lugares: nome, valor, estado.
- Estados vazios onde havia títulos sobre o nada — "Alertas" sem nada por
  baixo lia-se como falha de carregamento.
- `Administração delegada` aparecia duas vezes seguidas como título: o bloco
  do formulário passou a chamar-se pela ação.

### O teste que não apanhou isto

Eu já tinha um teste contra esta doença — mas olhava só para os sete painéis
da barra lateral, os únicos lugares onde eu a tinha visto. E procurava
`border`/`background`/`padding`; o compliance usava `min-height` e `font`.

Agora varre o app inteiro, e aceita só os resets de `styles.scss` — onde um
reset de elemento deve mesmo morar, por ser o único ficheiro que alcança os
componentes filhos. Pelo caminho apanhou duas regras de `:focus-visible` no
admin-onboarding que repetiam, letra por letra, uma regra global com
`!important` — nunca chegavam a aplicar-se.

## A oitava cópia, e o que ela escondia

O teste novo — o que varre o app inteiro em vez dos sete painéis — apanhou
uma que eu nunca tinha aberto: `topic-board.css`.

```
.topic-board__list button,
.topic-board__composer textarea,
.topic-board__create input,
.topic-board__bar select { border; border-radius; padding; }
```

A mesma doença, pela oitava vez. Na tela: a linha de um tópico com cara de
campo vazio, e o campo de escrever com cara de botão.

E logo abaixo, companhia pior:

```
.topic-board__list button:focus-visible,
.topic-board__create input:focus-visible,
.topic-board__composer textarea:focus-visible,
.topic-board button:focus-visible { outline: none; }
```

Quatro seletores a apagar o anel de foco. O `:focus-visible` global tem
`!important` e já os vencia, então ninguém perdeu o foco de facto — mas a
intenção estava escrita no ficheiro, à espera do dia em que o global
mudasse.

Tudo passou às peças: dois `vc-input`, um `vc-textarea`, um `vc-select`,
quatro `vc-button`, um `vc-empty-state`. A linha do tópico ganhou classe
própria, com aparência de linha de lista e não de campo. Medido depois:
select 36px (compacto, como deve), campos e botões 40px.

E as mensagens dentro de um tópico eram `display: flex` com `align-items:
center` — autor e corpo lado a lado numa linha de 24px: "Alice Medimos pelo
p95 do envio até o ack do hub" tudo corrido. Agora são bolhas de 70% da
largura, com quem escreveu por cima e, se forem minhas, à direita.

### A peça que engolia a dica

Ao migrar, passei `title` + `description` + `inline` ao `vc-empty-state`. Só
apareceu o título. A descrição vivia **dentro do ramo de baixo** do template,
e no modo inline era descartada sem erro e sem aviso.

Nenhum consumidor do app passava as três — mas o próximo que passasse ia
perder a dica a caminho da tela, sem perceber porquê. A peça passou a
mostrá-la nos dois modos, e um teste de contrato fixa isso.

## Dados crus a vazar para a tela

Na lista de holds, a pílula de estado dizia `requested`. É o valor que o
backend guarda, não uma palavra: `LegalHoldStatus.Requested`. Os quatro
estados ganharam tradução nos dez idiomas. A capacidade de um responsável
(`hold`, `audit.export`) já tinha rótulo nos rádios do formulário ao lado —
agora a lista usa o mesmo.

## Quarenta e sete campos escritos à mão

`admin-settings.page.html` era o pior ficheiro do app: 47 elementos de
formulário sem uma peça. Vinte e seis campos de verdade (texto, e-mail, URL,
senha, número) mais 21 caixas de seleção.

A aparência deles estava escrita no `admin-shared.scss`, por seletor de
elemento:

```
.settings__field input,
.settings__field select { height; padding; border; border-radius; background; }
```

E porquê? Porque **a peça não dava conta**. O `vc-input` tinha `min` e não
tinha `max`. A porta de SMTP vai até 65535; o tamanho de ficheiro, até um
tecto que o próprio servidor devolve (`ceilingMaxSizeBytes`). Sem `max`, o
navegador aceita qualquer número e só o servidor recusa — depois de a pessoa
gravar. Treze campos ficaram crus por falta de um atributo.

A peça ganhou `max`. Os 26 campos passaram a `vc-input`, e as regras de
elemento saíram do SCSS. O que ficou é só o que é decisão desta página: a
largura por tipo — número em 9rem, texto e e-mail em 24rem, URL e senha na
linha inteira. Essas regras já estavam lá, bem pensadas e bem comentadas;
mudaram de `.settings__field:has(…)` para `vc-input.settings__field:has(…)`.

Medido depois, na aba Limites: **zero campos crus**, altura 40px, largura
144px nos numéricos, e o `max` no DOM de todos — 65535 na porta, 10485760
no tamanho, 3650 na retenção, 2000 no batch, 15000 no timeout. O
formulário continua a recolher os 32 campos pelo `form=`, e gravar um valor
e lê-lo de volta funciona.

### Onde o tipo parou

`model('')` tem o mesmo tipo nos dois sentidos. Alargá-lo para
`string | number` obrigaria todo consumidor que escuta `valueChange` a
aceitar números que nunca chegam — um `<input>` devolve sempre texto. Então
`value` ficou texto, `min` e `max` (que são só atributo) aceitam os dois, e
quem guarda número converte na passagem.

## Os três painéis de IA

`admin-mcp`, `admin-ai-bots` e `admin-ai-skills` — 37 elementos crus entre
os três, todos com o mesmo gesto: `<label>{{ ui.X }}<input [value]="…"
(input)="patch({ y: inputValue($event) })" /></label>`. Cada página tinha a
sua cópia de `inputValue(event)`, três funções idênticas a tirar `.value` de
um evento porque nada mais o fazia. As três sumiram com a migração: a peça
entrega o texto.

### Identificadores a passar por rótulos

Três menus mostravam o que o servidor guarda:

- Classe de impacto de uma ferramenta MCP: `read`, `write-reversible`,
  `write-high-impact`, `external-communication`. "write-high-impact" num
  menu não é uma escolha; é um identificador. Ganharam rótulo nos dez
  idiomas.
- Classificação de uma ferramenta MCP e de uma skill, e classe de dados de
  um bot: `public`, `internal`, `confidential`, `restricted` — as mesmas
  quatro etiquetas que o painel de DLP já traduzia. Agora as quatro telas
  usam o mesmo vocabulário, em vez de três listas em inglês ao lado de uma
  em português.

O valor guardado não mudou: só o que se lê.

### Onde o número encontra o campo

Três campos do bot guardam número — orçamento diário, turnos, tokens de
saída. `numberValue(event)` tirava o valor do evento e convertia; com a
peça, o que chega já é texto, e a conversão passou a `numeroDe(texto)`. Em
branco dá 0, não `NaN`: `NaN` atravessa o JSON como `null` e o servidor
devolve erro de validação sem dizer qual campo.

## Paredes de campos

Migrar os campos resolveu a aparência deles e deixou um problema maior à
vista: nas três páginas, os campos ficavam numa coluna só, cada um esticado
na largura inteira do formulário.

- MCP: seis campos seguidos. Onde a identificação do servidor acaba e a
  autenticação começa? Não dizia.
- Skills: oito, três deles textareas. Uma parede.
- Bots: as abas já agrupavam, mas dentro de cada uma era a mesma coluna; e a
  caixa "Pode ser chamado em conversa direta" vinha **abaixo** do rótulo,
  como se fosse um campo de texto. Numa escolha, o rótulo é o que está ao
  lado da caixa.

Entrou `.admin-bloco` — um `fieldset` com moldura e um `h3` que diz de que
trata o grupo — e `.admin-bloco--par`, que põe dois ou três campos por linha
quando há espaço (`auto-fit, minmax(14rem, 1fr)`). Um campo de 36rem para
guardar "Audience" promete uma resposta que nunca vem.

Título, escolha, parágrafo e textarea tomam a linha inteira: uma caixa de
marcar a disputar coluna com dois campos quebra o rótulo em duas linhas e
fica alinhada pelo topo, longe do texto a que pertence.

Medido depois: MCP em dois blocos (Servidor, Autenticação) de três campos
cada; Skills em três (Identidade, Comportamento, Alcance); Bots com três
campos de 262px em linha na Identidade e três de 353px nos Limites.

### Dois testes que já não descreviam o produto

A migração do admin-settings fez cair dois testes meus de passadas
anteriores. Ambos exigiam o que eu acabara de remover: a regra
`.settings__field input,` com a altura, e o seletor
`.settings__field:has(input.settings__field-long)`. Não eram falsos
positivos — descreviam fielmente um produto que deixou de existir. Foram
reescritos para o que é verdade agora: a altura vem da peça, a página só
decide a largura, e o campo longo marca-se no host em vez de depender de uma
classe no `<input>`.

## Trezentas e setenta e cinco linhas de CSS global disfarçado

No fim do `admin-settings.page.html` havia um `<style>`. Dentro dele, 169
linhas: `.settings__status`, `.settings__block`, `.settings__row`,
`.settings__footer` e companhia.

Um `<style>` dentro de um template HTML **não é encapsulado**. O Angular
deixa-o ir para o documento, e essas regras valiam para o app inteiro — não
para a página que as escreveu. Era o oposto exato do problema do
compliance: lá, regras encapsuladas não alcançavam quem precisava; aqui,
regras que deviam ser de uma página alcançavam todas.

Mudaram-se para o `admin-shared.scss`, onde o encapsulamento as prende ao
admin. Pelo caminho, doze medidas à mão viraram token: `0.72rem`,
`0.78rem`, `0.8rem`, `0.82rem`, `0.85rem`, `0.9rem` e `0.92rem` — **sete
tamanhos de letra** para dizer "pequeno" e "normal". Mais `0.75rem`,
`1.5rem`, `1rem` e `0.25rem` de espaçamento.

Visto depois: a faixa de estado com os seus quatro itens, os blocos e o
rodapé intactos, e o rótulo de estado agora em 12px — o `--vc-text-xs` do
sistema, não um decimal escolhido à mão.

### E mais três

Procurando o padrão, apareceram outros três: `admin-overview` (86 linhas),
`admin-members` (74) e `admin-conversations` (52). Com nomes de classe que
pedem colisão: `.stat`, `.meta`, `.health`, `.invite`, `.dept`. `.meta` é
usado em seis ficheiros do app, incluindo três do chat — e a regra
`.meta h2 { … }` do admin, sendo global, valia em todos eles.

Os três foram para o `admin-shared.scss` com as mesmas trocas de token. As
páginas ficaram intactas: a visão geral com os seus oito cartões de 221×100
e a saúde dos três serviços; membros com o convite, os departamentos e a
tabela de três linhas; conversas com a busca e os dois filtros.

Um teste varre agora todos os templates do app: **zero** `<style>`.

## As fontes de conhecimento dos bots

`admin-ai-knowledge`: nome, classificação, tipo e o campo da fonte, numa
coluna. O campo da fonte muda com o tipo — texto colado, endereço, ou página
do workspace — e isso não se via: três campos alternativos no mesmo nível
dos outros. Agora são dois blocos: o que a fonte é, e de onde ela vem. A
classificação usa as mesmas quatro etiquetas do DLP.

`setKind(event: Event)` recebia um evento para lhe tirar o `.value`; passou
a `setKind(value: string)`, que é o que a peça entrega. Era a quarta cópia
de `inputValue` a sair.

### E depois, cada página com o seu

Mover as 375 linhas para um ficheiro só fez `admin-shared.scss` passar dos
8 kB que o orçamento do Angular avisa. Baixar o orçamento não é resposta —
o CSS seria o mesmo, só sem o aviso.

A resposta é que o estilo da visão geral não pertence à página de membros.
Cada uma ficou com o seu `admin-settings.page.scss` (179 linhas),
`admin-overview.page.scss` (90), `admin-members.page.scss` (78) e
`admin-conversations.page.scss` (56), ligadas por `styleUrls` ao lado do
partilhado, que voltou a 525 linhas. O aviso desapareceu; o que sobra é o
do `shell.page.scss`, que já lá estava.

O total inicial do bundle caiu de **61,94 kB para 60,52 kB**: o CSS que
viajava inline dentro de quatro templates agora comprime como os outros.

## Trinta e três cantos a refazer a peça

A varredura da doença que eu tinha escrito exigia **campo e botão na mesma
regra**. Por isso deixou passar a nona cópia, em `schedule-panel.css`:

```
input { min-height; padding; border; border-radius; background; color }
```

Só `input`, sem botão. O teste não a via.

A pergunta certa não é "campo e botão juntos", é: **esta regra está a refazer
o que a peça já faz?** A peça dá altura, borda, raio e fundo. Uma regra que
apanha `input`, `textarea`, `select` ou `button` como *elemento* e lhes dá
borda **e** fundo **e** uma altura ou raio está a construir a peça de novo
num canto — e a ganhar-lhe por especificidade.

Essa pergunta deu **33 cantos**. Não é `.menu button { padding }`: uma linha
de menu que é um `<button>` não é um botão de ação, e desenha-se como linha.

### O pior: a cópia que ganhava à classe certa

`saved-panel` e `followed-threads-panel` já punham `class="vc-row-action"`
nos seus botões — a classe que o app inteiro usa para ações de linha. E logo
abaixo, no mesmo ficheiro, uma regra `.saved-panel__actions button { border;
background; border-radius }` que **ganha** à classe por especificidade.

O botão tinha a classe certa aplicada e era ignorado. Resultado: 34px sem
borda em todo o app, menos nestes dois painéis, onde ganhavam borda e fundo
próprios. `pins-panel` era a mesma regra sem sequer a classe.

### Cinco cópias da mesma mão

`bridge-banner`, `e2ee-banner` e `federation-banner` traziam o mesmo botão
refeito à mão, **byte a byte igual**, cada um com o seu
`:focus-visible { outline: none }` — que nunca valeu nada, porque o anel
global leva `!important`. `huddle-notes` e `huddle-capture` traziam a quinta
e a sexta.

### A hierarquia feita por duas regras a brigar

No diálogo de encaminhar:

```
.fwd__footer button, .fwd__header button { background: var(--vc-brand); … }
.fwd__footer .ghost, .fwd__header .ghost  { background: transparent; }
```

A primeira pintava **todo** botão do rodapé e do cabeçalho com a cor de
marca; a segunda despintava os que tivessem `.ghost`. O `×` de fechar, no
cabeçalho, não tinha `.ghost` — era um botão primário por acidente.

Visto depois: busca de 40px e raio 10px, comentário de 58px, `×` transparente,
"Cancelar" transparente e "Encaminhar (1)" no ciano da marca com texto
escuro. A peça já sabe a diferença.

### O que falta, numa lista que só encolhe

Restam 19 ficheiros. Estão numa lista dentro do teste, e um ficheiro novo
nela faz o teste falhar. Um segundo teste recusa nomes a mais: migrado um
ficheiro, o nome sai de lá — a lista não guarda mortos.

### O huddle, e o que não deu para ver

`huddle-control` não dava aparência nenhuma aos seus sete botões de sessão:
só `opacity` no desabilitado. Para os ver, liguei o provedor de áudio em
`dev` (`Features__Live__Provider`, no `.env` local, que não entra no commit):
o fallback de chave está no próprio código, e não precisa do LiveKit.

Funcionou até meio caminho: "Entrar com áudio" apareceu a 36px e raio 10px, e
Alice entrou na lista de participantes. Mas o microfone é bloqueado no painel
do navegador, a ligação não completa, e os botões de dentro da sessão não
chegam a renderizar. **Não os vi na tela.** Compilam e a suíte passa; isso é
tudo o que posso afirmar deles.

## A assimetria entre duas peças irmãs

A paleta de comandos não podia usar `vc-input`. O campo dela tem trabalho a
fazer: navegar nos resultados com as setas, e receber o foco quando a paleta
abre. A peça não entregava nem as teclas nem o seu elemento.

Mas o `vc-textarea` — a peça irmã, do mesmo autor, no mesmo diretório —
entrega as duas coisas desde sempre: `keydown` e `nativeElement()`.

Duas peças irmãs com contratos diferentes são um defeito da família, não
uma escolha de quem as usa. O `vc-input` ganhou os dois, e a paleta
migrou. Visto depois: abre com Ctrl+K, o campo recebe o foco (40px, raio
10px), as setas navegam nos dois sentidos, escrever "tema" filtra de 18
para 3, Escape fecha.

## Regras que não vestiam ninguém

`member-profile-drawer` já usava as peças em tudo — e ainda tinha:

```
.profile-drawer input, .profile-drawer textarea { border; background; … }
.profile-drawer button { border; background; min-height: var(--vc-touch); … }
```

Pareciam estar a funcionar, porque os campos **tinham mesmo** borda e fundo.
Os da peça. O estilo de um componente Angular é encapsulado: `.profile-drawer
input` vira `.profile-drawer input[_ngcontent-drawer]`, e o `<input>` dentro
de um `vc-input` leva o `_ngcontent` do `vc-input`. A regra nunca o alcançou.

O mesmo em `user-status-editor`, onde `.status-editor__field` e
`.status-editor__field input` ficaram para trás quando o campo migrou — a
classe já não existe no template.

## Hierarquia por seletor de atributo

No diálogo de tarefa:

```
.task-dialog button              { background: transparent; border: 1px … }
.task-dialog button[type=submit] { background: var(--vc-brand); … }
```

A diferença entre "criar" e "cancelar" vinha do atributo `type`. Funciona —
até alguém pôr um segundo `type="submit"` que não é o primário, ou um
primário que não submete. A peça já sabe a diferença, e diz-se com uma
palavra: `variant="ghost"`.

## Nem tudo é a peça

Dois casos que a varredura apanhava e não deviam sair da lista nunca:

- `.status-editor__states button` — quatro estados colados, um activo. É um
  radiogroup desenhado como segmentos, não uma fila de botões de ação.
- `.fwd__chips button` — cada chip é um destino já escolhido, que se tira
  clicando nele. É uma pílula removível.

Em vez de os deixar numa lista de trabalho que nunca encolhe, estão marcados
no próprio código com um comentário que começa por `nao-peca:` e diz porquê.
O teste lê o marcador e passa adiante. A lista de ficheiros por migrar fica
só com trabalho real: **14**.

## O detector contava `border: 0` como borda

A varredura apanhava `.composer__menu button`, que tem `border: 0`. Zerar a
borda é o contrário de dar uma: aquela regra é um menu de linhas, não um
controlo refeito. Corrigido o detector — `border: 0` e `border: none` não
contam —, a lista caiu de 14 para 10, e com um alvo por ficheiro: a lista
toda cabia numa tela.

## O que faltava era pouco e repetido

Três campos de data no composer: dois eram `<input type="datetime-local">`
nus, e o terceiro, em `composer-schedule-fields`, já era `vc-input` — a regra
tinha ficado para trás da migração, e não vestia ninguém.

Login, registo de plugins e onboarding tinham um campo cada. O do login
trazia a dica num `<p>` a seguir, ligada por um `aria-describedby` escrito à
mão; a peça liga a sua, com um id gerado, num sítio só. O do onboarding tinha
`min-height: 8rem` e `padding: 0.75rem`, medidas que nenhum token nomeia.

`commitment-dialog` é gémeo do `task-dialog`: a mesma hierarquia por
`button[type='submit']`, a mesma correção.

## Um viewChild que a peça dispensa

O select de fuso horário do painel de notificações arrastava consigo um
`viewChild<ElementRef<HTMLSelectElement>>` e um `afterRenderEffect` cujo
trabalho era pôr o valor no elemento quando o sinal mudava. A peça liga o
valor nos dois sentidos: os três saíram juntos, e com eles `ElementRef`,
`viewChild` e `afterRenderEffect` dos imports.

Visto: 418 opções, 40px, raio 10px, rótulo ligado; escolher São Paulo com o
sinal em Abidjan passa nos dois sentidos.

## A terceira coisa que faltava ao vc-input

Os quatro campos do admin de membros vivem dentro de um `<form>` lido por
`FormData`, e um deles grava ao sair do campo — `(change)`, não `(input)`. O
`valueChange` dispara a cada tecla e o `blurred` não traz valor, por isso
quem precisava do `change` ficava com um `<input>` nu. A peça ganhou
`changed`. É a terceira lacuna da mesma peça nesta rodada: `keydown`,
`nativeElement()`, `changed` — todas evidentes só quando alguém tentou usá-la
para o trabalho real.

Com eles saiu também um acerto de altura que já tinha o seu comentário: sem
altura declarada, a conta do navegador — entrelinha 24 + padding 16 + bordas
2 — dava 42, e aqueles três campos ficavam dois pixels mais altos que o resto
do admin. A peça declara a sua altura; o acerto deixa de ser preciso.

Visto: quatro campos a 40px e raio 10px, `name` e `required` preservados,
zero elementos crus no formulário.

## Fica um

`admin-shared.scss` — `.admin-filters__field` e `.admin-form`, que vestem
cerca de 50 campos em catorze templates do admin. É a única entrada que
sobra, e é uma rodada inteira.

## Ligado para ver

`IDENTITY_SSO_ENABLED` estava `false`; liguei. A API passou a responder, mas
a lista de provedores vem vazia — não há provedor de identidade configurado
no Keycloak deste ambiente, e criar um esbarra em CORS. **O campo de domínio
SSO do login, migrado nesta rodada, não foi visto na tela.**

## O efeito escrito fora da peça apontava para um defeito dentro dela

O `afterRenderEffect` do fuso horário não era desleixo de quem o escreveu: o
`vc-select` punha `[value]` no `<select>` e desenhava as `<option>` dentro
dele com `@for`. O binding do pai corre antes de esse bloco existir, e um
select a que se dá um valor sem opção correspondente descarta-o e fica na
primeira. Quem passava `[options]` via o valor saltar para `Africa/Abidjan`.

A volta era repor o valor depois de renderizar — e estava escrita fora da
peça, por quem bateu nisto e resolveu onde doía. Tirei a volta e o teste do
painel caiu, o que foi a sorte: mostrou o defeito em vez de o deixar passar
para o próximo que usasse `[options]`. A peça marca agora a opção escolhida
com `[selected]`, que o `@for` aplica depois do binding do pai.

Isto fecha o padrão da rodada: as três lacunas do `vc-input` e esta do
`vc-select` só apareceram quando alguém tentou usar as peças para o trabalho
real. Uma volta local é sempre um palpite sobre onde está o defeito.

## A lista chegou a zero

Faltava `admin-shared.scss`: duas famílias de regras, `.admin-filters__field`
e `.admin-form`, a vestir quarenta campos em doze templates. Era a última
entrada, e a maior.

Os campos repetiam uma forma só:

```html
<label class="admin-filters__field">
  <span>{{ ui.X }}</span>
  <input [value]="sig()" (input)="sig.set($any($event.target).value)" />
</label>
```

Trinta e cinco converteram-se com um transformador escrito para essa forma,
que reporta o que não bate em vez de adivinhar: sobraram três checkboxes
(legítimos — quem os veste é `.vc-choice`), um textarea e os dois campos de
janela dos plugins.

### O que as regras custavam

As seis regras que saíram traziam três comentários a contar voltas:

- a exclusão de `checkbox` e `radio`, sem a qual a caixa saía com 16 de
  largura por 40 de altura, esticada e com borda de campo à volta;
- o `textarea` esquecido pelo seletor — cinco deles, em Plugins e em Skills
  de bots, sem borda nem fundo ao lado de campos vestidos;
- o raio e o fundo que divergiam do `.vc-field`.

E no `.admin-form`, a aparência valia só para o textarea: nove campos de
"Fontes de bots" e "Servidores MCP" apareciam como caixas cruas do
navegador, e ninguém reparava porque as duas páginas vivem atrás de uma flag
desligada.

Nenhuma dessas perguntas se faz a uma peça. Ela sabe o que é um checkbox, o
que é um textarea, e de onde vem o seu raio. **Um campo que se veste sozinho
não tem páginas onde se esqueceram dele.**

### Os dois que liam o DOM

O formulário de janela de histórico lia `start.value` e `end.value` por
referência de template. Com a peça lê-se o sinal — `start.value()` — e os
dois campos ganharam o rótulo visível que só existia para leitores de tela:
a string já estava escrita.

Visto: instalei um plugin com `history.read`, escrevi 09:00 e 18:00, e o
corpo do pedido levou `2026-12-01T12:00:00.000Z` e `2026-12-15T21:00:00.000Z`
— as mesmas horas em UTC. O plugin de teste foi removido depois.

### O que os testes passam a guardar

Dois testes guardavam que aquelas regras tivessem o fundo e o raio certos.
Sem regras, não há o que guardar ali: passam a verificar que **nenhum
template do admin tem campo cru**, lendo a pasta inteira em vez de uma lista
de nomes — um template novo com um `<input>` nu falha sem ninguém se lembrar
de o inscrever.

E a lista `POR_MIGRAR`, que chegou a vinte e um nomes, ficou vazia. Vazia
vale mais do que valia cheia: qualquer regra nova que refaça uma peça faz o
teste falhar, sem ter onde se inscrever. Quem precisar mesmo de um desenho
que a peça não cobre marca-o no próprio código com `nao-peca:` e diz porquê
— a justificação fica ao lado do que justifica.

Medido depois: três páginas varridas campo a campo e nove por rota, todas a
**40px e raio 10px**, com o fundo de controlo; zero elementos crus fora dos
`<input type="file">`, que vivem dentro do `vc-file`.

## Estado que o app guarda e não conta a ninguém

Fui abrir o `shell.page.scss` — 15,07 kB, o aviso de orçamento que vive
connosco há rodadas — para ver o que dali tem dono próprio. A busca é
3,1 kB de CSS, 180 linhas de template e 42 membros da classe; a de DM,
outros tantos. Vinte e oito por cento de um componente de 1114 linhas.

A extração é viável: a busca só depende de stores injetáveis, e o shell só
lhe pede uma coisa, `focusMessageSearch()`. Mas ao listar os 42 membros
encontrei um que não batia certo.

### O aviso que ninguém mostrava

`searchJumpNotice` é escrito em três ramos de `jumpToSearchMessage`, e lido
em lado nenhum. Nem no template do shell, nem noutro componente. As duas
strings — `search.jumpRemoved` e `search.jumpMissing` — estão traduzidas
nas nove línguas.

Quer dizer: quem clicava num resultado de busca cuja mensagem tinha sido
apagada mudava de canal, não via a mensagem, e não recebia uma palavra a
explicar porquê. O app sabia exatamente o que tinha acontecido, em nove
línguas, e guardava a resposta para si.

Agora aparece, acima da conversa, com `role="status"`. E some sozinho ao
fim de seis segundos: preso na tela, passaria a falar da conversa errada
assim que a pessoa mudasse de canal pela lista, que não passa por aqui.

Visto: mandei uma mensagem no `#geral`, procurei-a, apaguei-a pela API com
o resultado ainda na tela, e cliquei nele. "Esta mensagem foi removida."
apareceu a 38px de altura, na cor de aviso, e sumiu 7,0 s depois.

### Dois outros, mudos

A mesma varredura — sinais escritos e nunca lidos — achou mais dois:

- `admin-import.fileName`: o nome do ficheiro escolhido, guardado e nunca
  mostrado. Redundante, porque o `vc-file` já mostra o nome que escolheram.
- `login.domain`: o domínio extraído, guardado, e a linha seguinte usa a
  variável local, não o sinal.

Nenhum dos dois é um bug visível. Mas são o mesmo gesto: calcular alguma
coisa e não a ligar a nada.

### O teste

Em vez de guardar só este aviso, guarda-se a classe inteira: um sinal que a
classe escreve (`set`/`update`), não lê (`sig()` em lado nenhum, nem no
template nem na classe) e não expõe (`asReadonly`) faz o teste falhar,
nomeando ficheiro e sinal. As peças de `shared/ui/` ficam de fora, porque
expõem sinais a quem as usa.

Confirmei que morde: repus o `fileName` de propósito e o teste falhou com
`admin-import.page.ts: fileName`.

**Não havia como ver isto correndo o app.** O aviso só aparecia no caminho
em que a mensagem procurada já não existe, e mesmo aí não aparecia. Só
contando leitores.

### A extração fica por fazer

Continua a valer: 1114 linhas e 279 membros num componente é muito, e o
aviso de orçamento diz isso de outra maneira. O contrato está mapeado — a
busca injeta `channels`, `messages`, `auth`, `push`, `route` e `api`, e o
shell só lhe pede o foco. É a próxima rodada, não um atalho para calar o
orçamento dividindo o SCSS em ficheiros: isso contornaria a medição sem
mudar o facto.

## A presença era só cor

Continuando a contar leitores, fui às strings: 2158 chaves em `strings.ts`,
das quais 27 definidas e nunca usadas — nem pelo `switch` que traduz os
códigos de erro da API. A maioria são duplicações inofensivas:
`taskAssigneeError` e `commitmentAssigneeError` dizem a mesma frase, e só a
segunda é que o `switch` usa.

Duas não eram. `presenceOnline` e `presenceAway` — "Online", "Ausente",
traduzidas nas nove línguas — existiam porque alguém quis nomear o ponto de
presença. Fui ver o ponto:

```html
<span class="vc-channel__presence" [attr.data-status]="presence()" aria-hidden="true"></span>
```

Um círculo de 0,55rem, pintado de verde, amarelo ou cinzento conforme o
`data-status`, e `aria-hidden` por cima. **A presença era só cor.** Quem lê
a tela por voz não sabia quem estava lá; quem não separa um verde de um
amarelo, também não. Em três sítios: a conversa privada na lista, e os
membros da barra lateral, duas vezes.

### Dois caminhos, porque o DOM manda

Não há uma correção só, porque o contexto de cada ponto é diferente:

- Na lista de canais em modo largo o botão não tem `aria-label`, e o leitor
  lê o conteúdo: basta um texto só-para-leitor. Mas **dentro do ponto** ele
  seria lido antes do nome — ouvia-se "offline, Demo". Está depois do nome,
  dentro do bloco que o acompanha.
- Em modo compacto esse mesmo botão ganha `aria-label`, e **um elemento com
  `aria-label` faz o leitor ignorar tudo o que tem dentro**. Ali o único
  caminho é o próprio rótulo, onde a presença entra a seguir ao nome.
- Na barra lateral o botão tem sempre `aria-label` (que serve também de
  dica no modo estreito, onde a cor era a única pista): a presença entra lá,
  e aparece de lambuja a quem passa o rato.

Medido nos três: `@Demo, Offline` e `@Bob, Offline` no `aria-label`
compacto; "Demo, Offline" e "Bob, Offline" lidos na lista larga, com o
texto a 1×1 px e recortado, invisível; `Mensagem para Bob, Offline` nos
membros.

### O teste pergunta a coisa certa

A primeira versão falhava a cobrar `aria-hidden` nos pontos da barra — e
ali o `aria-hidden` está **certo**, porque o botão em volta tem
`aria-label` e o leitor ignoraria o interior de qualquer modo. A pergunta
não é como o ponto está marcado: é se a palavra chega.

A segunda versão foi larga demais ao contrário: `[attr.data-status]` é um
atributo genérico, e apanhou diagnósticos, pontes e federação. Um ponto de
presença é o elemento cujo **estilo o pinta** por `data-status='online'` ou
`'away'` — só esses dois valores existem no projeto nesse sentido.

Confirmei que morde: tirei a presença do `memberLabel` e o teste falhou com
`sidebar-nav.ts: 2 ponto(s) sem palavra`.

## A busca sai do shell

O aviso de orçamento dizia há rodadas o que o `shell.page.ts` já mostrava
contando linhas: 1114 delas, 279 membros, e um `.scss` de 15,07 kB com o
aviso permanente. A busca era 28% disso.

Era extraível porque o contrato já era estreito: ela só usa lojas que se
injetam (`channels`, `messages`, `auth`, `push`, `route`, `api`), e o que o
shell lhe pedia era uma coisa só — o foco, pelo atalho ou pela lupa. Para
fora, uma só também: o aviso de quando o salto não chega à mensagem, que
quem mostra é o shell, acima da conversa.

```
shell → busca:  focus(), close()
busca → shell:  (jumpNotice)
```

### O host que não se podia interpor

A parte delicada não foi o TypeScript: foi o layout. O campo e a lupa são
**dois itens** do flex do cabeçalho, e na tela estreita isso importa — o
campo desce para a sua própria linha (`order: 5`, `flex: 1 1 100%`) enquanto
a lupa fica entre os botões. Há até um seletor de irmão a ligá-los:

```scss
.shell__search:not(.is-expanded) ~ .shell__search-open { display: inline-flex; }
```

Um host que se interpusesse juntava os dois num item só e desfazia isso. Por
isso `vc-shell-search` tem `display: contents`: o componente existe para o
TypeScript e não existe para o flex, e o campo e a lupa continuam a ser
irmãos diretos do cabeçalho — incluindo para aquele `~`.

### O que o recorte levou a mais

Cortar por fronteiras de membro leva vizinhos. O `collapseSearchIfEmpty`
arrastou o `cycleActiveChannel` atrás dele, e o `applyPushDeepLink` e o
`jumpToPushTarget` foram no mesmo laço. O compilador apanhou os três, e a
reposição veio do próprio `git show HEAD`.

Seis testes falharam, todos verdadeiros e todos pela mesma razão: liam o
`shell.page.*` à procura da busca. As garantias não mudaram — a busca é que
mudou de casa. Foram reapontados, não afrouxados.

### Onde ficou

| | antes | depois |
|---|---|---|
| `shell.page.ts` | 1114 linhas | 800 |
| `shell.page.html` | 624 | 447 |
| `shell.page.scss` | 971 (15,07 kB) | 781 (12,18 kB) |
| `shell-search.*` | — | 461 + 178 + 199 |

Visto na tela, nos dois modos: o painel abre com 9 resultados, barra de
escopo e ordenação, e o destaque na palavra; `Ctrl+Shift+F` leva o foco ao
campo através do `viewChild`; `Escape` fecha pelo `close()`; e o aviso de
salto atravessa o output — apaguei a mensagem com o resultado na tela, cliquei
nele, e "Esta mensagem foi removida." apareceu na cor de aviso enquanto a
busca se fechava. Na tela estreita o campo recolhe, a lupa aparece a 40×40 e
abre o campo na linha de baixo, com 728px e o painel ancorado nas duas pontas.

O aviso de orcamento continua: 12,18 kB contra os 8 kB do limite. Caiu 2,89
kB e o componente novo nao dispara aviso proprio, mas o shell ainda e grande
demais para uma peca so. A familia seguinte e a do DM -- 18 regras e cerca de
quinze membros entre invite, member, peer e group -- e tem o mesmo feitio:
estado proprio, template proprio, e pouco que o shell lhe peca.

## A tecla que chegava duas vezes

A busca tinha `role="listbox"`, nove resultados e `role="option"` em cada
linha — e as setas não faziam nada. Quem escrevia e carregava para baixo via
o cursor andar no texto. O Enter também não abria nada. Era uma lista que
existia para o rato e prometia ao leitor de tela uma navegação que não havia.

Ao ligar o teclado, a seta passou a saltar de dois em dois. E a mesma conta
estava na **paleta de comandos**, que já tinha teclado desde sempre:

```
17 → 0 → 2 → 4 → 6 …
```

Metade dos comandos não tinha como ser alcançada pelo teclado, numa paleta
que só existe para o teclado.

### A causa

Um output com o nome de um evento do DOM que borbulha. O `vc-input` tinha:

```ts
readonly keydown = output<KeyboardEvent>();
// e no template:  (keydown)="keydown.emit($event)"
```

Ao ver `(keydown)` no `<vc-input>`, o Angular liga-se ao output **e** deixa o
listener do DOM no host. A tecla nasce no `<input>`, o output emite, e o
mesmo evento sobe até ao host, onde o listener corre outra vez.

Medido na tela, com o evento disparado nos dois sítios:

| onde se dispara | quanto anda |
|---|---|
| no host `<vc-input>` | **1** (só o listener do DOM) |
| no `<input>` de dentro | **2** (o output **mais** o que borbulha) |

O `vc-textarea` tinha uma defesa parcial — `if (event.defaultPrevented)
event.stopPropagation()` — que só valia para quem chamasse `preventDefault()`.
O `vc-input` não tinha nenhuma.

### A correção

O output saiu das duas peças. O evento já chega a quem o liga, sozinho,
porque borbulha: o output não acrescentava nada e só o duplicava. Nenhum dos
cinco consumidores mudou uma linha.

O comentário que ficou no lugar diz o que não se pode voltar a fazer, e o
teste novo (`tecla-chega-uma-vez.spec.ts`) conta as chamadas por tecla —
repondo o output, falha com `expected 2 to be 1`. Nenhum teste tinha visto
isto, porque todos chamavam o handler uma vez e perguntavam o que ele fez.

### E o teclado da busca

Com a conta certa, a busca ganhou o padrão inteiro. O `vc-input` passou a
saber ser combobox: dando-lhe o id da lista, ele põe os cinco atributos que
andam sempre juntos (`role`, `aria-autocomplete`, `aria-controls`,
`aria-expanded`, `aria-activedescendant`) — que ninguém escreve à mão sem
esquecer um.

As linhas vêm do DOM, não de uma lista computada em paralelo: são seis blocos
`@for` diferentes, e uma cópia teria de ser mantida a par do template. As
duas famílias que nem `option` eram — recentes e sugestões, dentro do mesmo
`listbox` — passaram a ser.

Visto na tela: a paleta anda 11→12→13→14→15 e sobe 15→14→13; a busca anda
0→1→2 e sobe para 1, com a linha marcada pintada como a que está sob o rato;
o Enter abre a linha marcada, fecha o painel e guarda a busca nas recentes.

### Os vizinhos, verificados

A mesma varredura achou mais sete outputs com nome de evento do DOM: seis
`select` e um `toggle`. Nenhum tem o problema, e a diferença é só uma: esses
eventos não borbulham.

Isso não se conclui da tabela de especificação — mede-se. O `vc-sidebar-nav`
emite `select`, o `channel-list` liga-se a ele, e tem três `vc-input` por
dentro: selecionar texto no filtro de canais seria o caso. Escrevi no filtro,
selecionei o texto (pelo evento e por `select()`), e o canal não mudou nem a
rota se mexeu. Ficam como estão.

## O Escape que largava o foco sem ter o que fechar

Fui varrer os catorze diálogos à procura de foco mal devolvido. Todos prendem
o foco e todos usam `[cdkTrapFocusAutoCapture]="true"`, que o CDK restaura ao
destruir — está certo. Mas ao segui-los na tela, o foco caía no `<body>` ao
fechar, e a pista levou a outro sítio.

O `shell.page.ts` trata o Escape numa cadeia de nove `if`, um por painel que
possa estar aberto. Chegar ao fim dela quer dizer que **nada estava aberto**.
E no fim estava isto:

```ts
(document.activeElement as HTMLElement | null)?.blur?.();
```

Incondicional. Medido com a tela limpa — zero diálogos, zero menus, zero
painéis:

| foco antes do Escape | depois |
|---|---|
| botão "Iniciar huddle" | **`<body>`** |
| campo "Filtrar canais" | **`<body>`** |
| bolha de uma mensagem | **`<body>`** |
| botão "Ações da mensagem" | **`<body>`** |

Escape é o reflexo de "cancela isto". Carregá-lo sem nada aberto perdia o
lugar na página, e a tabulação recomeçava do topo — sessenta e dois elementos
atrás.

### A distinção que faltava

Largar o foco faz sentido num caso só: um campo de texto, de quem está a
escrever e desiste. Num botão, não. O shell já tinha o helper, duas linhas
abaixo, para outro fim:

```ts
if (isEditableTarget(event.target)) {
  (document.activeElement as HTMLElement | null)?.blur?.();
}
```

Depois, na tela: o botão fica, a bolha fica, o gatilho das ações fica, e o
campo de texto larga — que era o que se queria. A busca e a paleta continuam
a fechar com Escape.

### O que eu tinha corrigido a mais

Antes de isolar isto, tinha mudado o `message-bubble` para devolver o foco ao
gatilho antes de a barra de ações baixar. A teoria era boa — a barra só é
visível no `:hover` ou no `:focus-within`, e um elemento `visibility: hidden`
não aceita foco. Mas medida depois da correção do shell, não era precisa: o
foco já fica no gatilho sem ela. Revertida. Código que não se sabe se serve
não fica.

### O erro que a suíte avisava e ninguém lia

Ao conferir esta rodada, reparei numa linha que estava lá há tempo:

```
Test Files  110 passed (110)
     Tests  558 passed (558)
    Errors  1 error
```

`TypeError: document.querySelector(...)?.scrollIntoView is not a function`,
do `sidebar-nav.ts`. Está nas três últimas corridas que guardei; o meu próprio
`grep` de verificação procurava `Tests`, `Test Files`, `×` e `FAIL`, e por
isso eu vinha a dizer "nenhuma falha" sem mencionar isto. Nenhum teste
falhava, e era verdade — mas o Vitest avisa, com estas palavras, que um erro
não tratado "pode causar falso positivo".

A causa é o jsdom, que não implementa `scrollIntoView`. A chamada corre dentro
de um `queueMicrotask`, fora do teste, onde a exceção escapa.

O `?.` estava no elemento e faltava no método:

```ts
?.scrollIntoView({ block: 'nearest' })     →     ?.scrollIntoView?.({ block: 'nearest' })
```

E o meu código novo da busca tinha a mesma chamada, no handler de tecla.
Eram os dois únicos `scrollIntoView` do projeto; ambos corrigidos.

## A conversa de grupo sai do shell, e leva um defeito ao colo

Depois da busca, a maior família que restava no shell era a do DM: três botões
que só existem numa conversa de grupo — acrescentar alguém, dar outro nome,
sair — e as três caixas que eles abrem.

Ao medir o que era de quem, apareceu outra coisa no meio: **o convite de
convidado**. Não tem nada a ver com DM nenhum. Só aparece em canal normal,
exatamente onde o menu do DM não aparece. Mas usava seis das onze classes de
estilo do DM, e por isso vivia colado a ele.

| | no shell | depois |
|---|---|---|
| `shell.page.ts` | 808 linhas, 103 membros | **686 linhas, 80 membros** |
| `shell.page.html` | 448 linhas | **296** |
| `shell.page.scss` | 782 linhas | **660** |

Nasceram três peças, não duas: `shell-dm` (129 + 101 + 61 linhas),
`shell-guest-invite` (97 + 54) e, entre elas, **`shell-popover.scss`** — as
nove regras que ambas usam, com um dono só. Sem esse terceiro ficheiro, o mesmo
CSS ficava escrito duas vezes, para divergir no primeiro retoque.

O `@HostListener('document:pointerdown')` que fecha a caixa ao clicar fora
mudou de dono: estava no shell, onde era a única coisa que o obrigava a saber
o nome de uma classe de CSS desta peça.

### A guarda que ficou para trás

O bloco estava dentro de um `@if` no shell. Substituí o bloco inteiro — o `@if`
incluído — pelos dois componentes, e **esqueci a condição**. Fui ver na tela e
estava lá, no `#geral`, um canal normal: um botão **"Adicionar pessoa"** que
ali não quer dizer nada.

A condição não voltou para o shell. Quem sabe quando um menu de conversa de
grupo faz sentido é o menu, e agora cada peça traz a sua. O teste de regressão
é apertado o suficiente para passar com o `isGroupDm` que o shell ainda usa no
título (o prefixo `#` ou `@` é dele) e falhar se a disjunção do menu voltar.

### O botão que dizia ter feito o que ainda não fizera

Com a caixa do convite aberta, o botão que **manda copiar** o link estava
rotulado:

> **Link copiado**

Antes de alguém lhe tocar. E depois do clique continuava igual — a única
palavra disponível dizia a coisa errada nos dois momentos, e a ação ficava sem
confirmação nenhuma.

Agora convida (**Copiar link**), confirma no clique (**Link copiado**) e volta
ao convite ao fim de dois segundos e meio, para quem precise de copiar outra
vez. A palavra nova entrou nos nove idiomas.

### O aviso que não tinha onde aparecer (outra vez)

Ao testar o botão corrigido, a cópia falhou — o painel do navegador nega a
permissão do clipboard. E não apareceu nada.

O `catch` fazia `inviteError.set(url)`: mostrar o link para a pessoa copiar à
mão. Boa intenção, sítio inexistente. O `@if (inviteError())` está no ramo do
**formulário**, e `copyInviteLink()` só corre **depois** de haver link — isto
é, no outro ramo. A mensagem era escrita às escuras.

É o mesmo defeito do aviso em nove línguas, noutra forma: a mensagem existia, o
sítio é que não.

Agora a falha tem sinal próprio e aparece ao lado do botão que falhou. Falha
onde falha mesmo: sem TLS, sem permissão, ou num navegador que exige gesto.

### Dois cinzas que diziam coisas diferentes

Com o aviso no ecrã, as duas frases da caixa liam-se igual:

| | antes | depois |
|---|---|---|
| "Copie este link agora" (rotina) | `rgb(156,181,184)` | `rgb(156,181,184)` |
| "Não foi possível copiar" (falhou) | `rgb(156,181,184)` | **`rgb(227,178,89)`** |

A diferença já estava escrita no HTML — um alerta tem `role="alert"` — e só
faltava mostrá-la. Uma regra, `.shell__dm-popover-warn[role='alert']`, e os
dois sítios que têm esse papel passaram a destacar-se.

## O markdown nunca teve estilo, e ninguém reparou

Vim corrigir o rótulo de um botão de copiar e fui olhar para ele numa mensagem
de verdade. O bloco de código estava assim:

```
tsCopiar
                          const
                     x = 1;
```

Duas coisas de uma vez, as duas visíveis em toda mensagem com markdown.

### O `<pre>` comia a indentação do ficheiro

O template escrevia o bloco assim, por legibilidade:

```html
<pre><code>
  @for (token of tokensFor(block); track $index) {
    @if (token.className) {
      <span [class]="token.className">{{ token.text }}</span>
```

O Angular remove espaço entre elementos — **menos dentro de `<pre>`**, onde o
preserva, e com razão: ali o espaço é conteúdo. O resultado medido: 51 espaços
a abrir e cada token numa linha própria. Um `const x = 1;` saía em duas linhas,
empurrado para a direita.

O bloco passou a uma linha só, com a nota a dizer porquê. Partir aquilo de novo
por legibilidade parte o que se lê na tela.

### E nenhuma regra de estilo chegava

Isto foi o maior. As regras do markdown — parágrafo, citação, lista, código
inline, bloco de código, realce de sintaxe — estavam todas no `markdown-body`,
que **não desenha nenhum desses elementos**: desenha a `<div class="vc-md">` e
mete o `markdown-blocks` lá dentro.

Estilo de componente no Angular é Emulated: cada regra leva o atributo do seu
componente. Medido na tela, com a app a correr:

| | devia | era |
|---|---|---|
| `p + p` margin-top | `--vc-space-2` | **0px** |
| `code` inline background | tem fundo | **transparente** |
| `blockquote` border-left | barra de 3px | **0px** |
| `ul` padding-left | `--vc-space-4` | **0px** |
| bloco de código: borda | 1px + raio | **0px / 0px** |
| cabeçalho do bloco | `flex` | **`block`** |
| token `.json-str` | verde | **cor do texto normal** |

Cada regra foi para o componente que desenha o elemento: `markdown-blocks` leva
as de bloco e do realce, `markdown-inlines` as de `strong`, `em`, `del`, `a` e
`code`, e o `markdown-body` fica com o `:host`.

Faltava ainda uma coisa. `.vc-md :where(p)` continuava a não bater, porque o
Angular põe o atributo em **todos** os seletores, não só no último:

```
.vc-md[_ngcontent-blocks] :where(p[_ngcontent-blocks])
```

e a `.vc-md` é a div do `markdown-body`, que leva outro atributo. O ancestral
saiu do seletor: aqui dentro a encapsulação já prende as regras ao markdown.

### E a lista continuava sem marcadores

`list-style-type` herda-se, e a lista de mensagens à volta põe-no a `none`. A
regra do markdown nunca disse qual era o seu, por isso herdava. Os itens de uma
lista de markdown **nunca** tiveram marcador. Agora dizem.

### O teste que impede a reincidência

Para cada peça do markdown: as tags que o CSS alveja têm de estar entre as tags
que o template escreve. Posto a morder, devolvendo a regra de `<p>` ao
`markdown-body`, diz exatamente o que se passava:

> `markdown-body estiliza <p> sem o desenhar`

## A mesma coisa no shell, e um estrago meu no meio

Com o teste escrito, apliquei a ideia ao shell. Oito regras `.shell__context`
tinham ficado no `shell.page.scss` quando a aside saiu para o `shell-context`,
numa extração anterior. Medido com o painel aberto: `display: block` em vez de
`flex`, `border-left: 0`, fundo transparente — o painel de contexto encostado à
conversa, sem nada a separá-los.

As regras da aside foram para onde ela nasce. Quatro (`header`, `h2`, `p`,
`.muted`) são de elementos que nascem ainda mais fundo, nos painéis, e esses já
se estilam a si próprios: saíram.

**E aqui parti uma coisa.** A primeira remoção foi por regex, e uma das regras
era uma lista de cinco seletores:

```scss
.shell__context > vc-thread-panel,
.shell__context > vc-pins-panel,
.shell__context > vc-saved-panel,
.shell__context > vc-channel-members-panel,
.shell__context > vc-notification-preferences-panel {
```

O regex levou a última linha e deixou as outras quatro com a vírgula pendurada
— e a lista passou a absorver a regra seguinte, que era
`vc-shell-context:not(:has(aside)) { display: none; }`. Quatro painéis
apontados por um `display: none`.

Não chegou a fazer mal (aqueles seletores continuavam a não bater), mas isso é
sorte, não método. Encontrei-o porque o teste que acabara de escrever falhou. A
remoção foi refeita a apanhar a lista inteira, e os painéis foram abertos um a
um na tela para confirmar que aparecem.

`shell.page.scss`: 660 → 593 linhas.

## Três botões de copiar que não respondiam

A varredura que fez aparecer o do convite achou mais dois:

| | antes | agora |
|---|---|---|
| bloco de código | `'Copiado'` e `'Copiar'` **crus no template**, sem i18n | nove idiomas |
| | `await` sem `catch` | falha diz que falhou |
| | `copied` nunca se desfazia | volta ao fim de 2,5 s |
| token SCIM | copiava sem dizer nada | confirma, e avisa se falhar |

O do bloco de código violava o AGENTS.md — *texto visível só via i18n* — no
botão de todo bloco de código de toda mensagem.

O do SCIM tem consequência: o token aparece uma vez só, e o aviso ao lado diz
isso. Copiar sem resposta deixava a pessoa fechar a tela convencida de que o
tinha. Um segredo perdido por falta de uma palavra.


## O foco do composer: dois anéis a dizer a mesma coisa

Quem escreve no composer vê uma caixa: a barra de formatação em cima, o campo
no meio, os botões em baixo. É um controlo só. Ao clicar no campo, acendiam-se
**dois** anéis: o `box-shadow` da caixa inteira e, dentro dele, o `outline`
de 2px que o `vc-field__control` traz. Um anel dentro do outro, a cercar a
mesma coisa com dois traços.

A caixa ficou com o anel e o campo largou o seu. O `!important` não é
capricho: o `:focus-visible` global em `styles.scss` também o usa, e sem ele
a regra do composer perdia.

**Armadilha de medição:** `getComputedStyle(el).outlineWidth` continua a
reportar `3px` mesmo com `outline-style: none`. Medir só a largura dizia que
o anel ainda lá estava. É o `outlineStyle` que conta.

## A busca reabria com o cursor encostado ao fim

Ctrl+Shift+F com uma busca anterior na caixa punha o cursor no fim do texto
antigo. Escrever "a" depois de buscar "mensagem" dava "mensagema", e era
preciso apagar à mão antes de buscar outra coisa. Agora o termo reabre
selecionado: escrever substitui, e quem quiser continuar a editar carrega
numa seta.

(O anel da barra de busca, que parecia cortado do lado esquerdo, não estava:
pintado de magenta fecha nos quatro lados. A 2px+2px sobra folga; só a
6px+6px é que o corte apareceria.)

## A tela da Marca pedia cores sem mostrar nenhuma

Era uma secção única com três campos de texto em linha, o botão Salvar
encostado a eles como se fosse um quarto campo, e dois dos campos pediam uma
cor **escrita em hexadecimal**. Pedir `#7A5200` a alguém é pedir-lhe que
imagine a cor. Não havia amostra, não havia seletor, e a página nunca mostrou
o logo que já estava carregado — a API devolvia `logoLightUrl`, `logoDarkUrl`
e `faviconUrl`, e o template ignorava as três. O `clear(kind)` existia no
`.ts` e nenhum botão o chamava: carregar um logo era irreversível pela UI.

Agora são dois blocos. **Nome e cores** traz o `vc-color-input`, peça nova do
design system: a amostra mostra a cor em uso, tocada abre o seletor do
sistema, e o campo ao lado continua a aceitar o hex colado de outro sítio. A
pré-visualização acompanha enquanto se escreve. **Imagens** mostra cada
asset na sua moldura, com Trocar e Remover.

A confirmação "Marca salva." aparecia **364px abaixo** do botão que a tinha
provocado, no fim da página: quem clicasse em Salvar não a via. Agora cada
bloco mostra a sua, na linha dos seus botões.

### `<img>` não leva header de autenticação

`/api/v1/branding/assets/{kind}` exige sessão. Uma `<img src="...">` aponta
para lá sem o header e recebe **401**: `naturalWidth = 0`, moldura vazia, e
quem carregou o logo conclui que o upload falhou. O caminho é o mesmo que o
`BrandingService.paintShellLogo` já usava — `fetchAsset` + `createObjectURL`
— e os blobs soltam-se no `ngOnDestroy`.

## Faltava um checkbox ao design system

Havia `vc-input`, `vc-select`, `vc-textarea`, `vc-file-input`. Não havia
checkbox. O resultado: **54 `<input type="checkbox">` crus** em 25 ficheiros,
21 deles só nas Configurações — caixas de 16px desenhadas pelo sistema
operativo no meio de campos vestidos, com o alvo de clique do tamanho da
caixa e não da linha.

O `vc-checkbox` mantém o input no formulário (sr-only, nunca `display: none`,
que o tiraria do `FormData`) e desenha a caixa num `<span>` ao lado. O anel
de foco é da caixa, não do input invisível. A linha inteira é clicável.

### O conversor marcou tudo, e ninguém reparou

A migração foi por script, e o script acrescentava `[checked]="true"` sempre
que via a palavra `checked` — inclusive a que estava **dentro** de um
`[checked]="expr"` que já lá morava. Ficaram 26 elementos com o atributo
escrito duas vezes. O Angular fica com o último: todas as caixas apareceriam
marcadas, em 20 ficheiros.

O build passou. A suíte passou. A tela mentia. Nenhum dos dois olhava para
atributos repetidos — agora o `checkbox.spec.ts` olha, e nomeia o ficheiro.

## O perfil escurecia a app inteira para mostrar um nome

"O perfil buga a página inteira" era isto: clicar em **Meu perfil** punha um
`profile-drawer__backdrop` de 1440x900 sobre a conversa, a barra lateral e o
cabeçalho, com `aria-modal="true"` e trap de foco — tudo para mostrar o nome,
o cargo e a foto de alguém.

Os outros painéis de contexto (Caixa de entrada, Salvos, Threads seguidas)
abrem ao lado e encolhem a conversa. O perfil é a mesma coisa, e passou a
viver na mesma faixa: `shell-context` em vez de `shell-dialogs`, sem véu, sem
modal, sem trap. Medido depois: conversa com 788px e 23 mensagens à vista, o
composer continua a receber cliques com o perfil aberto.

O painel vem primeiro na cadeia da faixa porque é sempre o resultado de um
clique explícito num avatar ou num nome; o painel que estava aberto volta
assim que ele fecha.

A troca de foto repetia o defeito da Marca: o avatar de 64px no topo e, ao
lado, "Nenhum arquivo escolhido". Trocar e Remover ficaram juntos.

## O que foi medido e não era defeito

Vale anotar o que **não** se mexeu, para não voltar a ser investigado:

- **O menu do perfil** (canto inferior da barra lateral): 176x212, itens de
  166x32. Bem dimensionado — a suspeita de "gigante" não se confirmou.
- **O anel da barra de busca**: fecha nos quatro lados (provado a magenta).
- **O `<select>` das Configurações**: 40px, mesma borda, raio e fundo do
  campo de texto ao lado. A seta é a do sistema, e isso é intencional.
- **Os 28 `.cdk-overlay-pane` de 0x0** no DOM: nascem com os 21
  `cdk-menu-trigger` da página e **não crescem** com o uso (abrir e fechar o
  mesmo menu cinco vezes deixa a contagem igual). Não interceptam cliques.
  Ruído, não defeito.

## O Recuperar o dia aparecia como uma tira de papel

A coluna de 44rem levava o `--vc-surface`, e o resto da janela ficava com o
fundo do `body`. Numa tela de 1440 a página aparecia como uma faixa mais
clara, de 704px, com um vazio mais escuro de cada lado. O fundo passou para o
`:host`; a coluna só limita a medida do texto, que é para se poder ler.

O "Voltar ao chat" era um texto cinzento do tamanho de uma legenda, solto no
canto, a fazer de única saída da página. Ganhou a seta que diz para onde vai
e o alvo de clique de um controlo.

O `<details>` das preferências abria com o triângulo nativo do navegador —
forma diferente em cada um, sem seguir a cor do tema, colado ao texto. A seta
é agora desenhada e roda ao abrir (`list-style: none` **e**
`::-webkit-details-marker`: um por navegador, porque com um só ficam duas
setas a dizer o mesmo).

E a legenda dizia, em dez idiomas, **"A lista abaixo é determinística"** — no
estado vazio, onde não havia lista abaixo nenhuma. "Determinístico" é palavra
de engenheiro em qualquer língua.

## A barra da conversa privada: quatro coisas, nenhuma hierarquia

Medido: `@Bob` (20px, peso 600), `Mensagem direta` (`<p>` 14px), `Ver perfil`
(`<button>` **16px, com a cor dos rótulos**), `Offline` (`<p>` 14px). Uma ação
disfarçada de legenda, maior que o texto à volta, entre dois rótulos
indistinguíveis.

- **"Mensagem direta" saiu**: o `@` antes do nome já o diz, dois centímetros
  à esquerda.
- **O estado ganhou um ponto** — verde ou cinzento, `aria-hidden`, com a
  palavra ao lado para quem não separa as duas cores. As palavras já estavam
  escritas e traduzidas: `presenceLabel()` resolve-as nas nove línguas, sem
  chave nova.
- **"Ver perfil" parece uma ação**: sublinhado discreto que firma no hover,
  anel de foco, e o mesmo corpo de letra do estado ao lado. A hierarquia vem
  da cor e do sublinhado, não do tamanho.

### Uma correção escrita, lida e nunca medida

`.shell__peer-status` pedia `var(--vc-text-xs)`, com um comentário a explicar
que 0.8rem não era tamanho desta escala. Media **14px** na tela:
`.shell__title p` (classe + tipo) vence `.shell__peer-status` (classe só), e
o `xs` nunca chegou a valer nada. Quem o escreveu leu o código e deu o
trabalho por feito.

## "Canal em silêncio" numa conversa de duas pessoas

O estado vazio dizia, a quem abria um DM: *"Envie a primeira mensagem. O
status mostrará enviando → enviada/salva sem fingir persistência."* Nota de
implementação numa tela de produto, e com a palavra "canal" no título de uma
conversa entre duas pessoas.

O composer, ao lado, pedia **"Mensagem em #Bob"** — o `#` é de canal.

A timeline escolhe agora o texto conforme a conversa, e o composer larga o
`#` num DM ou num grupo.

## "Nova conversa": confirmar antes de haver o que confirmar

Medido: o botão **"Abrir conversa"** (desativado, cinzento) em `y=555`; a
primeira pessoa da lista em `y=649`. O botão de confirmar estava **94px acima
da lista que se tem de escolher** — quem abria via um botão morto e não fazia
a ligação com os nomes lá em baixo.

No template, o bloco do picker — chips, dica e botão — vinha antes do `@for`
que desenha as secções de contactos. Partiu-se em dois: as pessoas já
escolhidas ficam em cima, junto do toggle, para se ver o que já se escolheu;
a dica e o botão descem para depois da lista. Quem escolhe lê de cima para
baixo: primeiro as pessoas, depois o botão.

Verificado com um clique real: escolher o Bob põe a chip "Bob ×" no topo e o
botão acende.

## O teste que apanhou a regressão que eu tinha acabado de fazer

`.shell__status-line` (cartão de conta no rodapé) e `.shell__peer-status`
(barra da conversa) partilhavam seletor. Ao pôr `--vc-text-sm` para arranjar
a barra, aumentei o texto do rodapé — onde o `xs` **valia**, porque ali não há
`.shell__title p` a vencê-lo.

Juntos, só dava para ter razão num dos dois. Separados: o rodapé declara o
`xs`, e o da barra não declara tamanho nenhum — quem lho dá é `.shell__title p`,
com o mesmo `sm` dos rótulos à volta. Declarar ali seria escrever outra regra
que perde.

Medido depois: rodapé "Disponível" a 12px, barra "Offline" a 14px.

## A visão geral do admin: oito números, uma grelha, duas naturezas

Medido: grelha de cinco colunas, oito cartões — cinco na primeira fila, três
na segunda, **489px de vazio à direita**. E os dois grupos não diziam a mesma
coisa: os cinco de cima contam o que há no workspace (utilizadores, canais,
mensagens); os três de baixo contam o que a máquina está a fazer (conexões,
outbox, falhas).

Cada grupo tem agora o seu título e a sua grelha. O de três leva um máximo
próprio, para encher a fila em vez de deixar duas vagas abertas. Medido
depois: 5 cartões em 1104px de 1152, e 3 em 648px de 672.

**"Workspaces" e "Channels" estavam escritos à mão no template, em inglês**,
entre rótulos traduzidos — contra a regra de i18n do projeto, e difíceis de
ver porque "Workspace" se escreve igual nas duas línguas. Passaram a chaves,
traduzidas nas nove.

## O cabeçalho que engordava 21px sempre que se abria um painel

Com a Caixa de entrada aberta a conversa fica com 788px. As bases do título
(12rem = 192), da busca (22rem = 352) e das ações (245) somavam **789** — as
ações caíam para uma segunda linha **por 1px**, e a barra passava de 76px
para 97px.

A primeira tentativa foi baixar a base do título. Medida na tela: o nome do
canal espremeu-se a 135px e o **"4 membros" partiu em duas linhas**. Pior do
que o problema. Desfeita.

Quem tem de ceder é a caixa de busca, que a 18rem continua a caber um termo
inteiro. Medido depois: 76px, uma linha, título 199px, busca 288px, ações
245px, "4 membros" inteiro.

É o mesmo tipo de armadilha do `display: contents` deste ficheiro: o host
`vc-shell-search` mede 0x0, e por isso uma soma das larguras dos filhos
diretos do cabeçalho dava 637px — dentro dos 788 — enquanto o conteúdo real,
contado através do host, eram 989.

## Filtros de painel: três selects, três larguras

Em "Decisões e ações": 123px, 139px e 138px — cada select do tamanho do seu
rótulo mais comprido, num `flex-wrap`, com o terceiro a quebrar para a linha
de baixo com uma largura que não batia com nenhuma das de cima.

Numa grelha de colunas iguais (`repeat(auto-fit, minmax(7.5rem, 1fr))`) eles
alinham e a fila enche. Medido depois: 166px cada, em duas colunas de 165,5.
O mesmo valia para o painel de tarefas.

## O limite de linhas, que eu nunca tinha rodado

O CI apanhou o que a minha verificação não apanhava: eu rodava a suíte do
Angular e o build, e nunca os testes de arquitetura .NET. **Onze ficheiros**
tinham passado do limite do B-183 (400 linhas por componente web, com tetos
herdados que não podem crescer) — todos por causa deste trabalho.

Sete resolveram-se tirando o CSS de dentro do `styles:` para um `.scss` ao
lado, que é o padrão que o projeto já usa e que o teste não conta. O estilo
não desapareceu: mudou para a casa certa.

Os outros quatro já usavam ficheiros externos, e o inchaço era TypeScript:

- **shell-search.ts** (534): ao extrair a busca do shell eu tinha levado
  cópias de `applyPushDeepLink` e `jumpToPushTarget` que **nunca eram
  chamadas** — quem as chama é o `shell.page.ts`, com as suas próprias. Código
  morto meu. O resto foi para `shell-search-hits.ts`: as funções que recebem
  dados e devolvem dados, a navegação por teclado do painel, e a tradução da
  consulta escrita em parâmetros da API.
- **admin-settings.page.ts** (567): `onSettingsSubmit` tinha 152 linhas, das
  quais ~125 eram ler cada campo do formulário e montar o pedido. Foram para
  `admin-settings-form.ts`, onde se podem testar sem montar a tela do admin.
- **composer.ts** (445): a memória da régua de formatação, a lista do menu de
  mais ações e o despacho de teclas dos menus não são do composer. Foram para
  `composer-more.ts`.
- **compliance.page.ts** (549): template e estilo inline, extraídos.

E o teste trouxe o reverso: o `shell.page.html` **encolheu de 600 para 303
linhas** com a saída da busca, da conversa privada e do perfil, e o teste
exigiu que saísse da lista de exceções — já cabe no limite de toda a gente.
Aproveitei para **baixar** os outros tetos ao que os ficheiros medem hoje
(shell.page.ts de 1054 para 698, timeline de 863 para 692, sidebar-nav de 893
para 764, admin-settings.page.html de 992 para 714). Tetos que não sobem
devem descer quando o ficheiro desce.

Um efeito colateral: seis specs liam o CSS de dentro do `.ts`. O `leia()` do
`camadas-e-foco.spec.ts` passou a juntar o `.scss` ao lado quando existe. E ao
fazê-lo acrescentei I/O a uma suíte que já roçava os 5 s de limite — dois
testes passaram a falhar uma corrida sim, outra não. As três varreduras da
árvore e as 78 leituras avulsas passaram a sair de **uma varredura só**: três
corridas seguidas limpas.

## "Botão de salvar no admin tá super estranho"

Era isto: o rodapé de ações das Configurações é `position: sticky` com fundo
a 92% e `backdrop-filter: blur(6px)` — e **ancorado em `bottom: 0`**. Quem
rola naquela página (`main.admin-shell__content`) tem 16px de padding em
baixo, e o sticky parava nesses 16px.

Resultado medido: a barra acabava em y=873 numa janela de 889. Nos 16px que
sobravam passava conteúdo **nítido**, fora do blur. O botão lia-se como um
cartão solto com coisas a escapar debaixo dele.

Ancorada em `bottom: calc(var(--vc-space-4) * -1)`, a barra sela o fundo
(0px de sobra; o último pixel da janela é o rodapé). E ganhou o
`padding-bottom` que não tinha: antes eram 16px de folga por cima do botão e
**zero** por baixo.

## O E2E vermelho, e os quatro defeitos que ele guardava

O CI ficou vermelho em onze specs do Playwright. O log do job não ajudava: ele
foi **cancelado aos 35 minutos**, antes de o Playwright imprimir os erros e
antes de carregar o relatório. Montei a suíte num container contra a stack
local — e aí apanhei uma armadilha minha: a app abria em `http://web/`, que
não é contexto seguro, `crypto.randomUUID` não existe e o Angular rebentava no
arranque, deixando a página em branco. Uma ponte TCP dentro do container
(`localhost:4200` → `web:80`) repôs as condições do CI.

Com erros a sério à frente, os onze separaram-se em dois montes.

### Quatro eram defeitos de produto

**O botão que não fazia nada.** Com os Detalhes do canal abertos, clicar em
Conhecimento, Tarefas ou Formulários na barra lateral não mudava nada. A
terceira coluna escolhe o painel por uma cadeia de `@else if` que põe os
Detalhes primeiro; e os Detalhes vivem num `signal` do shell, não num store,
por isso os dez métodos do `nav-shortcuts` — cada um a fechar os outros nove à
mão — esqueciam-se sempre deste. Pior: a regra que lá estava mandava **fechar
o Conhecimento** sempre que houvesse "outro aberto", o contrário do que a
pessoa acabara de pedir. O `shell-context` é o único sítio que vê o signal e
os stores todos; é lá que agora o último pedido ganha a coluna.

**O painel que engolia o telefone.** Ao estreitar a janela, a barra lateral
colapsava e o painel de contexto não: a 320px ele fica com a largura toda e
por cima do véu da barra lateral. Abria-se o menu e o que aparecia eram os
Detalhes do canal, com a conversa escondida atrás. Agora entrar em estreito
fecha os painéis de contexto.

**A caixa de verificação de 1×1 pixel.** O `vc-checkbox` escondia o `<input>`
num quadrado de 1px com `clip-path: inset(50%)` — o truque clássico de
*visually hidden*. Ele recebia o clique pelo label, mas o ponteiro nunca lhe
acertava: no centro desse 1px está o próprio label. Quem aponta mal ficava de
fora, e qualquer ferramenta que clique no controlo real também. Agora o input
cobre o rótulo inteiro, que já era a área de clique, e some-se com `opacity`
em vez de `clip`. Medido depois: as 29 caixas das Configurações continuam 29,
16 marcadas, caixa visual de 18×18 e o visto intacto — e o clique no centro
atinge o próprio input.

**Dois nomes para a mesma secção.** A secção da barra lateral dizia
"Conversas" a quem olha e "Canais" a quem ouve a página.

E um que não chegou a sair daqui: um comentário `/* … */` que escrevi **dentro
de um template** do Angular. Ali aquilo não é comentário, é texto — e saiu
impresso por cima da conversa e dentro do painel de detalhes. Só o vi porque
tirei a captura. `comentario-nao-e-conteudo.spec.ts` lê o que está entre a
crase de abertura e a de fecho do `template:` e recusa qualquer linha que
comece por `/*` ou `//`; num `.ts`, a mesma linha logo depois da crase é um
comentário normal, e a diferença é só o lado da crase.

### Sete eram testes que ficaram para trás

Decisões de desenho desta branch que os specs ainda não conheciam: a lista de
pessoas deixou de se despejar na barra lateral e vem quando se pede (filtro ou
botão de compor); agendar e listar agendados mudaram para o menu de mais
ações; o próprio perfil passou a morar no menu da conta; os chips de quem já
foi escolhido saíram de dentro do seletor de grupo para um bloco próprio; num
telefone a caixa de busca encolhe a zero e quem a abre é a lupa; a bolha de
uma mensagem longa mede ~624px e não >640 porque a conversa divide os 1280
com a terceira coluna; e o rótulo "Recentes" só aparece quando há mais de um
espaço.

Um décimo-segundo caso não era nem uma coisa nem outra: `timeline-anchor`
falhava por **dados**, não por código. Mensagens que eu próprio enviei a
investigar ficaram por ler, e a timeline ancorou no divisor de não lidas em
vez do fundo — que é o comportamento certo. Verificado à mão: ao abrir um
canal faltam 0px para o fundo, e ao enviar fica 132px atrás durante ~1s antes
de assentar em 0.

## O defeito que estava atrás dos cinco testes de duas sessões

Cinco specs falhavam a dizer a mesma coisa, da forma mais inútil possível: *bob
não vê o que alice escreveu*. `two-sessions-chat`, `realtime-events`,
`reply-citing`, `timeline-history-scroll` e `timeline-toolbar-layout`. Nenhum
deles toca o código que eu mudei, e o sintoma — a segunda sessão não recebe —
fica a uma distância enorme da causa.

A causa estava no log da API, repetida 568 vezes: `Outbox payload missing
tenantId`. E na base:

| tipo | presas | tentativas |
|---|---|---|
| MessageCreatedEvent | 32 | **0** |
| incident.declared | 4 | **10.119** |
| incident.transitioned | 4 | 10.118 |
| incident.resolved | 4 | 10.117 |
| form.published | 3 | 7.145 |
| form.submitted | 3 | 7.144 |

Trinta e duas mensagens por entregar com **zero** tentativas, atrás de vinte e
cinco que já tinham tentado dez mil vezes cada. O processador reivindica assim:

```sql
SELECT "Id" FROM building_blocks.outbox_messages
WHERE "ProcessedAt" IS NULL
ORDER BY "OccurredAt"
LIMIT 20
FOR UPDATE SKIP LOCKED
```

Vinte linhas por ciclo, da mais antiga para a mais nova, e **nada limitava as
tentativas**. Um punhado de linhas que falhem sempre ocupa a página inteira
enquanto o processo viver. Tudo o que chega depois fica por entregar, sem um
único erro a apontar para a causa — o log só repete o erro das envenenadas.

Os eventos `incident.*` e `form.*` não trazem `tenantId` nem `channelId` no
payload, porque os seus ouvintes são outros. O caminho de fan-out por canal
exige os dois e rebenta. E o mais revelador: o código já tinha este comentário,
três linhas acima de onde rebenta:

> Bot catalog events have no channel. Leaving them pending fills the outbox
> page and hides later message triggers.

Alguém já tinha passado por isto e arranjou-o — com uma lista de nomes. A lista
ficou atrás duas vezes: primeiro os eventos de bot, agora os de incidente e de
formulário. Por isso a correção não acrescenta o vigésimo-primeiro nome: quem
não traz `channelId` não tem para onde ser emitido por aqui, e é marcado como
processado. Os eventos de mensagem continuam a exigir os dois campos — ali, um
payload incompleto é um defeito que tem mesmo de gritar.

E um teto de vinte tentativas na reivindicação, para que nenhuma linha volte a
calar a fila: passado o teto ela sai da página, fica pendente com o erro
gravado, e deixa passar quem vem atrás.

Depois de reconstruir a API: os 32 `MessageCreatedEvent` saíram todos, e os
dez testes que corri a seguir deram **9 passed**.

## O que a varredura de acessibilidade apanhou

Três coisas, e duas delas só apareceram porque as correções acima passaram a
abrir o painel de membros por omissão — o axe nunca as tinha visto.

**`aria-prohibited-attr`, 24 nós.** O anel de presença de quem está offline era
um `<span>` com `aria-label="Offline"`, e um `aria-label` num span sem `role`
é proibido. A assimetria contava a história: no grupo de cima, o estado é texto
visível com um ponto `aria-hidden` ao lado; em baixo, era só o anel com um
rótulo invisível. O cabeçalho do grupo já diz "OFFLINE · 3" a quem ouve a
página, por isso o anel passou a decorativo.

**`nested-interactive`.** O botão de mais ações do composer levava o
`cdkMenuTriggerFor` no host de um `<vc-icon-button>`, e a diretiva do CDK põe
`role="button"` e `tabindex` onde está — um botão dentro de outro. Os outros
três menus do projeto já usam um `<button>` nativo; este passou a usar também.

**`color-contrast`, 14 nós.** O item ativo do menu do admin pintava a cor da
marca sobre 14% da própria marca: 4.22 no tema escuro, abaixo dos 4.5. Nenhum
token servia nos dois temas — `--vc-brand` falha no escuro, `--vc-brand-ink`
falha no claro (4.46 sobre o surface real). `--vc-brand-hover` é a mesma cor um
passo mais afastada do fundo em cada tema: **9.28** no claro, **8.21** no
escuro.

E um quarto, que foi culpa minha e da correção que o utilizador pediu. "Deixe
um só na borda do quadrado inteiro" levou-me a tirar o `outline` do campo com
`!important` e a desenhar o anel na moldura, com `box-shadow`. Em alto
contraste o sistema deita fora `box-shadow` e as cores que não são da sua
paleta: o anel da moldura simplesmente não existe, e o do campo eu já tinha
tirado. Quem liga o alto contraste escrevia sem ver onde estava o foco. O
desenho novo fica; dentro de `@media (forced-colors: active)` o anel volta ao
campo, com `Highlight`, que é a cor que o sistema reserva para isto.

## A tela que devia mostrar a marca, e não mostrava nenhuma

"Está bem bobo, estranho, infantil." Medido em `/admin/branding`, antes de tocar
em nada:

| O que | Antes |
| --- | --- |
| Títulos | `<h1>Marca</h1>` do shell **e** `<h2>Marca</h2>` logo abaixo |
| Campo do hex | **69px** de largura para um valor que precisa de **96px** |
| O que se lia nos campos | `#3FA(` e `#4FB/` |
| Imagens na página | **0** |

A pré-visualização era o nome do produto escrito na cor da marca, com a legenda
"É assim que a marca aparece para a equipe" — que era exatamente o que ela não
mostrava. E as três molduras diziam "Usando o padrão" sem mostrar padrão
nenhum: três retângulos cinzentos. Quem quisesse ver o que ia substituir tinha
de carregar um ficheiro primeiro, que é a ordem ao contrário.

Agora a pré-visualização é o produto em miniatura, uma vez por tema claro e uma
por escuro — que é para o que servem os dois logos da secção de baixo. As duas
cores caem nas formas onde caem de verdade: a marca pinta o item ativo da
barra, o destaque pinta o ponto de estado. Sem texto de mentira — as linhas de
conversa são barras cinzentas, e por isso não entrou uma única chave de i18n
nova. Verificado a clicar: escrever "Acme Corp" e `#E2574C` muda o nome nas
duas miniaturas, pinta a barra ativa de vermelho, deixa o ponto no destaque, e
os dois logos carregam (`naturalWidth > 0`).

As molduras mostram o logo padrão de verdade, os ficheiros de
`apps/web/public/assets/images/logo/` que o resto do produto já desenha. Entram
esbatidos a 45%, para se lerem como "isto ainda não é teu". A moldura passou de
`block-size: 6rem` a `min-block-size`: medido, o conteúdo pedia 123px numa de
96, e a legenda saía 2px para fora.

O hex corrige-se onde nasce. O `.vc-color__hex` tinha `min-inline-size: 0` — o
truque normal para deixar um filho de flex encolher, só que este campo mostra
um hex, e encolher abaixo de um hex é não mostrar nada de útil. Seis rem são os
96px que `#3FA8B0` pede com o padding e a borda. E a grelha da página dá-lhe
esse espaço: o nome é texto livre e leva a linha inteira, as duas cores
partilham a de baixo. Medido depois: **194px** de campo para 96 de conteúdo.

## "Sem grupo", um cabeçalho a nomear uma ausência

No seletor de nova conversa, as pessoas vinham debaixo de dois títulos:
"Membros" e, logo por baixo, "Sem grupo". O segundo nomeia a falta de uma coisa
— grupos pessoais — que quem abre o seletor nem sabe que existe; e no caso por
omissão, sem grupo nenhum criado, era o único cabeçalho que havia, a baptizar a
lista inteira pelo que lhe falta.

O projeto já tinha resolvido isto um nível acima: os canais sem espaço mostram
"Outros" (`displaySpaceName`), e `showSpaceLabels` só desenha rótulos de espaço
quando há mais do que um por onde escolher. As pessoas passam a seguir a mesma
regra, com o mesmo nome. Sem grupo nomeado, não há cabeçalho — "Membros" já diz
o que a lista é. Com grupos, cada um leva o seu, e o resto é "Outros".

A chave `contacts.ungrouped` saiu de `strings.ts` e dos nove catálogos;
`check-i18n` confirma a paridade (2188 ids, 9 catálogos completos).

## O foco que ia para o botão de fechar

Abrir "Encaminhar mensagem" punha o foco no `×` do cabeçalho, não no campo de
busca. O `cdkFocusInitial` já lá estava, no `<vc-input>` — e não servia de
nada: um `<vc-input>` não é um campo, é um elemento à volta de um, e chamar
`focus()` nele não move foco nenhum. O CDK dizia-o em cada corrida da suíte,
`Element matching '[cdkFocusInitial]' is not focusable`, no stderr, e seguia em
frente. O trap caía então no primeiro focável que encontrasse, que ali é o
botão de fechar, porque está no cabeçalho, antes do campo.

A paleta de comandos funcionava — por acaso. Lá o `×` vem **depois** do campo,
e por isso o primeiro focável já era o certo.

A primeira correção que escrevi estava errada, e só o vi porque fui abrir o
diálogo de verdade. Dei ao host `tabindex="-1"` e um ouvinte de `focus` que
passava o foco adiante: o `cdkFocusInitial` deixava de avisar, mas o foco
parava no `<vc-input>` — e quem abrisse o diálogo continuava sem poder
escrever, agora com o foco num elemento mudo em vez de no botão de fechar.
Troca de um defeito por outro.

Pior: o jsdom dizia que funcionava. Ali o `focus()` do teste dispara o evento
que aciona o reencaminhamento; no navegador, com a janela do painel sem foco,
os eventos de foco não disparam de todo — um `<div tabindex="-1">` qualquer
mostra o mesmo.

A correção não devia depender de evento nenhum. O CDK procura
`[cdkFocusInitial]` com um `querySelector` dentro do trap: basta que o atributo
esteja no elemento certo. O `vc-input` passa a aceitar `[focusInitial]="true"`
e põe o marcador no `<input>` de dentro — o campo verdadeiro, que aceita foco
por si. Sem `tabindex` no host, sem ouvinte, sem truque.

O teste que havia dava-se por satisfeito com o foco em qualquer sítio dentro do
diálogo — e por isso passava com ele no botão de fechar. Escrevi um que o
substituísse, repus a regressão para o ver falhar, e ele passou na mesma: não
valia nada, e foi fora. Os que ficam não tentam simular foco, que é
precisamente onde o jsdom mente; verificam que o marcador cai no campo e não no
elemento à volta dele.

Medido no navegador, com o web reconstruído: abrir "Encaminhar" põe o foco no
`<input type="search" class="vc-field__control">`, escrever "geral" sem tocar
no rato filtra para `#geral`. E o aviso que o CDK ainda dá na suíte mudou de
alvo — era `HTMLElement`, o host, e é agora `HTMLInputElement`, um campo a
sério que o jsdom só não considera visível por não ter layout.

E um à parte, apanhado pela mesma corrida: `design-system.spec.ts` guarda a
regra de não haver cores escritas à mão nos componentes, e reprovou o
`color-input.ts` — por causa de um `#3FA8B0` que eu tinha escrito no
*comentário* da correção acima. O teste não distingue comentário de código, e
faz bem: o próximo a copiar aquela linha copia um hex. O comentário diz agora o
mesmo sem escrever nenhum.

## As telas de bots: o que ficou por fazer

Servidores MCP e Guardrails de bots, clicadas e medidas em 1280 e em 375 px no PR
do B-160. O que impedia de usar foi corrigido lá. Isto é o que sobrou, do que mais
pesa para o que menos pesa:

| # | onde | o que acontece |
| --- | --- | --- |
| BT1 | MCP | Uma tool nunca classificada nasce em **Leitura** no seletor. Aprovar sem olhar libera a execução sem passar por uma pessoa. |
| BT2 | MCP | **Conceder ao bot** não confirma, e a tela não mostra quem já tem acesso a cada tool, nem deixa tirar. |
| BT3 | MCP | Bot e Canal pedem o **id** digitado. Os nomes existem nas duas telas vizinhas. |
| BT4 | Guardrails | No telefone, **Aprovar** e **Recusar** ficam 866 px para a direita, dentro de uma tabela que rola de lado numa caixa de 315. |
| BT5 | Guardrails | Trocar de escopo joga fora a edição sem avisar. |
| BT6 | Guardrails | Interromper e restaurar agem no primeiro clique, sem confirmação. |
| BT7 | Guardrails | As versões só têm número. A API já devolve a data (`publishedAt`); o autor está no banco e não vem. |
| BT8 | Guardrails | Um pedido que vence com a tela aberta continua a oferecer Aprovar. O servidor recusa e a tela explica, mas só depois do clique. |
| BT9 | MCP | O estado do servidor aparece como verbo: "Ativar" e "Desativar" onde devia ler-se "Ativo" e "Desativado". |
| BT10 | MCP | Os argumentos são um campo só para todas as tools: o que se escreve em uma aparece nas outras. |
| BT11 | as duas | Os campos de número não pedem o teclado numérico no telefone, e nos formulários com blocos (também em Skills de bots) o título salta de `h1` para `h3`. |
