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
| B3 | Cada elemento focado mostrava **dois anéis ao mesmo tempo**: o `outline` global, com `!important` e por isso impossível de desligar, e um halo `--vc-focus-ring` por cima, de outra cor. | corrigido |

## Layout

| # | o que acontece | estado |
| --- | --- | --- |
| L1 | O rodapé do menu lateral ocupa **216px de 900 — 24% da coluna** com cinco itens empilhados (status, Recuperar o dia, Compliance, Meu perfil, Sair). Slack e Discord põem tudo isso atrás de um clique no avatar, em ~40px. Pergunta em aberto: precisa ficar ali? | aberto |
| L2 | As asides. | aberto, falta detalhar |
| L3 | O conjunto não se compara bem a outros apps de chat. | aberto |

## Admin

| # | o que acontece | estado |
| --- | --- | --- |
| A1 | A regra de alvo WCAG forçava **toda** caixa de checkbox a 24×24 — 1,7× a altura do próprio rótulo — sem ganhar área clicável, porque o alvo é o rótulo. | corrigido |
| A2 | Metade dos campos das Configurações passava de 700px, o maior com **1137px** — uma linha que ninguém lê. | corrigido |
| A3 | Falta hierarquia visual: as seções são títulos soltos no meio de uma parede de formulário. | aberto |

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

## Débito que atrapalha o resto

`apps/web/src/app/layout/shell.page.scss` vive a 15,97 kB de um teto rígido de
16 kB, e **toda** mudança no shell esbarra nele. A parte natural a extrair é a
busca: 3,3 kB de CSS e 169 linhas de template próprias. Enquanto isso não sair,
cada melhoria no shell custa raspar bytes de outro lugar.
