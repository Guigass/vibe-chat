# B-152 — Canvas colaborativo

> Wave 17 · Trilha B/C/D/E · Deps: B-120, D-17 · Risco R3
> Requisitos comuns: [Waves 11–17](long-term-common.md)

## Problema

Pages com optimistic concurrency não permitem coedição fluida de planos e
documentos compartilhados.

## Escopo

- Coedição realtime de pages B-120 usando CRDT OSS escolhido por ADR.
- Presence/cursors efêmeros e updates duráveis.
- Snapshots, compaction, version history e restore.
- Offline edits/reconnect e conflict-free merge.
- Comentários/references a messages/tasks/decisions.
- Export, retention, legal hold e quotas.

## Fora de escopo

- Planilha/apresentação.
- Plugin executar código no documento.
- ACL por caractere/bloco no v1.

## Contratos

ADR compara CRDTs, licença, wire format, compaction e compatibility. Documento
tem ACL de page; updates/snapshots tenant-scoped e versionados.

## UX

Collaborator presence, offline/reconnecting, undo local, history e restore.
O texto dos outros entra sem tirar o cursor nem a seleção de quem digita, e
"Desfazer" tira uma palavra por vez, só do que a própria pessoa escreveu.
O que ela escreveu segue para o servidor mesmo depois de sair da página. O que
não chegar, porque a aba fechou, a rede caiu ou alguém restaurou uma versão,
espera ao lado do texto do grupo, como o rascunho da B-120. "Usar meu texto"
troca só as palavras que mudaram, e o que os outros escreveram fica onde estava.
Salvar um título só conflita se outra pessoa o mudou: as versões que a própria
coedição cria não contam.
Reduced motion e keyboard/screen reader considerados no editor.

## Multi-tenant e authZ

Join realtime revalida page ACL; update de usuário removido é rejeitado. Refs
redigem origem inacessível.

## Aceite

- [x] Dois clients editam sem perda.
- [x] Reconnect/offline converge.
- [x] Usuário removido não publica update.
- [x] Snapshot/restore preserva documento.
- [x] Export/hold/retention cobrem updates e snapshots.

## Testes

CRDT convergence/property, network partitions, ACL revoke, compaction,
mixed-version compatibility e E2E multi-client.

## Riscos

Complexidade, storage e acessibilidade do editor. Escolher CRDT maduro, limitar
blocos e medir compaction.

