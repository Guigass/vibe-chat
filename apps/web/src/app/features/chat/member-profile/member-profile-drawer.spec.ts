import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { MemberProfileStore } from '../../../core/services/member-profile.store';
import { MemberProfileDrawer } from './member-profile-drawer';

function configure(openUserId: string | null, close = vi.fn()) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [MemberProfileDrawer],
    providers: [
      {
        provide: MemberProfileStore,
        useValue: {
          openUserId: () => openUserId,
          isMine: () => false,
          target: () => null,
          error: () => null,
          loading: () => false,
          saved: () => false,
          close,
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(MemberProfileDrawer);
  fixture.detectChanges();
  return { fixture, close };
}

function pressEscape(): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  document.dispatchEvent(event);
  return event;
}

describe('MemberProfileDrawer', () => {
  // BUG-032: Escape precisa fechar o drawer e o backdrop, como nos demais overlays.
  it('closes the drawer when Escape is pressed while it is open', () => {
    const { close } = configure('u-bob');

    const event = pressEscape();

    expect(close).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('ignores Escape while the drawer is closed', () => {
    const { close } = configure(null);

    const event = pressEscape();

    expect(close).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('renders the dialog only while a member is open', () => {
    const open = configure('u-bob');
    expect(open.fixture.nativeElement.querySelector('[data-testid="member-profile-drawer"]')).not.toBeNull();

    const closed = configure(null);
    expect(closed.fixture.nativeElement.querySelector('[data-testid="member-profile-drawer"]')).toBeNull();
  });
});
