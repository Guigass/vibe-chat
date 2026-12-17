import { Component, inject, signal } from '@angular/core';
import { ApiService } from '../core/api/api.service';
import { ChannelStore } from '../core/services/channel.store';
import { Button } from '../shared/ui/button/button';
import { IconButton } from '../shared/ui/icon-button/icon-button';
import { Input as VcInput } from '../shared/ui/input/input';
import { ui } from '../core/i18n/strings';

/* O convite de um convidado para um canal: gera a ligacao, copia-a, e manda-a
 * por e-mail se lhe derem um.
 *
 * Nao e DM nenhum -- so aparece em canal normal, ao contrario do menu do DM
 * de grupo, que so aparece em conversa de grupo. Vinha junto com ele porque
 * usava as suas classes de estilo, e so por isso. Agora as classes que os dois
 * usam estao em shell-popover.scss, que e de ambos, e cada um e o seu.
 */
@Component({
  selector: 'vc-shell-guest-invite',
  standalone: true,
  imports: [Button, IconButton, VcInput],
  templateUrl: './shell-guest-invite.html',
  styleUrl: './shell-popover.scss',
  host: { style: 'display: contents' },
})
export class ShellGuestInvite {
  protected readonly ui = ui;
  protected readonly channels = inject(ChannelStore);
  private readonly api = inject(ApiService);

  readonly inviteOpen = signal(false);
  protected readonly inviteEmail = signal('');
  protected readonly inviteDays = signal('7');
  protected readonly inviteUrl = signal<string | null>(null);
  protected readonly inviteError = signal<string | null>(null);
  protected readonly inviteBusy = signal(false);
  /* O botao dizia "Link copiado" antes de alguem lhe tocar, e continuava a
     dize-lo depois -- afirmava o feito como rotulo, e por isso nao tinha como
     confirmar nada. Agora convida ("Copiar link") e responde ao clique; o
     aviso dura o tempo de ser lido e volta ao convite, para quem precise de
     copiar outra vez. */
  protected readonly copiado = signal(false);
  /* A falha da copia precisa de sinal proprio. O inviteError so aparece no
     ramo do formulario, que ja nao esta no ecra quando ha link para copiar:
     escrever a falha ali era escreve-la onde nao ha onde a ler. */
  protected readonly falhouCopia = signal(false);
  private avisoCopia: ReturnType<typeof setTimeout> | null = null;

  toggleInvitePanel(): void {
    if (this.inviteOpen()) {
      this.closeInvitePanel();
      return;
    }
    this.inviteOpen.set(true);
    this.inviteUrl.set(null);
    this.inviteError.set(null);
    this.inviteEmail.set('');
    this.inviteDays.set('7');
  }

  closeInvitePanel(): void {
    this.inviteOpen.set(false);
    this.limparAvisoCopia();
    this.inviteUrl.set(null);
    this.inviteError.set(null);
    this.inviteBusy.set(false);
  }

  inviteAbsoluteUrl(): string {
    const path = this.inviteUrl();
    if (!path) return '';
    return `${window.location.origin}${path}`;
  }

  async copyInviteLink(): Promise<void> {
    const url = this.inviteAbsoluteUrl();
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      this.limparAvisoCopia();
      this.copiado.set(true);
      this.avisoCopia = setTimeout(() => this.copiado.set(false), 2500);
    } catch {
      /* Falha onde falha mesmo: sem TLS, sem permissao, ou num navegador que
         exige gesto do utilizador. O link esta no campo acima, selecionavel;
         o que faltava era dizer que ele ficou por copiar. */
      this.falhouCopia.set(true);
    }
  }

  private limparAvisoCopia(): void {
    if (this.avisoCopia !== null) {
      clearTimeout(this.avisoCopia);
      this.avisoCopia = null;
    }
    this.copiado.set(false);
    this.falhouCopia.set(false);
  }

  async submitInvite(event: Event): Promise<void> {
    event.preventDefault();
    const workspaceId = this.channels.activeWorkspace()?.id;
    const channelId = this.channels.activeChannel()?.id;
    if (!workspaceId || !channelId) return;
    this.inviteBusy.set(true);
    this.inviteError.set(null);
    try {
      const days = Number.parseInt(this.inviteDays() || '7', 10);
      const created = await this.api.createChannelInvite(workspaceId, channelId, {
        email: this.inviteEmail().trim() || undefined,
        expiresInDays: Number.isFinite(days) ? days : 7,
      });
      this.inviteUrl.set(created.url);
      const current = this.channels.activeChannel();
      if (current) {
        this.channels.patchChannel(current.id, { hasGuests: current.hasGuests });
      }
    } catch (err) {
      this.inviteError.set(err instanceof Error ? err.message : ui.guestExpired);
    } finally {
      this.inviteBusy.set(false);
    }
  }
}
