# Design System — VibeChat

## Direção visual

**Expressivo com marca.** A cor da marca ocupa superfícies, não só botões; o display
é expressivo; a profundidade vem de elevação e de um gradiente discreto; o motion é
intencional, em dois ou três pontos, nunca ambiente.

VibeChat **não** deve parecer Slack, Discord ou WhatsApp.

### A cor vem do logo

`#08454D` é a cor exata do símbolo em `logo.png` — o tom dominante dos pixels, não uma
aproximação. Toda a paleta sai dela: um teal profundo, frio, com os neutros na mesma
temperatura.

Isso corrige o defeito da paleta anterior, que misturava uma escala quente (os `stone-*`
do Tailwind, que puxam para o marrom) sobre superfícies frias. A mistura não aparece num
token isolado; aparece na tela inteira, como uma sujeira que ninguém sabe nomear.

### Brand test

Se remover a navegação e o primeiro viewport puder pertencer a outro produto genérico de
chat, a marca está fraca. A marca aparece por `--vc-surface-brand` nas superfícies e pelo
símbolo; **o wordmark não entra no app** — quem está logado já sabe em que produto está.
O wordmark pertence à entrada, ao e-mail e à página pública.

---

## Tipografia

| Papel | Família | Uso |
|-------|---------|-----|
| Display / Brand | **Sora** | Wordmark, títulos de seção, empty states |
| UI / Corpo | **IBM Plex Sans** | Mensagens, navegação, formulários, densidades |
| Mono | **IBM Plex Mono** | Código, IDs técnicos em admin |

Evitar: Inter, Roboto, Arial, system-ui como face principal.

---

## Tokens CSS

### Fonte única

`apps/web/src/styles/_tokens.scss`. **Esta página não repete os valores**: a cópia que
existia aqui divergiu do código sem que ninguém percebesse, que é exatamente o que uma
segunda fonte de verdade faz.

Os temas trocam por `data-theme="light|dark"` no `html`. Um bloco que precise ser escuro
sob um tema claro — o hero do login é o caso — pede a paleta escura com
`data-surface="dark"` em vez de redeclarar cores.

### Paleta

| Token | Claro | Escuro | Papel |
|-------|-------|--------|-------|
| `--vc-surface` | `#F4F7F7` | `#06181B` | Leito da página e da timeline |
| `--vc-surface-elevated` | `#FFFFFF` | `#0F2A30` | Painéis e cartões |
| `--vc-surface-sunken` | `#E9EFF0` | `#041214` | Fundo de controle, barra inferior |
| `--vc-surface-brand` | `#08454D` | `#08454D` | Topo da rail; igual nos dois temas, por design |
| `--vc-ink` | `#0B2A2E` | `#E4EFEF` | Texto principal |
| `--vc-ink-muted` | `#4C6A6E` | `#9CB5B8` | Texto secundário |
| `--vc-ink-subtle` | `#5E797C` | `#7E999C` | Piso do legível (4,66:1) |
| `--vc-brand` | `#08454D` | `#3FA8B0` | Marca |
| `--vc-accent` | `#0A6C78` | `#4FBAC2` | Ação, seleção, links |
| `--vc-accent-quiet` | `#DCEDEF` | `#10343B` | Fundo de item selecionado e de chip |
| `--vc-border` | `#D7E2E3` | `#17353B` | Divisão decorativa |
| `--vc-border-control` | `#768F92` | `#527B84` | Borda de controle (≥3:1, WCAG 1.4.11) |
| `--vc-msg-mine` | `#D9EBED` | `#174C56` | Bolha própria |
| `--vc-msg-theirs` | `#FFFFFF` | `#143840` | Bolha dos outros |
| `--vc-msg-mine-muted` | `#4C6A6E` | `#C5D9DB` | Texto secundário **dentro** da bolha |

`--vc-msg-mine-muted` não é o muted da página: ele assenta numa superfície colorida e
precisa passar 4,5:1 também sobre cada bolha de acento personalizado.

### Escala de espaçamento

O número do token **é** o múltiplo de 4px: `--vc-space-6` são 24px. Um token cujo nome e
valor discordam transforma todo uso dele em adivinhação. Degraus: 1, 2, 3, 4, 6, 8, 12.

Todo valor de espaçamento é um degrau. Um `7px` ou um `10px` num arquivo é sempre um
descuido, e é o tipo de coisa que ninguém sabe nomear ao olhar, só sente.

### Regras que o sistema impõe

- **O acento não contorna.** Seleção é barra de 3px em `--vc-accent` à esquerda mais
  fundo `--vc-accent-quiet`. Contorno saturado em volta de um chip ou de uma linha grita
  sem hierarquizar.
- **Textura de fundo é textura.** A marca d'água é o símbolo **uma vez**, grande
  (260–320px), a no máximo 3% de opacidade, ancorado num canto por onde o texto não passa.
  Nunca um motivo repetido: ladrilhado a 26px o símbolo vira uma grade de anéis
  perfeitamente legível por mais que a opacidade caia.
- **Um gradiente por tela.** Radial, da marca, largo, ancorado fora do canto, atrás de tudo.
- **A navegação não compete com o conteúdo.** Ferramentas são linhas de uma altura, sem
  subtítulo e sem cartão.
- **A sua mensagem fica do outro lado.** A mensagem de quem está lendo encosta à direita,
  com avatar, nome, hora, anexo e reações espelhados. A cor acompanha de leve. O lado só
  se lê se houver recuo do lado oposto: a coluna tem teto (660px no desktop, ~75% no
  celular), e é a faixa vazia à esquerda que comunica.
- **A faixa de digitação pertence ao composer**, não à conversa: `space-3` acima,
  `space-2` até o composer. Ela não rola com as mensagens.
- **O separador de dia só aparece quando há dois dias** na tela.
- **O contador não cobre o ícone.** 16×16 no canto superior direito, com anel de 2px na
  cor da superfície atrás. Com ícone de 20px o limite é dois dígitos; a partir de três, `9+`.
- **Densidade é um contrato.** `space-3` entre mensagens do mesmo autor, `space-5` entre
  autores diferentes. Espaçamento uniforme vira lista indistinta.

### O que trava essas regras

`apps/web/src/design-system.spec.ts`:

1. nenhum literal de cor em componente — só na declaração de um token, mais quatro
   exceções com motivo escrito;
2. toda `var(--vc-*)` usada existe — uma que não existe derruba a declaração inteira e
   não pinta nada (era o caso de `--vc-bg`, `--vc-line` e `--vc-radius-pill`);
3. a escala de espaçamento em degraus de 4px, com nome e valor de acordo;
4. `[data-surface="dark"]` continua partilhando o bloco do tema escuro.

### Telas de referência

Desenhadas e medidas em Claude Design — conversa (claro e escuro), thread, entrada,
administração e celular, mais o próprio sistema com o raciocínio de cada regra:

- Telas: <https://claude.ai/artifact/CpKLeBTtxFc34qoPqWmEi6>
- Design system: <https://claude.ai/artifact/SKaxWBo2wXcE7VqyiPQq2E>

### Densidade

Suportar **comfortable** e **compact** via `data-density="comfortable|compact"` no `html`
(persistido em `localStorage` como `vc.density`). O default é `comfortable`.

A densidade **não** altera a escala global `--vc-space-*`; só tokens da
superfície do chat (sidebar rows, timeline, bolhas, composer).

```css
:root,
html[data-density="comfortable"] {
  --vc-density-row: 2.75rem;
  --vc-space-row: 0.55rem;
  --vc-timeline-pad: var(--vc-space-4);
  --vc-timeline-gap: var(--vc-space-3);
  --vc-msg-pad-block: 0.65rem;
  --vc-msg-pad-inline: 0.85rem;
  --vc-msg-gap: 0.7rem;
  --vc-msg-avatar: 2.125rem;
  --vc-composer-pad: var(--vc-space-3);
}

html[data-density="compact"] {
  --vc-density-row: 2rem;
  --vc-space-row: 0.35rem;
  --vc-timeline-pad: var(--vc-space-2);
  --vc-timeline-gap: 0.4rem;
  --vc-msg-pad-block: 0.4rem;
  --vc-msg-pad-inline: 0.6rem;
  --vc-msg-gap: 0.45rem;
  --vc-msg-avatar: 1.75rem;
  --vc-composer-pad: var(--vc-space-2);
}
```

| Token | Uso |
|-------|-----|
| `--vc-density-row` | Altura mínima de linhas da sidebar (channels/membros) |
| `--vc-space-row` | Gap interno do channel-item |
| `--vc-timeline-pad` / `--vc-timeline-gap` | Padding e gap da timeline |
| `--vc-msg-pad-block` / `--vc-msg-pad-inline` | Padding da bolha |
| `--vc-msg-gap` / `--vc-msg-avatar` | Gap avatar↔coluna e tamanho do slot |
| `--vc-composer-pad` | Padding externo do composer |

### Evitar (vieses comuns de UI gerada)

- Roxo / indigo como marca
- Fundo cream `#F4F1EA` + serif terracotta
- Layout “broadsheet” com filetes densos
- Glow neon, multi-shadow, emoji como ícones de produto
- Cards no hero; cards só quando forem container de interação

---

## Layout do shell (produto)

Primeira viewport do app autenticado = **uma composição**:

1. Seletor de espaço (topo da rail, em `--vc-surface-brand`)
2. Lista de spaces/channels (navegação)
3. Painel de conversa (headline = nome do channel)
4. Composer

Não transformar o shell em dashboard com stats, strips e callouts.

### Topo da rail

Quadrado de 2rem com o logo do tenant ou a inicial, nome do espaço e, em segunda
linha, quem está por perto (`%online% de %total% online`) ou — quando há mais de
um workspace — o workspace ativo, com chevron. O `<select>`
nativo continua sendo o controle real, transparente sobre o bloco: mantém foco,
teclado e o nome para leitor de tela; o bloco é só o que o olho lê.

O bloco tem `--vc-topbar` (4,75rem), igual ao cabeçalho de canal ao lado, com uma
borda invisível na cor do fundo para compensar a borda do cabeçalho. As duas
barras formam uma linha só, e 4px de diferença se enxergam. A altura é a que o
cabeçalho precisa para o nome do canal sobre a contagem de membros; o bloco de
marca acompanha, em vez de espremer o título.

O cabeçalho do canal traz o nome em `--vc-font-display`, 20px: é a manchete da
página, não mais um rótulo.

Ao lado do filtro fica o **iniciar conversa** — a ação primária da rail, e não
um botão enterrado no fim da seção de membros. Ele só aparece quando há alguém
para escolher.

Carrega `data-surface="dark"`: o preenchimento de marca é escuro nos dois temas,
então a tinta precisa ser a do tema escuro mesmo sob `data-theme="light"`.

### Ordem da rail

Marca, filtro, **conversas**, **ferramentas**, rodapé. As conversas vêm antes:
são o conteúdo do espaço, e navegação secundária não as empurra para fora da
primeira vista. As ferramentas ganham o rótulo `Ferramentas` (`ui.navTools`)
para lerem como seção, e não como mais canais.

### Painel de contexto

As telas mostram o canal **com o painel aberto** — ele é a terceira coluna da
composição, não um extra. Em tela larga (≥1280px) ele abre sozinho; quem fechar
não o vê abrir de novo (`vc.contextPanel`). Abaixo disso fica fechado até ser
pedido, porque a conversa vem primeiro.

O painel é **Detalhes do canal**, não uma lista de gente. Ele traz, nesta ordem:

1. **Fixados · N** — cada mensagem fixada é um cartão com o trecho (duas linhas)
   e `autor · dia mês`; clicar pula para a mensagem. Os fixados são carregados
   pelo próprio painel, sem depender de alguém ter aberto o painel de fixados.
2. **Online agora · N** — avatar de 28px, nome e o estado à direita.
   `Ausente` conta como por perto: o que separa as duas listas é dar para falar
   com a pessoa agora, não a cor do ponto.
3. **Offline · N** — nome apagado (`--vc-ink-muted`) e um anel vazio no lugar do
   ponto; a ausência de preenchimento diz o estado sem gastar uma palavra por
   linha. Presença desconhecida entra aqui.
4. **Ver todos os N membros**, quando há mais página.

As ações por pessoa (mensagem direta, remover) aparecem no lugar do estado, na
linha apontada ou com foco — a lista é para ler de relance, e dois botões por
pessoa a tornavam ilegível.

### Cabeçalho do canal

Nome do canal, descrição quando há, e à direita as **caras de quem está no
canal** — três avatares sobrepostos e a contagem, no lugar de um número
sozinho. A sobreposição diz "um grupo" num relance; um número não diz.

### Composer

Abre com a mensagem, não com uma barra de ferramentas: formatação, emoji e
anexo ficam na linha de baixo, junto, como desenhado.

A barra abaixo do campo é **só de ícones** — nenhum rótulo em texto, como no
desenho — e tem **três grupos**, não uma fila. Dez ícones de mesmo peso não
diziam o que se usa a toda mensagem e o que quase nunca se usa:

| grupo | o que entra | onde fica |
| --- | --- | --- |
| escrever | negrito, itálico, riscado, código | atrás de `Aa`, numa régua acima do campo |
| juntar à mensagem | anexo, emoji, áudio | sempre visível |
| o resto | enquete, agendar, agendados e lembretes | menu `⋯`, com nome |

Entre o primeiro grupo e o segundo há um divisor (`.composer__divider`).

A régua de formatação abre **acima do campo**, que é onde ela age, e só quando
pedida — em repouso o composer continua abrindo com a mensagem. Ela fica onde a
pessoa a deixou (`vc.composerFormatBar`): quem formata, formata sempre; quem
nunca formata não paga por quatro ícones permanentes. As linhas do grid do
`.composer__shell` seguem a ordem do DOM, sem `grid-row` fixo — com a régua
opcional, um valor fixo a jogava para debaixo do campo.

No menu as ações voltam a ter nome, que um ícone solto na fila não dava.

Sem texto na tela, o nome da ação passa a viver no `label` do `vc-icon-button`
(que vira `aria-label` e tooltip) e o liga/desliga é contado por `aria-pressed`
mais o fundo em `--vc-accent` (`.vc-icon-btn--on`), já que não há mais troca de
texto para anunciá-lo. Todo botão da barra que alterna um estado usa esse par.

### O vazio

São duas coisas, e o app tem as duas. Um painel que ainda não tem nada convida
à primeira ação e merece o bloco inteiro — `vc-empty-state` com `title` e
`description`. Um filtro sem resultado não convida a nada: quem filtrou sabe o
que fez e só precisa saber que ali não tem — `[inline]="true"`, uma linha
discreta onde a lista estaria. Dar o mesmo peso aos dois faz o filtro gritar.

A lista que esvazia enquanto a pessoa olha — ela mudou o filtro, a última tarefa
saiu — se anuncia (`role="status"`); o vazio de entrada não, porque já estava
assim quando o painel abriu.

No admin, 25 páginas dizem isso por `.admin-empty`, que carrega os mesmos
valores do modo discreto.

Uma lista sem itens não entra no DOM: não mostra nada e mesmo assim o leitor de
tela anuncia "lista, 0 itens".

## Camadas

`--vc-z-base` … `--vc-z-skip` valem **entre componentes**: quem sobe a esse
nível passa por cima de outra parte do app, e por isso tem nome — `30` não diz
nada, `--vc-z-overlay` diz onde fica. Um par backdrop/conteúdo é o token e
`calc(… + 1)`.

Ordenar irmãos dentro de um mesmo componente é outra coisa, e continua sendo um
número pequeno (1–9) perto de quem ele cobre: na timeline, a barra de ações da
mensagem fica acima do separador de dia, e isso não sai dali. `design-system.spec.ts`
recusa qualquer `z-index` de 10 para cima que não venha de um token.

## Controles de uma linha

Campo de texto e `select` lado a lado têm de fechar na mesma altura
(`--vc-control-height`, 40px). O campo herdava a entrelinha do corpo, 24px, e
24 + 8 + 8 + duas bordas passavam dos 40: ficava 2px mais alto que o vizinho.
A entrelinha do campo cabe na altura.

## O contrato de um diálogo

Todo diálogo deste app promete o mesmo a quem usa teclado, e
`dialog-contract.spec.ts` recusa o próximo que nascer sem uma destas:

| promessa | como |
| --- | --- |
| o foco entra | `cdkTrapFocus [cdkTrapFocusAutoCapture]="true"` |
| o foco não escapa por trás | o mesmo trap |
| Esc fecha | `(keydown.escape)="$event.stopPropagation(); …"` no próprio diálogo |
| o leitor de tela sabe | `aria-modal="true"` sempre que o foco está preso |
| tem nome | `aria-label` ou `aria-labelledby` |

Esc escuta **no diálogo**, não no documento: com o foco preso dentro, ele
sempre recebe a tecla, e o `stopPropagation` evita fechar junto o que está
atrás. Prender o foco é dizer "só eu existo agora" — por isso `aria-modal`
anda com o trap, nunca sem ele.

## A escala de espaço

Espaçamento vem da escala de 4px — `--vc-space-1` a `--vc-space-12`, onde o
número é a contagem de passos: `--vc-space-6` é 6 × 4px. **Não há meio degrau.**
Um valor de 2px tem de escolher 0 ou 4px; não existe `--vc-space-05`, porque um
token cujo nome e valor discordam faz de cada uso um palpite.

Quem não cabe num degrau não é exceção: é sinal de que a medida foi escolhida a
olho. Havia 335 desses pelo app — 0.35rem aqui, 0.55rem ali, 0.05rem numa badge
— e juntos faziam as bordas não baterem de um componente para o vizinho. Hoje
são zero, e `design-system.spec.ts` recusa o próximo: ele varre todo `.scss` e
`.ts` e falha em qualquer `padding`, `margin`, `gap` ou `inset` em rem fora dos
degraus.

As densidades (`compact`, `comfortable`, `cozy`) também são feitas da escala: o
degrau entre elas é o degrau da escala, não um décimo de rem escolhido à mão.

## O repouso do shell

O que o app mostra sem ninguém pedir é o que ele cobra de quem só quer
conversar. Duas regras saíram daí:

- **Ajuste não é aviso.** Um liga/desliga mora em Configurações, não numa faixa
  fixa no alto da tela. Os dados offline ficavam lá, e com eles ligados o rótulo
  da faixa virava uma ação destrutiva ao alcance de qualquer toque. Na faixa
  ficam só avisos e filas: estado, que passa.
- **A busca recolhe onde a linha é cara.** Abaixo de 960px ela espera numa lupa
  e abre pela lupa ou pelo atalho, com o foco já no campo; acima, continua um
  campo aberto, que se acha sem procurar. Vazia e sem chips, volta a recolher.

## Um painel de cada vez

A terceira coluna desenha **um** painel: `shell-context` escolhe por uma cadeia
de `@else if`. Quem abre um painel tem de fechar os outros, ou o botão parece
morto — o painel abre no estado, mas outro mais acima na cadeia continua na
tela. Era o que acontecia com Configurações enquanto os detalhes do canal
estivessem abertos. Fechar está em `closeContextPanels()`, num lugar só:
**um painel novo entra na cadeia e nessa lista, sempre nas duas.**

## Seções da rail

As telas têm **Conversas** e **Ferramentas**, não cinco blocos. O nome do espaço
só informa quando há escolha de espaço: com um único espaço nomeado, canais e
DMs entram sob `Conversas` (`ui.navConversations`) numa lista só, sem os rótulos
`Geral`, `Outros` e `Recentes`. Com dois ou mais, os nomes voltam — aí a
organização por espaço é real e ajuda.

O diretório de pessoas **não fica aberto**: em repouso a rail é só `Conversas` e
`Ferramentas`, como no desenho. Ele vem quando é pedido — ao escrever no filtro
ou ao clicar em compor, ao lado dele — e aí aparece inteiro, com as seções do
diretório e os controles de nova conversa e novo grupo pessoal.

### Densidade da rail

A navegação lê em **14px**, não nos 16px da página: um nome de canal é um
rótulo para varrer, não texto corrido. A linha confortável tem **34px**
(`--vc-density-row: 2.125rem`) e a compacta 28px; canto de 8px
(`--vc-radius-row`), mais fechado que o de cartão.

Nada na rail tem borda ou fundo em repouso. O canal ativo ganha
`inset 3px 0 0 var(--vc-accent)` — uma aba, não uma linha com um traço ao lado.
Rótulo de seção em `--vc-ink-subtle`, peso 600: orienta, não compete com as
linhas abaixo dele.

### Ferramentas da rail

Uma linha, uma altura, sem subtítulo e sem cartão. O subtítulo que havia em cada
uma (`Vista pessoal`, `Origem na conversa`, …) virou tooltip: a informação continua
disponível sem custar sete linhas de altura na navegação.

Se as ferramentas ocupam mais altura que os canais, a tela está invertida.

### Landing / marketing (se existir)

- Hero full-bleed com atmosfera ocean/charcoal
- Brand hero-level + uma headline + uma frase + CTA
- Sem overlays/badges flutuantes sobre mídia
- Motion: fade/slide do brand, parallax sutil do gradiente, hover do CTA (2–3 motions intencionais)

---

## Componentes (orientação)

| Elemento | Orientação |
|----------|------------|
| Botão primário | Fundo `--vc-brand`, texto claro/escuro conforme contraste |
| Botão ghost | Sem card; border `--vc-border` |
| Lista de channels | Flat; item ativo com barra teal à esquerda |
| Bolha de mensagem | Sem sombra pesada; `--vc-msg-mine/theirs`; radius `--vc-radius-md` |
| Composer | Superfície elevada, não card flutuante com glow |
| Modais | Só para fluxos (criar channel, convidar); CDK overlay |
| Painel de conversa | Coluna flex com `min-height: 0`; **scroll só na timeline**; composer fora do scroller (B-072) |

### UI kit (Wave 7 / B-104 + B-106 / D-15 + D-27 — emenda ADR-002)

**Não usar PrimeNG** nem qualquer lib de UI **comercial**. Kit OSS oficial:

- **spartan/ui** (`@spartan-ng/brain` + estilos Helm copiados/próprios) — MIT,
  headless, CDK
- Tokens `--vc-*` mandam o visual (teal profundo, Sora / IBM Plex Sans); sem skin
  shadcn/Ant Design default na UI final
- Angular CDK para overlays, a11y, drag-drop e lists
- Shell de chat: composição própria em `shared/ui`; spartan onde a primitiva couber
  (ex.: select no `/admin`)
- Tabelas: a primitiva visual do spartan ou HTML semântico pode fornecer a base,
  mas paginação, ordenação e filtros continuam lógica explícita do produto; não
  tratar a primitiva como um data grid completo
- **NG-ZORRO rejeitado** (D-27) — MIT ok, mas visual Ant Design conflita com esta
  identidade
- Histórico: B-073 introduziu PrimeNG no `/admin`; **B-104 Done** (#82) removeu o
  pacote e trocou Table/Select/Tag por spartan, HTML semântico e tokens; **B-106**
  entrega o console admin com nav lateral, toolbars, listagens densas e filtros

---

## Acessibilidade

- Contraste WCAG AA em light e dark
- Focus ring visível (`outline` teal)
- Não depender só de cor para “não lido”
- `prefers-reduced-motion` reduz animações

B-103: skip link traduzido como primeiro foco no shell, landmarks semânticos,
mensagens focáveis para revelar ações e sidebar fechada com `inert`. Overlays
usam `CdkTrapFocus` com captura/devolução de foco; Escape fecha a camada ativa.
O picker move foco real entre emojis pelas setas, mantendo a edição nativa na busca.
Timeline/thread anunciam apenas um resumo de novas mensagens por lote; hidratação,
paginação anterior e ecos repetidos não anunciam o histórico.

Tokens de contraste: `--vc-on-brand` branco no light e `#042f2e` no dark;
`--vc-ink-subtle` dark = `#a8a29e`; metadados em mensagem própria usam
`--vc-msg-mine-muted` (`#57534e` light / `#e7e5e4` dark). Foco usa outline
de 2px com offset, inclusive `forced-colors`. Controles têm mínimo de 24×24px
no desktop e 40×40px abaixo de 960px. Placeholders opacos e estados disabled
legíveis. A escala de espaço, tipo, sombra, z-index e as primitivas de layout
estão em [`docs/design-system.md`](../design-system.md). O gate axe de E2E cobre login,
shell, thread, admin, emoji e encaminhamento nos dois temas, guardando JSON e
screenshots mesmo em CI verde.

## Ícones

Linha única (ex.: Lucide ou similar stroke), peso consistente. Sem mascotes genéricos de chat roxo.

Ícones de **app/PWA/favicon** (marca) estão em `apps/web/public/` — ver seção [Assets de marca](#assets-de-marca).

---

## Assets de marca

Arquivos estáticos servidos pelo Angular a partir de `apps/web/public/` (glob `**/*` no `angular.json`). Preferir URLs absolutas a partir da raiz do site (`/assets/...`, `/icons/...`).

**Fonte da verdade para agentes:** reutilizar estes arquivos; não inventar logo, favicon ou fundo genérico.

### Layout

| Caminho | Conteúdo |
|---------|----------|
| `apps/web/public/favicon.ico` | Favicon raiz (ligado em `index.html`) |
| `apps/web/public/icons/` | Ícones PWA/manifest + favicons PNG/WebP usados pelo app |
| `apps/web/public/manifest.webmanifest` | Manifest PWA (referências em `icons/icon-*x*.png`) |
| `apps/web/public/assets/audios/` | Sons de notificação de mensagem |
| `apps/web/public/assets/background/` | Fundos light/dark (shell e área de chat) |
| `apps/web/public/assets/images/` | Logos e placeholder de avatar |
| `apps/web/public/assets/icons/` | Pack completo (android, ios, pwa, windows11, favicons, webp) — uso futuro / plataformas |

### URLs úteis

| Uso | URL |
|-----|-----|
| Logo padrão | `/assets/images/logo/logo.png` |
| Logo claro / escuro | `/assets/images/logo/logo-white.png`, `logo-black.png` |
| Logo vertical | `/assets/images/logo/logo-vertical.png`, `logo-white-vertical.png`, `logo-black-vertical.png` |
| Logo mobile | `/assets/images/logo/logo-mobile.png`, `logo-mobile-black.png`, `logo-moblie-white.png` *(typo no filename preservado)* |
| Avatar placeholder | `/assets/images/user-ph.png` |
| Fundo app light/dark | `/assets/background/light.webp`, `/assets/background/dark.webp` |
| Fundo chat ilustrado | `/assets/background/light_chat.webp`, `/assets/background/dark_chat.webp` — **não é mais o padrão** (ver abaixo) |
| Wallpapers pessoais (B-185) | `/assets/background/wallpapers/{tide,mist,ember,slate}-{light,dark}.svg` — catálogo fechado, escolha do usuário |

**O padrão da conversa não é mais um fundo ilustrado.** Os `*_chat.webp` são um
motivo repetido de desenhos, aplicados com `background-size: cover` sob um véu de
apenas 28% — ou seja, visíveis a ~72% atrás do texto. Dominavam a tela e disputavam
com as mensagens.

O padrão agora é a marca d'água de `.shell__conversation::after`: o símbolo uma vez,
20rem, a 3% (4% no claro, onde é o símbolo escuro), ancorado no canto superior direito.
Escolher um wallpaper em B-185 substitui a marca d'água — a textura é uma só.
| Som mensagem | `/assets/audios/msg_n1.mp3` … `msg_n4.mp3` |
| Favicon / apple | `/favicon.ico`, `/icons/favicon-32x32.png`, `/icons/apple-touch-icon.png` |
| Ícones PWA | `/icons/icon-72x72.png` … `/icons/icon-512x512.png` (+ variantes `.webp`) |

### Regras de uso

- Wordmark/logo: preferir PNGs em `assets/images/logo/`; casar variante light/dark com `data-theme`.
- Fundo do shell/chat: usar `background/*` em vez de inventar gradiente genérico que fuja dos tokens (atmosfera CSS `--vc-bg-atmosphere` continua válida para superfícies sem imagem).
- Notificação sonora: só um dos `msg_n*.mp3`; respeitar mute do usuário / `prefers-reduced-motion` não cobre áudio — oferecer preferência quando implementar.
- Pack `assets/icons/{android,ios,windows11}/`: não é obrigatório no hot path web; existe para PWA/store/instalação.
- Domínios oficiais e registro legal de marca seguem D-02; estes arquivos são a identidade visual técnica do produto no repositório.

## Entrega para o time frontend

1. Publicar tokens em `apps/web/src/styles/tokens.css`
2. Tema default: light; respeitar `prefers-color-scheme` + toggle
3. Fontes self-hosted preferível em ambientes air-gapped
4. Storybook opcional na fase 2; na fase 1, página `/dev/ui` interna basta
5. Assets de marca: catalogados acima; reutilizar antes de adicionar novos binários
