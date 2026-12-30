import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Injectable } from '@nestjs/common';
import type { ImageStorage } from '../../application/ports/image-storage.js';

const isMissing = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

/** Pasta local, para desenvolvimento e para um servidor só. */
@Injectable()
export class FileImageStorage implements ImageStorage {
  constructor(private readonly folder: string) {}

  async save(path: string, content: Uint8Array): Promise<void> {
    const file = join(this.folder, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  }

  async read(path: string): Promise<Uint8Array | null> {
    try {
      return await readFile(join(this.folder, path));
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async remove(paths: readonly string[]): Promise<void> {
    await Promise.all(
      paths.map((path) => rm(join(this.folder, path), { force: true })),
    );
  }
}
