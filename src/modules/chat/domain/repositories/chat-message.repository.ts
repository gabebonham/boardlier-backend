import type {
  PageQuery,
  PageResult,
} from '../../../../shared/domain/pagination.js';
import type { ChatMessage, NewChatMessage } from '../entities/chat-message.js';

export const CHAT_MESSAGE_REPOSITORY = Symbol('CHAT_MESSAGE_REPOSITORY');

/** Toda consulta é de um assento: privada de outros nunca sai do banco. */
export interface ChatReader {
  readonly matchId: string;
  readonly seatNumber: number;
}

export interface ChatMessageFilter extends ChatReader {
  readonly afterNumber?: number | null;
  readonly beforeNumber?: number | null;
}

export interface ChatMessageRepository {
  /**
   * Sempre em ordem crescente. A primeira página traz as mais recentes, ou as
   * mais antigas quando há `afterNumber`.
   */
  findAllChatMessages(
    query: PageQuery,
    filter: ChatMessageFilter,
  ): Promise<PageResult<ChatMessage>>;
  findChatMessageByCid(
    author: ChatReader,
    cid: string,
  ): Promise<ChatMessage | null>;
  findChatMessageByNumber(number: number): Promise<ChatMessage | null>;
  countSentSince(author: ChatReader, since: Date): Promise<number>;
  findLastNumber(reader: ChatReader): Promise<number>;
  countUnread(reader: ChatReader, lastReadNumber: number): Promise<number>;
  addChatMessage(message: NewChatMessage): Promise<ChatMessage>;
  deleteChatMessagesByMatch(matchId: string): Promise<void>;
}
