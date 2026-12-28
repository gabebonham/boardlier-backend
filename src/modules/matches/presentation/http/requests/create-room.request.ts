import { IsDefined } from 'class-validator';
import {
  BooleanField,
  ObjectField,
} from '../../../../../shared/presentation/http/fields.js';
import { GameDataDto } from './game-data.request.js';

export class CreateRoomRequest {
  @IsDefined()
  @ObjectField(() => GameDataDto)
  readonly game: GameDataDto;

  @BooleanField()
  readonly isFirstPlayerRandom: boolean;
}
