import { ApiProperty } from '@nestjs/swagger';

export class GuestSessionResponse {
  @ApiProperty({ format: 'uuid' })
  readonly id: string;

  @ApiProperty()
  readonly name: string;

  @ApiProperty({ description: 'JWT usado no REST e no socket.' })
  readonly accessToken: string;
}
