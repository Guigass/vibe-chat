import { webVersion } from './version.generated';

export const environment = {
  production: false,
  apiUrl: 'http://localhost:5080',
  hubUrl: 'http://localhost:5080/hubs/chat',
  keycloak: {
    authority: 'http://localhost:8080/realms/vibechat',
    clientId: 'vibechat-web',
    redirectUri: typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : 'http://localhost:4200/auth/callback',
    postLogoutRedirectUri: typeof window !== 'undefined' ? window.location.origin : 'http://localhost:4200',
    silentRedirectUri: typeof window !== 'undefined' ? `${window.location.origin}/auth/silent-renew` : 'http://localhost:4200/auth/silent-renew',
    scope: 'openid profile email offline_access',
  },
  grafanaUrl: 'http://localhost:3000',
  aiSummarizeEnabled: true,
  // B-161: ask-a-bot panel; the API flag Features:BotRuntime:Enabled decides whether it can answer.
  botRuntimeEnabled: true,
  aiTranscribeEnabled: true,
  enableDevAuth: true,
  appVersion: `${webVersion.version}-dev`,
  buildId: webVersion.buildId,
};
