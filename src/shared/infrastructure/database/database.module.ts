import { Module } from '@nestjs/common';
import { EXCLUSIVE_RUNNER } from '../../application/exclusive-runner.js';
import { HEALTH_CHECK } from '../../application/health-check.js';
import { PrismaExclusiveRunner } from './prisma-exclusive-runner.js';
import { PrismaService } from './prisma.service.js';

@Module({
  providers: [
    PrismaService,
    { provide: HEALTH_CHECK, useExisting: PrismaService },
    { provide: EXCLUSIVE_RUNNER, useClass: PrismaExclusiveRunner },
  ],
  exports: [PrismaService, HEALTH_CHECK, EXCLUSIVE_RUNNER],
})
export class DatabaseModule {}
