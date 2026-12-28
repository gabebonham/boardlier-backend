import type { ChatReadMarker } from '../entities/chat-read-marker.js';

export const CHAT_READ_MARKER_REPOSITORY = Symbol(
  'CHAT_READ_MARKER_REPOSITORY',
);

export interface ChatReadMarkerRepository {
  findChatReadMarker(
    matchId: string,
    seatNumber: number,
  ): Promise<ChatReadMarker | null>;
  saveChatReadMarker(marker: ChatReadMarker): Promise<void>;
  deleteChatReadMarkersByMatch(matchId: string): Promise<void>;
}
