import type { ImageType } from '../../domain/entities/room-image.js';

export const IMAGE_STORAGE = Symbol('IMAGE_STORAGE');

/** Onde ficam os arquivos. O banco guarda só a lista deles. */
export interface ImageStorage {
  /** Substitui o arquivo que já estiver no caminho. */
  save(path: string, content: Uint8Array, type: ImageType): Promise<void>;
  read(path: string): Promise<Uint8Array | null>;
  /** Caminho que não existe não é erro. */
  remove(paths: readonly string[]): Promise<void>;
}
