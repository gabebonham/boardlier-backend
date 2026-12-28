import {
  Controller,
  Get,
  Inject,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import { HEALTH_CHECK } from '../../application/health-check.js';
import type { HealthCheck } from '../../application/health-check.js';
import { Public } from '../auth/auth.guard.js';
import { ApiEnvelope } from './api-response.js';

export class HealthResponse {
  @ApiProperty({ example: 'ok' })
  readonly status: string;
}

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(@Inject(HEALTH_CHECK) private readonly health: HealthCheck) {}

  @Get()
  @Public()
  @ApiEnvelope(HealthResponse)
  async getHealth(): Promise<HealthResponse> {
    if (!(await this.health.isHealthy())) {
      throw new ServiceUnavailableException('Banco de dados indisponível');
    }
    return { status: 'ok' };
  }
}
