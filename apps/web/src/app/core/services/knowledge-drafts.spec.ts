import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../tenant/tenant-context';
import { KnowledgeDrafts } from './knowledge-drafts';

const page = (patch: Partial<{ version: number; title: string; body: string }> = {}) => ({
  id: 'p1',
  version: 2,
  title: 'Guia',
  body: 'texto base',
  ...patch,
});

describe('KnowledgeDrafts (BUG-050, BUG-055)', () => {
  let drafts: KnowledgeDrafts;

  /** A new page load by this person: nothing in memory, only what the browser kept. */
  const enter = (userId: string | null) => {
    TestBed.resetTestingModule();
    drafts = TestBed.inject(KnowledgeDrafts);
    signIn(userId);
  };
  const signIn = (userId: string | null) => {
    TestBed.inject(TenantContext).setContext({ userId });
    TestBed.tick();
  };

  beforeEach(() => {
    localStorage.clear();
    enter('bob');
  });

  afterEach(() => vi.restoreAllMocks());

  it('gives the text back only to the person who wrote it', () => {
    drafts.setDraft('p1', { version: 2, title: null, body: 'segredo do bob' });
    drafts.keep('p1', { version: 1, title: null, body: 'mais antigo do bob' });
    enter('alice');
    expect(drafts.open(page())).toEqual({ draft: null, kept: [] });
    enter('bob');
    const mine = drafts.open(page());
    expect(mine.draft?.body).toBe('segredo do bob');
    expect(mine.kept.map((item) => item.body)).toEqual(['mais antigo do bob']);
  });

  it('logout erases the text of who leaves, and only theirs', () => {
    enter('bob-2');
    drafts.setDraft('p1', { version: 2, title: null, body: 'de outra conta' });
    enter('bob');
    drafts.setDraft('p1', { version: 2, title: null, body: 'do bob' });
    drafts.keep('p1', { version: 1, title: null, body: 'guardado do bob' });
    drafts.setShared('p2', { version: 1, title: null, body: 'do bob, em conjunto' });
    drafts.logout();
    // An answer that was still on its way does not write it back.
    drafts.setDraft('p1', { version: 2, title: null, body: 'do bob' });
    expect(Object.keys(localStorage)).toEqual(['vc.kb.draft.bob-2|p1']);
  });

  it('logout knows whose text to erase after the session expired, even with no page opened', () => {
    drafts.setDraft('p1', { version: 2, title: null, body: 'de ontem' });
    enter('bob');
    signIn(null);
    drafts.logout();
    expect(Object.keys(localStorage)).toEqual([]);
  });

  it('holds the text until the tab closes when logout does not get to leave the app', () => {
    drafts.logout();
    drafts.setDraft('p1', { version: 2, title: null, body: 'escrito depois' });
    expect(drafts.open(page({ version: 3 })).kept).toMatchObject([{ body: 'escrito depois' }]);
    expect(Object.keys(localStorage)).toEqual([]);
    // Who signs in next did not log out.
    signIn('alice');
    drafts.enter();
    drafts.setDraft('p1', { version: 2, title: null, body: 'da alice' });
    expect(Object.keys(localStorage)).toEqual(['vc.kb.draft.alice|p1']);
  });

  it('does not take the fields of one person for the text of another who signed in on another tab', () => {
    drafts.open(page());
    signIn('alice');
    expect(drafts.changedHands()).toBe(true);
    drafts.setDraft('p1', { version: 2, title: null, body: 'segredo do bob' });
    drafts.keep('p1', { version: 1, title: null, body: 'guardado do bob' });
    expect(drafts.open(page())).toEqual({ draft: null, kept: [] });
    expect(Object.keys(localStorage)).toEqual([]);
    // The screen started over: what is written from now on is hers.
    drafts.enter();
    expect(drafts.changedHands()).toBe(false);
    drafts.setDraft('p1', { version: 2, title: null, body: 'da alice' });
    expect(Object.keys(localStorage)).toEqual(['vc.kb.draft.alice|p1']);
  });

  it('goes on keeping what someone writes after their session expires', () => {
    drafts.setDraft('p1', { version: 2, title: null, body: 'antes' });
    signIn(null);
    drafts.setDraft('p1', { version: 2, title: null, body: 'antes e depois' });
    enter('alice');
    expect(drafts.draft('p1')).toBeNull();
    enter('bob');
    expect(drafts.draft('p1')?.body).toBe('antes e depois');
  });

  it('removes what an older version of the app left without an owner', () => {
    localStorage.setItem('vc.knowledge.draft.p1', JSON.stringify({ version: 2, title: 'Guia', body: 'de quem?' }));
    localStorage.setItem('vc.locale', 'pt-BR');
    enter('alice');
    expect(Object.keys(localStorage)).toEqual(['vc.locale']);
  });

  it('puts text over this version back in the fields, and keeps text over another beside it', () => {
    drafts.setDraft('p1', { version: 2, title: null, body: 'meu' });
    expect(drafts.open(page()).draft).toEqual({ version: 2, title: null, body: 'meu' });
    const later = drafts.open(page({ version: 3, body: 'da outra pessoa' }));
    expect(later.draft).toBeNull();
    expect(later.kept).toEqual([{ id: expect.any(String), version: 2, title: null, body: 'meu' }]);
    expect(drafts.draft('p1')).toBeNull();
  });

  it('keeps every text apart, newest last, and the same one only once', () => {
    drafts.keep('p1', { version: 1, title: null, body: 'um' });
    drafts.keep('p1', { version: 2, title: null, body: 'dois' });
    drafts.keep('p1', { version: 3, title: null, body: 'um' });
    expect(drafts.kept('p1').map((item) => [item.version, item.body])).toEqual([[2, 'dois'], [3, 'um']]);
    drafts.dropKept('p1', drafts.kept('p1')[0].id);
    expect(drafts.kept('p1').map((item) => item.body)).toEqual(['um']);
  });

  it('what the page has now does not wait any more, as a draft or in a note', () => {
    const meu = { title: 'Nome novo', body: 'meu' };
    drafts.keep('p1', { version: 1, title: 'Outro nome', body: 'meu' });
    drafts.keep('p1', { version: 1, title: null, body: 'meu' });
    drafts.setDraft('p1', { version: 2, ...meu });
    drafts.dropSaved(page({ version: 3, ...meu }), meu);
    expect(drafts.draft('p1')).toBeNull();
    expect(drafts.kept('p1')).toMatchObject([{ title: 'Outro nome', body: null }]);
    // Another text, maybe of another tab, is still over the version it had. One over a newer version is not about this.
    for (const [version, body] of [[2, 'meu, e mais'], [3, 'meu']] as const) {
      drafts.setDraft('p1', { version, title: null, body });
      drafts.dropSaved(page({ version: 3, ...meu }), meu);
      expect(drafts.draft('p1')).toEqual({ version, title: null, body });
    }
  });

  it('saving on one tab does not erase what the other one stored, and has not saved', () => {
    const saved = { title: 'Guia', body: 'desta aba' };
    drafts.setDraft('p1', { version: 2, title: null, body: 'da outra aba' });
    drafts.dropSaved(page({ version: 3, ...saved }), saved);
    drafts.afterSave(page({ version: 3, ...saved }), saved, saved);
    const { draft, kept } = drafts.open(page({ version: 3, ...saved }));
    expect([draft, kept]).toMatchObject([null, [{ version: 2, body: 'da outra aba' }]]);
  });

  it('has nothing to keep once the page says the same, or in a blank text', () => {
    drafts.setDraft('p1', { version: 2, title: 'Novo nome', body: 'meu' });
    // The other person wrote the same body; only the title is still unsaved.
    expect(drafts.open(page({ version: 3, body: 'meu' })).kept).toMatchObject([{ title: 'Novo nome', body: null }]);
    expect(drafts.open(page({ version: 4, title: 'Novo nome', body: 'meu' })).kept).toEqual([]);
    drafts.keep('p1', { version: 4, title: null, body: '  \n' });
    expect(drafts.kept('p1')).toEqual([]);
  });

  it('drops a title the server would not save, blank or with only a space more, but not the body', () => {
    for (const title of [' ', 'Guia ']) {
      drafts.setDraft('p1', { version: 2, title, body: 'meu' });
      expect(drafts.open(page()).draft).toEqual({ version: 2, title: null, body: 'meu' });
    }
  });

  it('turns the copy of a text edited together into a note, unless the page has it already', () => {
    drafts.setShared('p1', { version: 2, title: null, body: 'meu, sem rede' });
    expect(drafts.open(page()).kept).toMatchObject([{ version: 2, title: null, body: 'meu, sem rede' }]);
    expect(Object.keys(localStorage)).toEqual(['vc.kb.kept.bob|p1']);
    drafts.setShared('p1', { version: 2, title: null, body: 'texto base' });
    expect(drafts.open(page()).kept).toHaveLength(1);
    expect(Object.keys(localStorage)).toEqual(['vc.kb.kept.bob|p1']);
  });

  it('does not touch the body of a page while this tab edits it together', () => {
    const live = drafts.identity('p1');
    drafts.setLive(live, true);
    drafts.setShared('p1', { version: 2, title: null, body: 'meu, a caminho' });
    // The answer is older than the note: the page said that before "Desfazer".
    drafts.keep('p1', { version: 1, title: 'Guia', body: 'texto base' });
    expect(drafts.open(page()).kept).toMatchObject([{ title: null, body: 'texto base' }]);
    expect(Object.keys(localStorage).sort()).toEqual(['vc.kb.kept.bob|p1', 'vc.kb.shared.bob|p1']);
    // It got there while the page was on its way, and the answer is still from before.
    drafts.setLive(live, false);
    expect(drafts.open(page(), true).kept).toMatchObject([{ body: 'texto base' }, { body: 'meu, a caminho' }]);
    expect(drafts.open(page()).kept).toMatchObject([{ body: 'meu, a caminho' }]);
  });

  it('forgets all there is of a page, and nothing of the others', () => {
    for (const id of ['p1', 'p2']) {
      drafts.setDraft(id, { version: 2, title: null, body: 'meu' });
      drafts.keep(id, { version: 1, title: null, body: 'guardado' });
      drafts.setShared(id, { version: 2, title: null, body: 'em conjunto' });
    }
    drafts.forgetPage('p1');
    expect(Object.keys(localStorage).sort()).toEqual([
      'vc.kb.draft.bob|p2',
      'vc.kb.kept.bob|p2',
      'vc.kb.shared.bob|p2',
    ]);
  });

  it('when the page leaves the screen, keeps its text beside what another tab stored', () => {
    const mine = { version: 2, title: null, body: 'desta aba' };
    drafts.setDraft('p1', mine);
    drafts.leave('p1', mine);
    expect([drafts.draft('p1'), drafts.kept('p1')]).toEqual([mine, []]);
    // The other tab saved, and the stored copy went with it.
    drafts.setDraft('p1', null);
    drafts.leave('p1', mine);
    expect([drafts.draft('p1'), drafts.kept('p1')]).toEqual([mine, []]);

    const other = { version: 2, title: 'da outra aba', body: null };
    drafts.setDraft('p1', other);
    drafts.leave('p1', null);
    expect(drafts.kept('p1')).toEqual([]);
    drafts.leave('p1', mine);
    expect(drafts.draft('p1')).toEqual(other);
    expect(drafts.kept('p1')).toMatchObject([mine]);
  });

  it('holds the text until the tab closes when the browser refuses to store it', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('cheio', 'QuotaExceededError');
    });
    drafts.setDraft('p1', { version: 2, title: null, body: 'meu' });
    expect(drafts.open(page({ version: 3 })).kept).toMatchObject([{ body: 'meu' }]);
    drafts.logout();
    expect(drafts.open(page({ version: 3 })).kept).toEqual([]);
  });

  /** The browser has room for one long text, and not for two. */
  const almostFull = () => {
    const { setItem } = Storage.prototype;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      const others = Object.keys(this).filter((other) => other !== key);
      if (others.reduce((sum, other) => sum + this[other].length, value.length) > 1000) {
        throw new DOMException('cheio', 'QuotaExceededError');
      }
      setItem.call(this, key, value);
    });
    return { version: 2, title: null, body: 'x'.repeat(700) };
  };

  it('stays in the browser when it changes place there and has no room for both', () => {
    const long = almostFull();
    for (const write of [() => drafts.setShared('p1', long), () => drafts.setDraft('p1', long)]) {
      localStorage.clear();
      enter('bob');
      write();
      expect(drafts.open(page({ version: 3 })).kept).toMatchObject([long]);
      // The tab closes.
      enter('bob');
      expect(drafts.kept('p1')).toMatchObject([long]);
    }
  });

  it('goes to the browser as soon as something else leaves room for it there', () => {
    const long = almostFull();
    drafts.setShared('p1', long);
    drafts.setDraft('p2', long);
    drafts.keep('p3', long);
    expect(Object.keys(localStorage)).toEqual(['vc.kb.shared.bob|p1']);
    drafts.setDraft('p2', { ...long, body: 'curto' });
    drafts.setShared('p1', null);
    expect(Object.keys(localStorage).sort()).toEqual(['vc.kb.draft.bob|p2', 'vc.kb.kept.bob|p3']);
    // The tab closes.
    enter('bob');
    expect([drafts.draft('p2')?.body, drafts.kept('p3')]).toMatchObject(['curto', [long]]);
  });

  it('but not what was written after logout, nor that of who was here before', () => {
    const long = almostFull();
    drafts.setShared('p1', long);
    drafts.setDraft('p1', long);
    drafts.logout();
    drafts.setDraft('p2', { version: 2, title: null, body: 'do bob, depois de sair' });
    drafts.setDraft('p3', { version: 2, title: null, body: 'do bob, ainda' });
    expect(Object.keys(localStorage)).toEqual([]);
    signIn('alice');
    drafts.enter();
    drafts.setDraft('p1', { version: 2, title: null, body: 'da alice' });
    expect(Object.keys(localStorage)).toEqual(['vc.kb.draft.alice|p1']);
  });

  it('gives back the newest text when the browser accepts it again', () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('cheio', 'QuotaExceededError');
    });
    drafts.setDraft('p1', { version: 2, title: null, body: 'meu' });
    full.mockRestore();
    drafts.setDraft('p1', { version: 2, title: null, body: 'meu, mais novo' });
    expect(drafts.draft('p1')?.body).toBe('meu, mais novo');
  });

  it('ignores what it cannot read, and writes nothing without a person', () => {
    const wrong = [{ version: 2, title: 5, body: 'meu' }, { version: 2, title: null, body: 5 }];
    for (const stored of ['{quebrado', '42', ...wrong.map((draft) => JSON.stringify(draft))]) {
      localStorage.setItem('vc.kb.draft.bob|p1', stored);
      localStorage.setItem('vc.kb.shared.bob|p1', stored);
      localStorage.setItem('vc.kb.kept.bob|p1', JSON.stringify([{ version: 'x' }, null]));
      expect(drafts.open(page())).toEqual({ draft: null, kept: [] });
    }
    enter(null);
    drafts.setDraft('p1', { version: 2, title: null, body: 'sem dono' });
    expect(Object.keys(localStorage)).toEqual([]);
  });
});
