import { Component, effect, inject, signal } from '@angular/core';
import { translateErrorCode, ui } from '../../../core/i18n/strings';
import { MemberProfileStore } from '../../../core/services/member-profile.store';
import { Avatar } from '../../../shared/ui/avatar/avatar';
/* Caminho direto, nao o barril: ele alcanca este componente de volta. */
import { Button } from '../../../shared/ui/button/button';
import { Input } from '../../../shared/ui/input/input';
import { Textarea } from '../../../shared/ui/textarea/textarea';
import { IconButton } from '../../../shared/ui';
import { FileInput } from '../../../shared/ui/file-input/file-input';

@Component({
  selector: 'vc-member-profile-drawer',
  standalone: true,
  imports: [Avatar, IconButton, Button, Input, Textarea, FileInput],
  host: { '(document:keydown.escape)': 'onEscape($event)' },
  template: `
    @if (store.openUserId()) {
      <!-- Nem dialogo, nem modal: e um painel de informacao, como a Caixa de
           entrada ou os Salvos, e abre na mesma faixa que eles. O veu que
           aqui estava escurecia a janela inteira -- 1440x900 de scrim sobre
           a conversa, a barra lateral e o cabecalho -- para mostrar o nome e
           o cargo de alguem. Sem modal nao ha veu, nem trap de foco, nem
           aria-modal a dizer ao leitor de tela que o resto do app deixou de
           existir. -->
      <section
        class="profile-drawer"
        role="region"
        [attr.aria-labelledby]="titleId"
        data-testid="member-profile-drawer"
      >
        <header class="profile-drawer__head">
          <h2 [id]="titleId">{{ store.isMine() ? ui.profileMine : ui.profileTitle }}</h2>
          <!-- Chamava a si mesmo de "painel" e fechava escrito, enquanto os
               paineis de verdade fecham no x. -->
          <vc-icon-button [label]="ui.close" (click)="store.close()">
            <span aria-hidden="true">&times;</span>
          </vc-icon-button>
        </header>

        @if (store.target(); as card) {
          <vc-avatar [name]="card.displayName" [authPath]="card.avatarUrl" [size]="64" />
          @if (store.isMine()) {
            <vc-input
              [label]="ui.profileName"
              testId="profile-name"
              [value]="name()"
              [maxlength]="80"
              (valueChange)="name.set($event)"
            />
            <vc-input
              [label]="ui.profileJobTitle"
              testId="profile-job"
              [value]="job()"
              [maxlength]="80"
              (valueChange)="job.set($event)"
            />
            <vc-textarea
              [label]="ui.profileAbout"
              testId="profile-about"
              [value]="about()"
              [maxlength]="500"
              (valueChange)="about.set($event)"
            />
            <vc-input
              [label]="ui.profileHighlight"
              testId="profile-highlight"
              [value]="highlight()"
              [maxlength]="160"
              (valueChange)="highlight.set($event)"
            />
            <!-- A foto esta ali em cima, em 64px: dizer ao lado "Nenhum
                 arquivo escolhido" so repete em palavras o que a imagem ja
                 mostra. Trocar e remover ficam juntos, que e o par de acoes
                 sobre a mesma coisa. -->
            <div class="profile-drawer__photo">
              <span class="profile-drawer__photo-label">{{ ui.profileAvatarChange }}</span>
              <div class="profile-drawer__photo-actions">
                <vc-file-input
                  [label]="''"
                  [chooseLabel]="card.avatarUrl ? ui.adminBrandReplace : ui.fileChoose"
                  [hideName]="true"
                  testId="profile-avatar"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  (changed)="onFile($event)"
                />
                @if (card.avatarUrl) {
                  <vc-button variant="ghost" type="button" testId="profile-avatar-remove" (click)="store.removeAvatar()">{{ ui.profileAvatarRemove }}</vc-button>
                }
              </div>
            </div>
            <div class="profile-drawer__actions">
              <vc-button type="button" testId="profile-save" [disabled]="store.loading()" (click)="save()">
                {{ store.loading() ? ui.profileSaving : ui.profileSave }}
              </vc-button>
            </div>
            @if (store.saved()) {
              <p role="status">{{ ui.profileSaved }}</p>
            }
          } @else {
            <p class="profile-drawer__name">{{ card.displayName }}</p>
            <p>{{ card.jobTitle || ui.profileEmpty }}</p>
            <p>{{ card.about || ui.profileEmpty }}</p>
            <p>{{ card.highlightMessage || ui.profileEmpty }}</p>
            <vc-button type="button" testId="profile-message" (click)="store.message()">{{ ui.profileMessage }}</vc-button>
          }
        }

        @if (store.error(); as code) {
          <p class="profile-drawer__error" role="alert">{{ errorText(code) }}</p>
        }
      </section>
    }
  `,
  styles: `
    /* O host preenche a faixa de contexto que o shell lhe da, em vez de se
       prender a janela: a conversa encolhe e nada fica tapado. */
    :host { display: flex; flex-direction: column; min-block-size: 0; block-size: 100%; }
    .profile-drawer {
      flex: 1 1 auto; min-block-size: 0;
      overflow: auto; display: grid; align-content: start; gap: var(--vc-space-3);
      padding: var(--vc-space-4); color: var(--vc-ink);
    }
    .profile-drawer__head, .profile-drawer__actions {
      display: flex; justify-content: space-between; align-items: center; gap: var(--vc-space-2); min-width: 0;
    }
    .profile-drawer h2 {
      margin: 0; min-width: 0; font-family: var(--vc-font-display); font-size: var(--vc-text-lg);
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .profile-drawer label { display: grid; gap: var(--vc-space-1); min-width: 0; }
    /* Aqui viviam duas regras a vestir ninguem. O drawer ja usa as pecas,
       e o estilo de um componente Angular e encapsulado: ".profile-drawer
       input" vira ".profile-drawer input[_ngcontent-drawer]", mas o <input>
       dentro de um vc-input leva o _ngcontent do vc-input. A regra nunca o
       alcancou -- so parecia que sim, porque o campo tinha mesmo borda e
       fundo: os da peca. */
    .profile-drawer__photo { display: grid; gap: var(--vc-space-1); min-width: 0; }
    .profile-drawer__photo-label { color: var(--vc-ink-muted); font-size: var(--vc-text-sm); }
    .profile-drawer__photo-actions { display: flex; gap: var(--vc-space-2); align-items: center; flex-wrap: wrap; }
    .profile-drawer__name { margin: 0; font-weight: 600; }
    .profile-drawer p { margin: 0; }
    .profile-drawer__error { color: var(--vc-danger); }
  `,
})
export class MemberProfileDrawer {
  readonly ui = ui;
  readonly titleId = 'member-profile-title';
  readonly store = inject(MemberProfileStore);
  readonly name = signal('');
  readonly job = signal('');
  readonly about = signal('');
  readonly highlight = signal('');

  constructor() {
    effect(() => {
      const card = this.store.target();
      if (!card || !this.store.isMine()) return;
      this.name.set(card.displayName);
      this.job.set(card.jobTitle ?? '');
      this.about.set(card.about ?? '');
      this.highlight.set(card.highlightMessage ?? '');
    });
  }

  /** BUG-032: Escape fecha o drawer e o backdrop, como nos demais overlays do shell. */
  onEscape(event: Event): void {
    if (!this.store.openUserId()) return;
    event.preventDefault();
    this.store.close();
  }

  read(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  errorText(code: string): string {
    const translated = translateErrorCode(code);
    return translated === code ? ui.profileError : translated;
  }

  async save(): Promise<void> {
    await this.store.save({
      displayName: this.name().trim(),
      jobTitle: this.job().trim(),
      about: this.about().trim(),
      highlightMessage: this.highlight().trim(),
    });
  }

  async onFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) await this.store.upload(file);
  }
}
