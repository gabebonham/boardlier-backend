import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../../../../../shared/presentation/auth/auth.guard.js';
import { CronGuard } from '../../../../../shared/presentation/http/cron.guard.js';
import { RoomImagesService } from '../../../application/services/room-images.service.js';
import { RoomsService } from '../../../application/services/rooms.service.js';

/** Fora do contrato e do Swagger: só o cron da Vercel chama, sempre com GET. */
@ApiExcludeController()
@Controller('internal/maintenance')
export class MaintenanceController {
  constructor(
    private readonly rooms: RoomsService,
    private readonly images: RoomImagesService,
  ) {}

  @Get()
  @Public()
  @UseGuards(CronGuard)
  async getMaintenance(): Promise<void> {
    await this.images.deleteLeftoverImages();
    await this.rooms.expireIdleRooms(new Date());
  }
}
