import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import { LoginPage } from './login.page';

function stubMatchMedia(): void {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('LoginPage DevAuth contrast (UX-001)', () => {
  beforeEach(async () => {
    stubMatchMedia();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ code: 'SsoDisabled' }),
      }),
    );
    await TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            error: () => null,
            ready: () => true,
            init: vi.fn(),
            isAuthenticated: () => false,
            isOfflineDemo: () => false,
            login: vi.fn(),
            enterDevUser: vi.fn(),
            enterOfflineDemo: vi.fn(),
          },
        },
      ],
    }).compileComponents();
  });

  it('opts the hero into the dark surface and labels the DevAuth actions', async () => {
    const fixture = TestBed.createComponent(LoginPage);
    fixture.componentInstance.enableDevAuth = true;
    const host = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();

    const hero = host.querySelector('.login-hero') as HTMLElement | null;
    expect(hero).toBeTruthy();
    // UX-001: the hero is dark under any data-theme, so ghost DevAuth ink stays
    // legible. It asks for the dark palette by attribute rather than restating
    // colors; _tokens.scss resolves it, and design-system.spec.ts guards that end.
    expect(hero!.getAttribute('data-surface')).toBe('dark');

    const labels = [...host.querySelectorAll('.login-hero__dev-actions .vc-btn--ghost')].map(
      (el) => el.textContent?.trim(),
    );
    expect(labels).toEqual(['Alice', 'Bob', 'Demo']);
  });

  it('hides DevAuth actions when enableDevAuth is false', async () => {
    const fixture = TestBed.createComponent(LoginPage);
    fixture.componentInstance.enableDevAuth = false;
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.login-hero__dev')).toBeNull();
    expect(host.textContent).toContain('Entrar com Keycloak');
  });
});
