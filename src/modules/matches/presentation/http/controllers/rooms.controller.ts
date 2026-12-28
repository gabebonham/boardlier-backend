import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../../../../shared/application/authenticated-user.js';
import {
  CurrentUser,
  Roles,
} from '../../../../../shared/presentation/auth/auth.guard.js';
import { ApiEnvelope } from '../../../../../shared/presentation/http/api-response.js';
import type { RoomOutput } from '../../../application/dtos/room.dto.js';
import { RoomsService } from '../../../application/services/rooms.service.js';
import { RoomCodeAttemptsInterceptor } from '../interceptors/room-code-attempts.interceptor.js';
import { CreateRoomRequest } from '../requests/create-room.request.js';
import { RoomResponse } from '../responses/room.response.js';

@ApiTags('rooms')
@ApiBearerAuth()
@Controller('rooms')
@Roles('player')
@UseInterceptors(RoomCodeAttemptsInterceptor)
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Post()
  @ApiEnvelope(RoomResponse, HttpStatus.CREATED)
  postRoom(
    @Body() body: CreateRoomRequest,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<RoomOutput> {
    return this.roomsService.createRoom(body, user);
  }

  @Get(':code')
  @ApiEnvelope(RoomResponse)
  getRoomByCode(
    @Param('code') code: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<RoomOutput> {
    return this.roomsService.getRoomByCode(code, user);
  }

  @Post(':code/join')
  @HttpCode(HttpStatus.OK)
  @ApiEnvelope(RoomResponse)
  postJoinRoom(
    @Param('code') code: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<RoomOutput> {
    return this.roomsService.joinRoom(code, user);
  }

  @Post(':code/start')
  @HttpCode(HttpStatus.OK)
  @ApiEnvelope(RoomResponse)
  postStartRoom(
    @Param('code') code: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<RoomOutput> {
    return this.roomsService.startRoom(code, user);
  }

  @Delete(':code/seats/:number')
  @ApiEnvelope(null)
  deleteSeat(
    @Param('code') code: string,
    @Param('number', ParseIntPipe) number: number,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.roomsService.removeSeat(code, number, user);
  }
}
