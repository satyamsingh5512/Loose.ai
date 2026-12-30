/**
 * Groq adapter. Groq serves an OpenAI-compatible API; the runner bridges it to the
 * agent SDK with a local proxy (packages/runner/src/providers/groqProxy.ts).
 * Key validation uses `GET /models`, which consumes no tokens.
 */
import {
  API_KEY_VALIDATION_TIMEOUT_MS,
  computeCostUsd,
  GROQ_API_BASE,
  modelsForProvider,
  PROVIDER_KEY_ENV,
} from '@loose/shared';
import type { KeyValidationResult, ModelInfo, ProviderAdapter, TokenUsage } from './adapter';

export const GROQ_MODELS: readonly ModelInfo[] = Object.freeze(
  modelsForProvider('groq').map((m) =>
    Object.freeze({
      id: m.id,
      displayName: m.displayName,
      contextWindow: 131_072,
      inputPerMTokUsd: m.inputUsdPerMTok,
      outputPerMTokUsd: m.outputUsdPerMTok,
      cacheReadPerMTokUsd: m.cacheReadUsdPerMTok,
    }),
  ),
);

export interface GroqAdapterOptions {
  fetch?: typeof fetch;
  baseUrl?: string;
  timeoutMs?: number;
}

export class GroqAdapter implements ProviderAdapter {
  readonly id = 'groq' as const;
  readonly #fetch: typeof fetch;
  readonly #baseUrl: string;
  readonly #timeoutMs: number;

  constructor(opts: GroqAdapterOptions = {}) {
    this.#fetch = opts.fetch ?? globalThis.fetch;
    this.#baseUrl = (opts.baseUrl ?? GROQ_API_BASE).replace(/\/+$/, '');
    this.#timeoutMs = opts.timeoutMs ?? API_KEY_VALIDATION_TIMEOUT_MS;
  }

  listModels(): readonly ModelInfo[] {
    return GROQ_MODELS;
  }

  async validateKey(apiKey: string): Promise<KeyValidationResult> {
    let res: Response;
    try {
      res = await this.#fetch(`${this.#baseUrl}/models`, {
        method: 'GET',
        headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json' },
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
    } catch (err) {
      const name = (err as { name?: string } | null)?.name;
      if (name === 'TimeoutError' || name === 'AbortError') {
        return {
          ok: false,
          reason: 'timeout',
          devMessage: `Groq did not answer within ${this.#timeoutMs}ms`,
        };
      }
      return { ok: false, reason: 'network', devMessage: 'Network error reaching Groq' };
    }
    // Drain the body; only the provider's error *code* is reported, never echoed content.
    const errorCode = await readErrorCode(res);
    const status = res.status;
    const detail = `Groq ${status}${errorCode ? ` ${errorCode}` : ''}`;
    if (res.ok) return { ok: true };
    if (status === 401)
      return { ok: false, reason: 'invalid', httpStatus: status, devMessage: detail };
    if (status === 403)
      return { ok: false, reason: 'permission', httpStatus: status, devMessage: detail };
    if (status === 429)
      return { ok: false, reason: 'rate_limited', httpStatus: status, devMessage: detail };
    if (status === 503 || status === 529) {
      return { ok: false, reason: 'overloaded', httpStatus: status, devMessage: detail };
    }
    return { ok: false, reason: 'server_error', httpStatus: status, devMessage: detail };
  }

  estimateCost(model: string, usage: TokenUsage): number {
    return computeCostUsd(model, {
      in: usage.tokensIn,
      out: usage.tokensOut,
      ...(usage.cacheRead !== undefined ? { cacheRead: usage.cacheRead } : {}),
    });
  }

  toAgentEnv(apiKey: string): Record<string, string> {
    return { [PROVIDER_KEY_ENV.groq]: apiKey };
  }
}

async function readErrorCode(res: Response): Promise<string | undefined> {
  try {
    const text = await res.text();
    if (res.ok || !text) return undefined;
    const json = JSON.parse(text) as { error?: { code?: unknown; type?: unknown } };
    const c = json.error?.code ?? json.error?.type;
    return typeof c === 'string' && /^[a-z_]{1,64}$/.test(c) ? c : undefined;
  } catch {
    return undefined;
  }
}
