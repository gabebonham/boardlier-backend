import { Body, Controller, HttpStatus, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../../../../shared/presentation/auth/auth.guard.js';
import { ApiEnvelope } from '../../../../../shared/presentation/http/api-response.js';
import { Throttle } from '../../../../../shared/presentation/http/throttle.guard.js';
import type { GuestSessionOutput } from '../../../application/dtos/guest.dto.js';
import { GuestsService } from '../../../application/services/guests.service.js';
import { CreateGuestRequest } from '../requests/create-guest.request.js';
import { GuestSessionResponse } from '../responses/guest-session.response.js';

@ApiTags('guests')
@Controller('guests')
export class GuestsController {
  constructor(private readonly guestsService: GuestsService) {}

  @Post()
  @Public()
  @Throttle(60)
  @ApiEnvelope(GuestSessionResponse, HttpStatus.CREATED)
  postGuest(@Body() body: CreateGuestRequest): Promise<GuestSessionOutput> {
    return this.guestsService.createGuest(body);
  }
}
