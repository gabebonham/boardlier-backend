import {
  ImagesTooLargeError,
  InvalidImageError,
} from '../errors/room.errors.js';

export const IMAGE_TYPES = ['PNG', 'JPEG', 'WEBP'] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

export interface RoomImage {
  readonly key: string;
  readonly type: ImageType;
  readonly sizeBytes: number;
}

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_ROOM_IMAGE_BYTES = 20 * 1024 * 1024;

const hasBytes = (
  content: Uint8Array,
  start: number,
  expected: readonly number[],
): boolean => expected.every((byte, i) => content[start + i] === byte);

/** Pelo começo do arquivo: o tipo que o cliente declara não é confiável. */
function detectType(content: Uint8Array): ImageType | null {
  if (hasBytes(content, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'PNG';
  }
  if (hasBytes(content, 0, [0xff, 0xd8, 0xff])) return 'JPEG';
  // "RIFF", 4 bytes de tamanho e "WEBP"
  const isWebp =
    hasBytes(content, 0, [0x52, 0x49, 0x46, 0x46]) &&
    hasBytes(content, 8, [0x57, 0x45, 0x42, 0x50]);
  return isWebp ? 'WEBP' : null;
}

/** BR-029 */
export function createRoomImage(key: string, content: Uint8Array): RoomImage {
  const type = detectType(content);
  if (!type || content.length > MAX_IMAGE_BYTES) throw new InvalidImageError();
  return { key, type, sizeBytes: content.length };
}

/** BR-030. Reenviar uma imagem troca a anterior, então ela não conta. */
export function assertImagesFit(
  current: readonly RoomImage[],
  added: RoomImage,
): void {
  const total = current
    .filter(({ key }) => key !== added.key)
    .reduce((sum, { sizeBytes }) => sum + sizeBytes, added.sizeBytes);
  if (total > MAX_ROOM_IMAGE_BYTES) throw new ImagesTooLargeError();
}
