import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Asset, Scene, Settings } from '../types';

interface OninonDatabase extends DBSchema {
  assets: { key: string; value: Asset };
  scenes: { key: string; value: Scene };
  meta: { key: string; value: unknown };
}

const DB_NAME = 'oninon';
const DB_VERSION = 1;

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
