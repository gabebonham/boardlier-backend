import { applyDecorators, HttpStatus, type Type } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiResponse as SwaggerResponse,
  getSchemaPath,
} from '@nestjs/swagger';

export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  error: string | null;
  errorCode: string | null;
  statusCode: number;
}

const envelope = (data: object, status: number) => ({
  schema: {
    required: ['success', 'data', 'error', 'errorCode', 'statusCode'],
    properties: {
      success: { type: 'boolean', example: true },
      data,
      error: { type: 'string', nullable: true, example: null },
      errorCode: { type: 'string', nullable: true, example: null },
      statusCode: { type: 'integer', example: status },
    },
  },
});

/** `null` documenta resposta sem dado (`data: null`). */
export const ApiEnvelope = (
  model: Type | null,
  status: number = HttpStatus.OK,
) =>
  applyDecorators(
    ...(model ? [ApiExtraModels(model)] : []),
    SwaggerResponse({
      status,
      ...envelope(
        model
          ? { $ref: getSchemaPath(model) }
          : { type: 'object', nullable: true, example: null },
        status,
      ),
    }),
  );

export const ApiPaginatedEnvelope = (model: Type) =>
  applyDecorators(
    ApiExtraModels(model),
    SwaggerResponse({
      status: HttpStatus.OK,
      ...envelope(
        {
          type: 'object',
          required: ['items', 'total', 'page', 'limit'],
          properties: {
            items: { type: 'array', items: { $ref: getSchemaPath(model) } },
            total: { type: 'integer' },
            page: { type: 'integer' },
            limit: { type: 'integer' },
          },
        },
        HttpStatus.OK,
      ),
    }),
  );
