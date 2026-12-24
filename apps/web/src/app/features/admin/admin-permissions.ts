import { ui } from '../../core/i18n/strings';

/** B-106 — mirrors RolePermissionCatalog visibility for admin UI (hide, never warn). */

export type AdminAreaId =
  | 'overview'
  | 'members'
  | 'conversations'
  | 'audit'
  | 'settings'
  | 'onboarding'
  | 'plugins'
  | 'automations'
  | 'connectors'
  | 'import'
  | 'diagnostics'
  | 'scim'
  | 'quarantine'
  | 'capacity'
  | 'developer'
  | 'branding'
  | 'storage'
  | 'chatBackup'
  | 'aiBots'
  | 'aiSkills'
  | 'aiKnowledge'
  | 'mcp'
  | 'botAudit'
  | 'botGuardrails';

const WORKSPACE_ADMIN_ROLES = new Set(['PlatformOwner', 'WorkspaceOwner', 'Admin']);
const ADMIN_DASHBOARD_ROLES = new Set([...WORKSPACE_ADMIN_ROLES, 'Auditor']);

/* Os destinos do admin sao vinte e quatro. Numa lista corrida ninguem varre
   vinte e quatro rotulos: le-se do primeiro ao que se procura. Agrupados, a
   pessoa escolhe a secao e so entao o item. */
export type AdminNavGroupId = 'workspace' | 'security' | 'ai' | 'integrations' | 'system';

export interface AdminNavItem {
  id: AdminAreaId;
  label: string;
  path: string;
  group: AdminNavGroupId;
}

export interface AdminNavGroup {
  id: AdminNavGroupId;
  label: string;
  items: AdminNavItem[];
}

export const ADMIN_NAV_GROUPS: readonly { id: AdminNavGroupId; label: string }[] = [
  { id: 'workspace', label: ui.adminNavGroupWorkspace },
  { id: 'security', label: ui.adminNavGroupSecurity },
  { id: 'ai', label: ui.adminNavGroupAi },
  { id: 'integrations', label: ui.adminNavGroupIntegrations },
  { id: 'system', label: ui.adminNavGroupSystem },
] as const;

/** Agrupa, na ordem das secoes, o que a pessoa pode ver. */
export function groupAdminNav(itens: readonly AdminNavItem[]): AdminNavGroup[] {
  return ADMIN_NAV_GROUPS.map((g) => ({
    ...g,
    items: itens.filter((i) => i.group === g.id),
  })).filter((g) => g.items.length > 0);
}

export const ADMIN_NAV: readonly AdminNavItem[] = [
  { id: 'overview', label: ui.adminNavOverview, path: 'overview', group: 'workspace' },
  { id: 'members', label: ui.adminNavMembers, path: 'members', group: 'workspace' },
  { id: 'conversations', label: ui.adminNavConversations, path: 'conversations', group: 'workspace' },
  { id: 'onboarding', label: ui.adminNavOnboarding, path: 'onboarding', group: 'workspace' },
  { id: 'branding', label: ui.adminNavBranding, path: 'branding', group: 'workspace' },
  { id: 'audit', label: ui.adminNavAudit, path: 'audit', group: 'security' },
  { id: 'scim', label: ui.adminNavScim, path: 'scim', group: 'security' },
  { id: 'quarantine', label: ui.adminNavQuarantine, path: 'quarantine', group: 'security' },
  { id: 'chatBackup', label: ui.adminNavChatBackup, path: 'chat-backup', group: 'security' },
  { id: 'aiBots', label: ui.adminNavAiBots, path: 'ai-bots', group: 'ai' },
  { id: 'aiSkills', label: ui.adminNavAiSkills, path: 'ai-skills', group: 'ai' },
  { id: 'aiKnowledge', label: ui.adminNavAiKnowledge, path: 'ai-knowledge', group: 'ai' },
  { id: 'mcp', label: ui.adminNavMcp, path: 'mcp', group: 'ai' },
  { id: 'botAudit', label: ui.adminNavBotAudit, path: 'bot-audit', group: 'ai' },
  { id: 'botGuardrails', label: ui.adminNavBotGuardrails, path: 'bot-guardrails', group: 'ai' },
  { id: 'plugins', label: ui.adminNavPlugins, path: 'plugins', group: 'integrations' },
  { id: 'automations', label: ui.adminNavAutomations, path: 'automations', group: 'integrations' },
  { id: 'connectors', label: ui.adminNavConnectors, path: 'connectors', group: 'integrations' },
  { id: 'import', label: ui.adminNavImport, path: 'import', group: 'integrations' },
  { id: 'developer', label: ui.adminNavDeveloper, path: 'developer', group: 'integrations' },
  { id: 'settings', label: ui.adminNavSettings, path: 'settings', group: 'system' },
  { id: 'diagnostics', label: ui.adminNavDiagnostics, path: 'diagnostics', group: 'system' },
  { id: 'capacity', label: ui.adminNavCapacity, path: 'capacity', group: 'system' },
  { id: 'storage', label: ui.adminNavStorage, path: 'storage', group: 'system' },
] as const;

export function hasAdminDashboard(role?: string | null): boolean {
  return !!role && ADMIN_DASHBOARD_ROLES.has(role);
}

export function hasWorkspaceAdmin(role?: string | null): boolean {
  return !!role && WORKSPACE_ADMIN_ROLES.has(role);
}

export function canAccessArea(role: string | undefined | null, area: AdminAreaId): boolean {
  if (!hasAdminDashboard(role)) {
    return false;
  }

  switch (area) {
    case 'overview':
    case 'members':
    case 'conversations':
    case 'audit':
    case 'diagnostics':
    case 'botAudit':
      return hasAdminDashboard(role);
    case 'settings':
    case 'onboarding':
    case 'plugins':
    case 'automations':
    case 'connectors':
    case 'import':
    case 'scim':
    case 'quarantine':
    case 'capacity':
    case 'developer':
    case 'branding':
    case 'storage':
    case 'chatBackup':
    case 'aiBots':
    case 'aiSkills':
    case 'aiKnowledge':
    case 'mcp':
    case 'botGuardrails':
      return hasWorkspaceAdmin(role);
    default:
      return false;
  }
}

export function visibleNavItems(role?: string | null): AdminNavItem[] {
  return ADMIN_NAV.filter((item) => canAccessArea(role, item.id));
}

export function firstAllowedPath(role?: string | null): string {
  return visibleNavItems(role)[0]?.path ?? 'overview';
}

export function areaTitle(area: AdminAreaId): string {
  return ADMIN_NAV.find((item) => item.id === area)?.label ?? ui.admin;
}
