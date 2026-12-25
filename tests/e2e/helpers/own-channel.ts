import { expect, type APIRequestContext } from '@playwright/test';
import { API_BASE_URL, type DemoUser } from './auth';

const CHANNELS_URL = `${API_BASE_URL}/api/v1/workspaces/11111111-1111-1111-1111-111111111111/channels`;
/** Tall enough to push the end of the list away, short enough to fit in the window. */
export const TALL = 'Uma mensagem comprida o bastante para ocupar varias linhas da conversa. '.repeat(10);

export async function post(
  request: APIRequestContext,
  user: DemoUser,
  channelId: string,
  body: string,
): Promise<{ sequence: number }> {
  const sent = await request.post(`${API_BASE_URL}/api/v1/channels/${channelId}/messages`, {
    headers: { 'X-Dev-User': user },
    data: { messageId: crypto.randomUUID(), idempotencyKey: crypto.randomUUID(), body },
  });
  expect(sent.ok()).toBeTruthy();
  return sent.json();
}

/**
 * Own channel whose messages the reader has all seen: with anything unread it
 * would open at the divider, not at the end. The name sorts after `geral`, the
 * channel other specs expect the app to open first.
 */
export async function createChannel(
  request: APIRequestContext,
  reader: DemoUser,
  bodies: readonly string[],
): Promise<{ id: string; name: string }> {
  const headers = { 'X-Dev-User': reader };
  const created = await request.post(CHANNELS_URL, {
    headers,
    data: { name: `rolagem-${Date.now()}`, type: 'Public' },
  });
  expect(created.ok()).toBeTruthy();
  const channel = await created.json();
  let last = { sequence: 0 };
  for (const body of bodies) last = await post(request, reader, channel.id, body);
  const read = await request.put(`${API_BASE_URL}/api/v1/channels/${channel.id}/read-cursor`, {
    headers,
    data: { lastReadSequence: last.sequence },
  });
  expect(read.ok()).toBeTruthy();
  return channel;
}

/** More history than the window shows. The last message is `antiga-5`. */
export function createLongChannel(
  request: APIRequestContext,
  reader: DemoUser,
): Promise<{ id: string; name: string }> {
  return createChannel(
    request,
    reader,
    [1, 2, 3, 4, 5].map((i) => `antiga-${i} ${TALL}`),
  );
}
