import type { ChatReader } from '../../domain/repositories/chat-message.repository.js';
import type { ChatMessageOutput, ChatState } from '../dtos/chat.dto.js';

export const CHAT_NOTIFIER = Symbol('CHAT_NOTIFIER');

export interface ChatNotifier {
  /** Só nesta instância. Para todos ou, se for privada, só para autor e destinatário. */
  sendMessage(matchId: string, message: ChatMessageOutput): void;
  sendState(reader: ChatReader, state: ChatState): void;
}
