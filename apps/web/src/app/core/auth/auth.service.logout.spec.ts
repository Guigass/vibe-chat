import { TestBed } from '@angular/core/testing';
import { UserManager } from 'oidc-client-ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OfflineDatabase } from '../offline/offline-database';
import { DraftStoreService } from '../services/draft-store.service';
import { KnowledgeDrafts } from '../services/knowledge-drafts';
import { TenantContext } from '../tenant/tenant-context';
import { AuthService } from './auth.service';

describe('AuthService logout (BUG-055)', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('erases the knowledge text of who leaves, also when the token brings no tenant', async () => {
    const leave = vi.spyOn(UserManager.prototype, 'signoutRedirect').mockResolvedValue();
    TestBed.configureTestingModule({
      providers: [
        { provide: DraftStoreService, useValue: { clearUser: vi.fn() } },
        { provide: OfflineDatabase, useValue: { dropAll: vi.fn() } },
      ],
    });
    const auth = TestBed.inject(AuthService);
    await vi.waitFor(() => expect(auth.ready()).toBe(true));
    // The realm maps no tenant_id: a real login knows the person, not the tenant.
    TestBed.inject(TenantContext).setContext({ userId: 'bob', tenantId: null });
    const drafts = TestBed.inject(KnowledgeDrafts);
    drafts.setDraft('p1', { version: 2, title: null, body: 'segredo do bob' });
    drafts.keep('p1', { version: 1, title: null, body: 'guardado do bob' });

    await auth.logout();

    expect(leave).toHaveBeenCalledOnce();
    expect(Object.keys(localStorage).filter((key) => key.includes('p1'))).toEqual([]);
  });
});
