import { A11yModule } from '@angular/cdk/a11y';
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
  imports: [A11yModule, Avatar, IconButton, Button, Input, Textarea, FileInput],
  host: { '(document:keydown.escape)': 'onEscape($event)' },
  template: `
    @if (store.openUserId()) {
      <div class="profile-drawer__backdrop" (click)="store.close()"></div>
      <section
        class="profile-drawer"
        role="dialog"
        aria-modal="true"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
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
            <vc-file-input
              [label]="ui.profileAvatarChange"
              testId="profile-avatar"
              accept="image/png,image/jpeg,image/webp,image/gif"
              (changed)="onFile($event)"
            />
            @if (card.avatarUrl) {
              <vc-button variant="ghost" type="button" data-testid="profile-avatar-remove" (click)="store.removeAvatar()">{{ ui.profileAvatarRemove }}</vc-button>
            }
            <div class="profile-drawer__actions">
              <vc-button type="button" data-testid="profile-save" [disabled]="store.loading()" (click)="save()">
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
            <vc-button type="button" data-testid="profile-message" (click)="store.message()">{{ ui.profileMessage }}</vc-button>
          }
        }

        @if (store.error(); as code) {
          <p class="profile-drawer__error" role="alert">{{ errorText(code) }}</p>
        }
      </section>
    }
  `,
  styles: `
    /* O host nao desenha nada (display: contents), e por isso position, inset
       e z-index nele nao valiam nada: o painel abria ATRAS das mensagens, com
       o fundo escuro sem escurecer coisa alguma. Quem se posiciona sao os dois
       filhos, e e neles que a camada tem de estar. */
    :host { display: contents; }
    .profile-drawer__backdrop {
      position: fixed; inset: 0; border: 0;
      z-index: var(--vc-z-modal);
      background: var(--vc-scrim);
    }
    .profile-drawer {
      position: fixed; top: 0; right: 0; bottom: 0; width: min(24rem, 100%);
      z-index: calc(var(--vc-z-modal) + 1);
      overflow: auto; display: grid; align-content: start; gap: var(--vc-space-3);
      padding: var(--vc-space-4); border-left: 1px solid var(--vc-border);
      background: var(--vc-surface-elevated); color: var(--vc-ink);
    }
    .profile-drawer__head, .profile-drawer__actions {
      display: flex; justify-content: space-between; align-items: center; gap: var(--vc-space-2); min-width: 0;
    }
    .profile-drawer h2 {
      margin: 0; min-width: 0; font-family: var(--vc-font-display); font-size: var(--vc-text-lg);
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .profile-drawer label { display: grid; gap: var(--vc-space-1); min-width: 0; }
    .profile-drawer input, .profile-drawer textarea {
      width: 100%; max-width: 100%; min-height: var(--vc-control-height);
      border: 1px solid var(--vc-border); border-radius: var(--vc-radius-sm);
      background: var(--vc-surface); color: var(--vc-ink); padding: var(--vc-space-2) var(--vc-space-3); font: inherit;
    }
    .profile-drawer button {
      border: 1px solid var(--vc-border); background: transparent; color: var(--vc-ink);
      border-radius: var(--vc-radius-sm); min-height: var(--vc-touch); min-width: var(--vc-touch);
      padding: var(--vc-space-2) var(--vc-space-3); font: inherit; cursor: pointer;
    }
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
