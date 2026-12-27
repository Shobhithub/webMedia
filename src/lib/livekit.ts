import "server-only";
import { AccessToken, RoomServiceClient, WebhookReceiver } from "livekit-server-sdk";
import { serverEnv, isLiveKitConfigured } from "@/lib/env";

export const CALL_TOKEN_TTL_SECONDS = 600; // 10 minutes; short-lived by design

export class LiveKitNotConfiguredError extends Error {
  constructor() {
    super(
      "Calls are not configured. Set LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET on the server (see README → LiveKit setup).",
    );
    this.name = "LiveKitNotConfiguredError";
  }
}

function requireLiveKit() {
  if (!isLiveKitConfigured()) throw new LiveKitNotConfiguredError();
  return {
    url: serverEnv.livekitUrl,
    apiKey: serverEnv.livekitApiKey,
    apiSecret: serverEnv.livekitApiSecret,
  };
}

/**
 * Mint a short-lived access token scoped to exactly one room. The identity is
 * the authenticated user's id (derived from the session, never from the client).
 */
export async function createRoomToken(params: {
  roomName: string;
  identity: string;
  displayName: string;
  canPublish: boolean;
}): Promise<string> {
  const { apiKey, apiSecret } = requireLiveKit();
  const at = new AccessToken(apiKey, apiSecret, {
    identity: params.identity,
    name: params.displayName,
    ttl: CALL_TOKEN_TTL_SECONDS,
  });
  at.addGrant({
    room: params.roomName,
    roomJoin: true,
    canPublish: params.canPublish,
    canSubscribe: true,
    canPublishData: true,
    roomAdmin: false,
    roomCreate: false,
  });
  return await at.toJwt();
}

/** Forcefully close a room (ends the call for everyone). */
export async function deleteLiveKitRoom(roomName: string): Promise<void> {
  const { url, apiKey, apiSecret } = requireLiveKit();
  const svc = new RoomServiceClient(httpUrl(url), apiKey, apiSecret);
  await svc.deleteRoom(roomName);
}

/** Verify a webhook payload signature and parse it. Throws on bad signature. */
export async function receiveLiveKitWebhook(body: string, authHeader: string | null) {
  if (!serverEnv.livekitWebhookSecret || !isLiveKitConfigured()) {
    throw new LiveKitNotConfiguredError();
  }
  // The SDK verifies the JWT in the Authorization header against the API key/secret.
  const receiver = new WebhookReceiver(serverEnv.livekitApiKey, serverEnv.livekitApiSecret);
  return await receiver.receive(body, authHeader ?? undefined);
}

/** LiveKit's RoomService uses an https URL; convert wss:// to https://. */
function httpUrl(url: string): string {
  return url.replace(/^wss:/, "https:").replace(/^ws:/, "http:");
}
