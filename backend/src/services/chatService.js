import { AppError } from '../middleware/errorHandler.js';
import { moderateChatMessage } from './ai/moderation.js';

export function createChatService(store, { onChatMessage } = {}) {
  async function listMessages(matchId, limit = 50) {
    const match = await store.getMatchById(matchId);
    if (!match) {
      throw new AppError(404, `Match "${matchId}" was not found.`, 'MATCH_NOT_FOUND');
    }
    return store.getChatMessages(matchId, limit);
  }

  async function postMessage({ matchId, user, text }) {
    const match = await store.getMatchById(matchId);
    if (!match) {
      throw new AppError(404, `Match "${matchId}" was not found.`, 'MATCH_NOT_FOUND');
    }

    const cleaned = text.trim();
    if (!cleaned) {
      throw new AppError(400, 'Message cannot be empty.', 'EMPTY_MESSAGE');
    }
    if (cleaned.length > 280) {
      throw new AppError(400, 'Message must be 280 characters or fewer.', 'MESSAGE_TOO_LONG');
    }

    // Moderate before persisting or broadcasting
    const moderation = await moderateChatMessage(cleaned);
    if (!moderation.allowed) {
      throw new AppError(
        422,
        moderation.reason || 'Your message was rejected by moderation.',
        'MODERATION_REJECTED'
      );
    }

    const message = await store.createChatMessage({
      matchId,
      userId: user.id,
      userName: user.name,
      text: cleaned,
    });

    if (onChatMessage) {
      onChatMessage(matchId, message);
    }

    return message;
  }

  return { listMessages, postMessage };
}
