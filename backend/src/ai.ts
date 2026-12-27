import fs from 'node:fs';
import path from 'node:path';
import OpenAI from 'openai';
import {
  DEFAULT_MODEL_CANDIDATES,
  REMIX_TEMPERATURE,
  PROBE_TEMPERATURE,
  PROBE_MAX_TOKENS,
  PROBE_SYSTEM_PROMPT,
  PROBE_USER_PROMPT,
  PROBE_OK_PATTERN,
  REMIX_USER_INSTRUCTION,
  BASE_PROMPT,
  REMIX_MAX_TOKENS,
  REMIX_DEADLINE_MS,
  OPENAI_TIMEOUT_MS,
} from './constants.js';

// Derived paths and caches
const personasDir = path.resolve(process.cwd(), 'src', 'personas');
let cachedModel: string | null = null;

// Remove accidental leading or trailing '---' separators and surrounding whitespace/BOM
const cleanRemix = (s: string): string => {
  return s
    .replace(/^(?:\uFEFF)?\s*---\s*\n?/, '') // strip leading '---' line
    .replace(/\n?\s*---\s*$/, '') // strip trailing '---' line
    .trim();
};

const getModelCandidates = (): string[] => {
  const fromEnv = process.env['OPENAI_MODEL']?.trim();
  // The model that last worked goes first
  const base = [cachedModel, fromEnv, ...DEFAULT_MODEL_CANDIDATES].filter((m) => !!m) as string[];
  return Array.from(new Set(base));
};

export const listPersonas = (): string[] => {
  try {
    return fs
      .readdirSync(personasDir)
      .filter((f) => f.endsWith('.md'))
      .map((f) => path.basename(f, '.md'))
      .sort();
  } catch {
    return [];
  }
};

// Persona names come from the request body, so only plain file names inside personasDir qualify
const PERSONA_NAME = /^[A-Za-z0-9_-]+$/;

export const loadPersona = (name: string): string | null => {
  if (!PERSONA_NAME.test(name)) return null;
  const file = path.resolve(personasDir, `${name}.md`);
  if (path.dirname(file) !== personasDir) return null;
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};

type Message = { role: 'system' | 'user' | 'assistant'; content: string };

const createClient = (apiKey: string): OpenAI =>
  new OpenAI({ apiKey, timeout: OPENAI_TIMEOUT_MS, maxRetries: 1 });

// Shared wrapper for chat.completions.create
const runChatCompletion = async (
  client: OpenAI,
  model: string,
  messages: Message[],
  options: { temperature: number; maxTokens: number },
): Promise<{ text: string; cutOff: boolean }> => {
  const res = await client.chat.completions.create({
    model,
    messages,
    temperature: options.temperature,
    max_tokens: options.maxTokens,
  });
  const choice = res.choices[0];
  return { text: choice?.message.content ?? '', cutOff: choice?.finish_reason === 'length' };
};

// Errors that another model would only repeat: a bad key, or no credit left
const isFinal = (e: unknown): boolean =>
  e instanceof OpenAI.APIError && (e.status === 401 || e.code === 'insufficient_quota');

const buildRemixMessages = (personaPrompt: string, content: string): Message[] => [
  { role: 'system', content: BASE_PROMPT },
  { role: 'system', content: personaPrompt },
  {
    role: 'user',
    content: `${REMIX_USER_INSTRUCTION}\n\n---\n${content}`,
  },
];

export const remixContent = async (content: string, persona: string): Promise<string> => {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error(`OPENAI_API_KEY is not configured`);
  const prompt = loadPersona(persona);
  if (!prompt) throw new Error('Persona not found');

  const client = createClient(apiKey);
  const deadline = Date.now() + REMIX_DEADLINE_MS;
  const errors: string[] = [];
  for (const model of getModelCandidates()) {
    if (Date.now() + OPENAI_TIMEOUT_MS / 2 > deadline) break;
    try {
      const { text, cutOff } = await runChatCompletion(
        client,
        model,
        buildRemixMessages(prompt, content),
        { temperature: REMIX_TEMPERATURE, maxTokens: REMIX_MAX_TOKENS },
      );
      if (text && !cutOff) {
        cachedModel = model; // remember working model
        return cleanRemix(text);
      }
      // Saving a cut-off answer would drop the end of the note
      errors.push(`Model ${model} returned ${text ? 'a cut-off answer' : 'empty content'}.`);
    } catch (e) {
      errors.push(`Model ${model} failed: ${e instanceof Error ? e.message : String(e)}`);
      if (model === cachedModel) cachedModel = null;
      if (isFinal(e)) break;
    }
  }
  throw new Error(`No model answered. Details: ${errors.join(' | ')}`);
};

export const probeOpenAI = async (): Promise<{
  ok: boolean;
  model?: string;
  sample?: string;
  error?: string;
}> => {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return { ok: false, error: `Missing OPENAI_API_KEY` };
  const client = createClient(apiKey);
  const errors: string[] = [];
  for (const model of getModelCandidates()) {
    try {
      const { text } = await runChatCompletion(
        client,
        model,
        [
          { role: 'system', content: BASE_PROMPT },
          { role: 'system', content: PROBE_SYSTEM_PROMPT },
          { role: 'user', content: PROBE_USER_PROMPT },
        ],
        { temperature: PROBE_TEMPERATURE, maxTokens: PROBE_MAX_TOKENS },
      );
      if (PROBE_OK_PATTERN.test(text)) {
        cachedModel = model;
        return { ok: true, model, sample: text };
      }
      errors.push(`Model ${model} unexpected output: ${text}`);
    } catch (e) {
      errors.push(`${model}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { ok: false, error: errors.join(' | ') };
};

// /api/ai/health spends OpenAI credit, so one probe result (even a failure) is reused for a while
// and concurrent callers share the call in flight.
export const PROBE_CACHE_MS = Number(process.env.AI_HEALTH_CACHE_MS ?? 5 * 60 * 1000);

type ProbeResult = Awaited<ReturnType<typeof probeOpenAI>>;

export const createCachedProbe = (
  probe: () => Promise<ProbeResult>,
  ttlMs: number,
  now: () => number = Date.now,
) => {
  let cached: { at: number; result: ProbeResult } | null = null;
  let inFlight: Promise<ProbeResult> | null = null;
  return (): Promise<ProbeResult> => {
    if (cached && now() - cached.at < ttlMs) return Promise.resolve(cached.result);
    inFlight ??= probe()
      .then((result) => {
        cached = { at: now(), result };
        return result;
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };
};

export const probeOpenAICached = createCachedProbe(probeOpenAI, PROBE_CACHE_MS);
