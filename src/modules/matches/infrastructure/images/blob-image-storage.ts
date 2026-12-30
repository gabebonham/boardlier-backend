import { Injectable } from '@nestjs/common';
import { del, get, put } from '@vercel/blob';
import type { ImageStorage } from '../../application/ports/image-storage.js';
import type { ImageType } from '../../domain/entities/room-image.js';

const access = 'private' as const;

const CONTENT_TYPES: Record<ImageType, string> = {
  PNG: 'image/png',
  JPEG: 'image/jpeg',
  WEBP: 'image/webp',
};

/**
 * Vercel Blob. A credencial é o token OIDC que a Vercel renova sozinha, com
 * `BLOB_STORE_ID`: não há segredo para configurar.
 */
@Injectable()
export class BlobImageStorage implements ImageStorage {
  async save(
    path: string,
    content: Uint8Array,
    type: ImageType,
  ): Promise<void> {
    await put(path, Buffer.from(content), {
      access,
      contentType: CONTENT_TYPES[type],
      allowOverwrite: true,
    });
  }

  async read(path: string): Promise<Uint8Array | null> {
    const file = await get(path, { access });
    if (file?.statusCode !== 200) return null;
    return new Uint8Array(await new Response(file.stream).arrayBuffer());
  }

  async remove(paths: readonly string[]): Promise<void> {
    if (paths.length > 0) await del([...paths]);
  }
}
