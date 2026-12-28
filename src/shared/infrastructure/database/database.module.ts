import { Module } from '@nestjs/common';
import { HEALTH_CHECK } from '../../application/health-check.js';
import { PrismaService } from './prisma.service.js';

@Module({
  providers: [
    PrismaService,
    { provide: HEALTH_CHECK, useExisting: PrismaService },
  ],
  exports: [PrismaService, HEALTH_CHECK],
})
export class DatabaseModule {}
