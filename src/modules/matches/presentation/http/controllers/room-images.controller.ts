import {
  Controller,
  Get,
  Header,
  Param,
  Put,
  Req,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../../../../../shared/application/authenticated-user.js';
import {
  CurrentUser,
  Roles,
} from '../../../../../shared/presentation/auth/auth.guard.js';
import { ApiEnvelope } from '../../../../../shared/presentation/http/api-response.js';
import { Throttle } from '../../../../../shared/presentation/http/throttle.guard.js';
import { RoomImagesService } from '../../../application/services/room-images.service.js';
import type { ImageType } from '../../../domain/entities/room-image.js';

const CONTENT_TYPES: Record<ImageType, string> = {
  PNG: 'image/png',
  JPEG: 'image/jpeg',
  WEBP: 'image/webp',
};
const FILE = { schema: { type: 'string', format: 'binary' } } as const;

/** Doze celulares na mesma rede baixando 200 imagens cada um = 2.400. */
const IMAGES_PER_MINUTE = 3_000;

@ApiTags('rooms')
@ApiBearerAuth()
@Controller('rooms/:code/images/:key')
@Roles('player')
export class RoomImagesController {
  constructor(private readonly roomImages: RoomImagesService) {}

  @Put()
  @Throttle(IMAGES_PER_MINUTE, { isLocal: true })
  @ApiConsumes(...Object.values(CONTENT_TYPES))
  @ApiBody(FILE)
  @ApiEnvelope(null)
  putRoomImage(
    @Param('code') code: string,
    @Param('key') key: string,
    @Req() request: Request,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    const body: unknown = request.body;
    // Sem um `Content-Type` de imagem, o corpo não chega como arquivo.
    const content = Buffer.isBuffer(body) ? body : Buffer.alloc(0);
    return this.roomImages.uploadRoomImage(code, key, content, user);
  }

  @Get()
  @Throttle(IMAGES_PER_MINUTE, { isLocal: true })
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({
    content: Object.fromEntries(
      Object.values(CONTENT_TYPES).map((type) => [type, FILE]),
    ),
  })
  async getRoomImage(
    @Param('code') code: string,
    @Param('key') key: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StreamableFile> {
    const { type, content } = await this.roomImages.downloadRoomImage(
      code,
      key,
      user,
    );
    return new StreamableFile(content, {
      type: CONTENT_TYPES[type],
      length: content.length,
    });
  }
}
