import { describe, expect, it } from 'vitest';

/* A ordem desta lista e a das secoes da nav: workspace, seguranca, IA,
   integracoes, sistema. Era a de chegada, com os cinco destinos de IA no fim
   e Marca entre Desenvolvedores e Armazenamento. */
import {
  canAccessArea,
  firstAllowedPath,
  hasAdminDashboard,
  hasWorkspaceAdmin,
  visibleNavItems,
} from './admin-permissions';

describe('admin-permissions (B-106)', () => {
  it('Admin has full nav including settings and plugins', () => {
    const items = visibleNavItems('Admin');
    expect(items.map((i) => i.id)).toEqual([
      'overview',
      'members',
      'conversations',
      'onboarding',
      'branding',
      'audit',
      'scim',
      'quarantine',
      'chatBackup',
      'aiBots',
      'aiSkills',
      'aiKnowledge',
      'mcp',
      'botAudit',
      'botGuardrails',
      'plugins',
      'automations',
      'connectors',
      'import',
      'developer',
      'settings',
      'diagnostics',
      'capacity',
      'storage',
    ]);
    expect(hasWorkspaceAdmin('Admin')).toBe(true);
  });

  it('Auditor sees dashboard areas but not settings or plugins', () => {
    const items = visibleNavItems('Auditor');
    expect(items.map((i) => i.id)).toEqual(['overview', 'members', 'conversations', 'audit', 'botAudit', 'diagnostics']);
    expect(canAccessArea('Auditor', 'diagnostics')).toBe(true);
    expect(canAccessArea('Auditor', 'capacity')).toBe(false);
    expect(canAccessArea('Auditor', 'developer')).toBe(false);
    expect(canAccessArea('Auditor', 'branding')).toBe(false);
    expect(canAccessArea('Auditor', 'storage')).toBe(false);
    expect(canAccessArea('Auditor', 'chatBackup')).toBe(false);
    expect(canAccessArea('Auditor', 'aiBots')).toBe(false);
    expect(canAccessArea('Auditor', 'aiSkills')).toBe(false);
    expect(canAccessArea('Auditor', 'aiKnowledge')).toBe(false);
    expect(canAccessArea('Auditor', 'mcp')).toBe(false);
    expect(canAccessArea('Auditor', 'botAudit')).toBe(true);
    expect(canAccessArea('Auditor', 'settings')).toBe(false);
    expect(canAccessArea('Auditor', 'onboarding')).toBe(false);
    expect(firstAllowedPath('Auditor')).toBe('overview');
  });

  it('Member cannot access admin dashboard', () => {
    expect(hasAdminDashboard('Member')).toBe(false);
    expect(visibleNavItems('Member')).toEqual([]);
    expect(canAccessArea('Member', 'overview')).toBe(false);
  });
});
