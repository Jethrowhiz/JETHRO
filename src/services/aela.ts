// Frontend client for the public Aela portfolio assistant endpoint (/api/aela-chat).
// Never imports server secrets or desktop assistant modules.

const API_BASE = ((import.meta as any).env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export const MAX_AELA_MESSAGE_LENGTH = 600;

export type AelaRole = 'user' | 'assistant';

export interface AelaHistoryTurn {
  role: AelaRole;
  content: string;
}

export interface AelaActionLink {
  label: string;
  kind: 'section' | 'hire' | 'external';
  target: string;
}

export interface AelaChatResponse {
  reply: string;
  actions: AelaActionLink[];
}

export class AelaClientError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly retryAfterSeconds?: number;

  constructor(message: string, status?: number, code?: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'AelaClientError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function isSafeActionTarget(kind: unknown, target: unknown): boolean {
  if (typeof target !== 'string' || !target.trim()) {
    return false;
  }
  const trimmed = target.trim();

  if (kind === 'hire') {
    return trimmed === 'hire-modal';
  }
  if (kind === 'section') {
    return /^#[a-zA-Z0-9_-]{1,40}$/.test(trimmed);
  }
  if (kind === 'external') {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  }
  return false;
}

export function sanitizeActionLinks(rawActions: unknown): AelaActionLink[] {
  if (!Array.isArray(rawActions)) {
    return [];
  }

  const sanitized: AelaActionLink[] = [];
  for (const item of rawActions) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as { label?: unknown; kind?: unknown; target?: unknown };
    if (
      typeof candidate.label === 'string' &&
      candidate.label.trim() &&
      (candidate.kind === 'section' || candidate.kind === 'hire' || candidate.kind === 'external') &&
      isSafeActionTarget(candidate.kind, candidate.target)
    ) {
      sanitized.push({
        label: candidate.label.trim().slice(0, 40),
        kind: candidate.kind,
        target: (candidate.target as string).trim(),
      });
    }
  }

  return sanitized.slice(0, 3);
}

export async function sendAelaMessage({
  message,
  history,
  website,
  signal,
}: {
  message: string;
  history: AelaHistoryTurn[];
  website?: string;
  signal?: AbortSignal;
}): Promise<AelaChatResponse> {
  const trimmed = typeof message === 'string' ? message.trim() : '';
  if (!trimmed) {
    throw new AelaClientError('Please enter a message before sending.', 400, 'EMPTY_MESSAGE');
  }
  if (trimmed.length > MAX_AELA_MESSAGE_LENGTH) {
    throw new AelaClientError(
      `Please keep your message within ${MAX_AELA_MESSAGE_LENGTH} characters.`,
      400,
      'MESSAGE_TOO_LONG'
    );
  }

  const safeHistory = history
    .filter(
      (turn): turn is AelaHistoryTurn =>
        Boolean(turn) &&
        (turn.role === 'user' || turn.role === 'assistant') &&
        typeof turn.content === 'string' &&
        Boolean(turn.content.trim())
    )
    .slice(-10)
    .map((turn) => ({
      role: turn.role,
      content: turn.content.trim(),
    }));

  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/aela-chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: trimmed,
        history: safeHistory,
        ...(website ? { website } : {}),
      }),
      signal,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    throw new AelaClientError(
      'Unable to connect right now. Check your connection and try again.',
      undefined,
      'NETWORK_ERROR'
    );
  }

  const data = (await response.json().catch(() => ({}))) as {
    reply?: unknown;
    actions?: unknown;
    error?: unknown;
    code?: unknown;
    retryAfterSeconds?: unknown;
  };

  if (!response.ok || typeof data.reply !== 'string' || !data.reply.trim()) {
    const errorMsg =
      typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : response.status === 429
          ? "You've sent quite a few messages right now. Please pause briefly before sending another."
          : 'Aela could not respond right now. Please try again.';
    const errorCode = typeof data.code === 'string' ? data.code : undefined;

    let retryAfterSeconds: number | undefined;
    if (typeof data.retryAfterSeconds === 'number' && Number.isFinite(data.retryAfterSeconds)) {
      retryAfterSeconds = Math.max(1, Math.ceil(data.retryAfterSeconds));
    } else {
      const headerVal = response.headers.get('Retry-After');
      if (headerVal && /^\d+$/.test(headerVal.trim())) {
        retryAfterSeconds = Math.max(1, Number(headerVal.trim()));
      }
    }

    throw new AelaClientError(errorMsg, response.status, errorCode, retryAfterSeconds);
  }

  return {
    reply: data.reply.trim(),
    actions: sanitizeActionLinks(data.actions),
  };
}

