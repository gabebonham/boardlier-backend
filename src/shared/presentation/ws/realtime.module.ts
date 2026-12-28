import { Module } from '@nestjs/common';
import { RealtimeServer } from './realtime-server.js';
import { WsHandler } from './ws-handler.js';

@Module({
  providers: [RealtimeServer, WsHandler],
  exports: [RealtimeServer, WsHandler],
})
export class RealtimeModule {}
