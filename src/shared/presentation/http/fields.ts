import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

/** Cada decorator junta a validação e o Swagger de um tipo do contrato. */
interface FieldOptions {
  readonly optional?: boolean;
}

interface RangeOptions extends FieldOptions {
  readonly min?: number;
  readonly max?: number;
}

const INT_MAX = 2_147_483_647;

const presence = ({ optional = false }: FieldOptions) => ({
  api: { required: !optional, nullable: optional },
  rules: optional ? [IsOptional()] : [],
});

export const StringField = (options: RangeOptions = {}) => {
  const { api, rules } = presence(options);
  const { min = 0, max = 200 } = options;
  return applyDecorators(
    ApiProperty({ ...api, type: String, minLength: min, maxLength: max }),
    ...rules,
    IsString(),
    MinLength(min),
    MaxLength(max),
  );
};

/** Texto sem espaços nas pontas: só espaço não conta como preenchido. */
export const TrimmedField = (options: RangeOptions = {}) =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim() : value,
    ),
    StringField(options),
  );

export const IntField = (options: RangeOptions = {}) => {
  const { api, rules } = presence(options);
  const { min = 0, max = INT_MAX } = options;
  return applyDecorators(
    ApiProperty({ ...api, type: 'integer', minimum: min, maximum: max }),
    ...rules,
    IsInt(),
    Min(min),
    Max(max),
  );
};

export const NumberField = (options: RangeOptions = {}) => {
  const { api, rules } = presence(options);
  const { min = 0, max = INT_MAX } = options;
  return applyDecorators(
    ApiProperty({ ...api, type: Number, minimum: min, maximum: max }),
    ...rules,
    IsNumber(),
    Min(min),
    Max(max),
  );
};

export const BooleanField = (options: FieldOptions = {}) => {
  const { api, rules } = presence(options);
  return applyDecorators(
    ApiProperty({ ...api, type: Boolean }),
    ...rules,
    IsBoolean(),
  );
};

export const UuidField = (options: FieldOptions = {}) => {
  const { api, rules } = presence(options);
  return applyDecorators(
    ApiProperty({ ...api, type: String, format: 'uuid' }),
    ...rules,
    IsUUID(),
  );
};

export const EnumField = (
  values: readonly string[],
  options: FieldOptions = {},
) => {
  const { api, rules } = presence(options);
  return applyDecorators(
    ApiProperty({ ...api, type: String, enum: [...values] }),
    ...rules,
    IsIn(values),
  );
};

export const DateTimeField = (options: FieldOptions = {}) =>
  ApiProperty({
    ...presence(options).api,
    type: String,
    format: 'date-time',
  });

export const ObjectField = (type: () => new () => object) =>
  applyDecorators(ApiProperty({ type }), ValidateNested(), Type(type));

export const ListField = (type: () => new () => object, max: number) =>
  applyDecorators(
    ApiProperty({ type, isArray: true, maxItems: max }),
    IsArray(),
    ArrayMaxSize(max),
    ValidateNested({ each: true }),
    Type(type),
  );

/** Só para respostas. */
export const StringListField = () => ApiProperty({ type: [String] });
