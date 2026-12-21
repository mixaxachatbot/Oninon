import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Asset, Scene, Settings } from '../types';

interface OninonDatabase extends DBSchema {
  assets: { key: string; value: Asset };
  scenes: { key: string; value: Scene };
  meta: { key: string; value: unknown };
  previews: { key: string; value: string };
}

const DB_NAME = 'oninon';
const DB_VERSION = 2;

let databasePromise: Promise<IDBPDatabase<OninonDatabase>> | null = null;

function getDatabase(): Promise<IDBPDatabase<OninonDatabase>> {
  if (!databasePromise) {
    databasePromise = openDB<OninonDatabase>(DB_NAME, DB_VERSION, {
      upgrade(database) {
        if (!database.objectStoreNames.contains('assets')) {
          database.createObjectStore('assets', { keyPath: 'id' });
        }
        if (!database.objectStoreNames.contains('scenes')) {
          database.createObjectStore('scenes', { keyPath: 'id' });
        }
        if (!database.objectStoreNames.contains('meta')) {
          database.createObjectStore('meta');
        }
        if (!database.objectStoreNames.contains('previews')) {
          database.createObjectStore('previews');
        }
      },
    });
  }
  return databasePromise;
}

export async function loadAssets(): Promise<Asset[]> {
  const database = await getDatabase();
  const rows = await database.getAll('assets');
  return rows
    .filter(
      (row): row is Asset =>
        Boolean(
          row &&
            typeof row.id === 'string' &&
            typeof row.name === 'string' &&
            typeof row.dataUrl === 'string' &&
            row.dataUrl.startsWith('data:image/'),
        ),
    )
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function storeAsset(asset: Asset): Promise<void> {
  const database = await getDatabase();
  await database.put('assets', asset);
}

export async function removeAsset(id: string): Promise<void> {
  const database = await getDatabase();
  await database.delete('assets', id);
}

export async function loadRawScenes(): Promise<unknown[]> {
  const database = await getDatabase();
  return database.getAll('scenes');
}

export async function storeScene(scene: Scene): Promise<void> {
  const database = await getDatabase();
  await database.put('scenes', scene);
}

export async function removeScene(id: string): Promise<void> {
  const database = await getDatabase();
  await database.delete('scenes', id);
}

export async function loadSettings(): Promise<Partial<Settings>> {
  const database = await getDatabase();
  const value = await database.get('meta', 'settings');
  return value && typeof value === 'object' ? (value as Partial<Settings>) : {};
}

export async function storeSettings(settings: Settings): Promise<void> {
  const database = await getDatabase();
  await database.put('meta', settings, 'settings');
}

/** Cached preview images for scene cards, keyed by the scene look. */
export async function loadPreviews(): Promise<Record<string, string>> {
  const database = await getDatabase();
  const [keys, values] = await Promise.all([
    database.getAllKeys('previews'),
    database.getAll('previews'),
  ]);
  const map: Record<string, string> = {};
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    const value = values[index];
    if (typeof key === 'string' && typeof value === 'string') map[key] = value;
  }
  return map;
}

export async function storePreview(key: string, dataUrl: string): Promise<void> {
  const database = await getDatabase();
  await database.put('previews', dataUrl, key);
}

/** Remove every cached card preview and return how many were stored. */
export async function clearPreviews(): Promise<number> {
  const database = await getDatabase();
  const count = await database.count('previews');
  await database.clear('previews');
  return count;
}
