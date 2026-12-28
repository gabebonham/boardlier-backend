import type { ChatMessage } from '../../domain/entities/chat-message.js';
import type { ChatMessageOutput } from '../dtos/chat.dto.js';

export const toChatMessageOutput = (
  message: ChatMessage,
): ChatMessageOutput => ({
  number: message.number,
  cid: message.cid,
  seatNumber: message.seatNumber,
  targetSeatNumber: message.targetSeatNumber,
  text: message.text,
  createdAt: message.createdAt.toISOString(),
});
