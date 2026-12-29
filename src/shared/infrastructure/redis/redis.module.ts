import { Global, Module } from '@nestjs/common';
import { CLUSTER_BUS } from '../../application/cluster-bus.js';
import { SHARED_COUNTER } from '../../application/shared-counter.js';
import { RedisClusterBus } from './redis-cluster-bus.js';
import { RedisSharedCounter } from './redis-shared-counter.js';
import { RedisService } from './redis.service.js';

/** Global: a apresentação usa as interfaces sem conhecer a infraestrutura. */
@Global()
@Module({
  providers: [
    RedisService,
    { provide: CLUSTER_BUS, useClass: RedisClusterBus },
    { provide: SHARED_COUNTER, useClass: RedisSharedCounter },
  ],
  exports: [RedisService, CLUSTER_BUS, SHARED_COUNTER],
})
export class RedisModule {}
