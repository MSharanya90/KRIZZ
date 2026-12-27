import { generateCompletion } from './client.js';
import { MODERATION_SYSTEM_PROMPT } from './prompts.js';

const BLOCKED_PATTERNS = [
  /\b(fuck|fucking|shit|bitch|bastard|asshole|dickhead|motherfucker|cunt|slur)\b/i,
  /\b(kill yourself|kys|go die|i will kill you|threaten)\b/i,
  /\b(nigger|faggot|retard|chink|kike)\b/i,
  /\b(free\s*crypto|click\s*here\s*to\s*win|whatsapp\s*me|telegram\s*@|buy\s*followers)\b/i,
];

const SPAM_URL_PATTERN = /(https?:\/\/\S+){2,}|bit\.ly\/\S+|tinyurl\.com\/\S+/i;

export function runFallbackModeration(text) {
  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(text)) {
      return {
        allowed: false,
        reason: 'Message blocked for abusive or inappropriate language.',
        source: 'fallback',
      };
    }
  }
  if (SPAM_URL_PATTERN.test(text)) {
    return {
      allowed: false,
      reason: 'Message blocked for suspected spam links.',
      source: 'fallback',
    };
  }
  return { allowed: true, reason: null, source: 'fallback' };
}

/**
 * Moderates chat text using fallback safety filters first, then AI moderation
 * when an AI provider is configured. Gracefully falls back when unavailable.
 */
export async function moderateChatMessage(text) {
  const localCheck = runFallbackModeration(text);
  if (!localCheck.allowed) return localCheck;

  const raw = await generateCompletion({
    systemPrompt: MODERATION_SYSTEM_PROMPT,
    userPrompt: JSON.stringify({ message: text }),
    temperature: 0,
    maxTokens: 60,
  });

  if (!raw) return localCheck;

  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return localCheck;
    const parsed = JSON.parse(jsonMatch[0]);
    if (typeof parsed.allowed === 'boolean') {
      return {
        allowed: parsed.allowed,
        reason: parsed.allowed
          ? null
          : parsed.reason || 'Message flagged by moderation policy.',
        source: 'ai',
      };
    }
  } catch {
    // Fall through to deterministic result
  }

  return localCheck;
}
