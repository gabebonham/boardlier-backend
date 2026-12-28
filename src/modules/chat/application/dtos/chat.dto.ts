export interface SendChatMessageInput {
  readonly cid: string;
  readonly targetSeatNumber?: number | null;
  readonly text: string;
}

export interface ChatHistoryInput {
  readonly afterNumber?: number | null;
  readonly beforeNumber?: number | null;
  readonly page?: number | null;
  readonly limit?: number | null;
}

export interface MarkChatAsReadInput {
  readonly lastReadNumber: number;
}

export interface ChatMessageOutput {
  readonly number: number;
  readonly cid: string;
  readonly seatNumber: number;
  readonly targetSeatNumber: number | null;
  readonly text: string;
  readonly createdAt: string;
}

export interface ChatHistoryOutput {
  readonly items: readonly ChatMessageOutput[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

export interface ChatState {
  readonly messages: readonly ChatMessageOutput[];
  readonly unreadCount: number;
}
