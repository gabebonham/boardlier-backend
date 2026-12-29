import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../../../../../shared/presentation/auth/auth.guard.js';
import { CronGuard } from '../../../../../shared/presentation/http/cron.guard.js';
import { RoomsService } from '../../../application/services/rooms.service.js';

/** Fora do contrato e do Swagger: só o cron da Vercel chama, sempre com GET. */
@ApiExcludeController()
@Controller('internal/maintenance')
export class MaintenanceController {
  constructor(private readonly rooms: RoomsService) {}

  @Get()
  @Public()
  @UseGuards(CronGuard)
  async getMaintenance(): Promise<void> {
    await this.rooms.expireIdleRooms(new Date());
  }
}
