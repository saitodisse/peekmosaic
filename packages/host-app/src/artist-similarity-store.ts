const DATABASE_NAME = 'peekmosaic-artist-similarity';
const DATABASE_VERSION = 1;
const STORE_NAME = 'datasets';
const DATASET_KEY = 'full';

export interface StoredArtistSimilarity {
  fileName: string;
  importedAt: string;
  json: string;
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Não foi possível abrir o armazenamento local.'));
  });
}

function finish(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('A gravação local foi cancelada.'));
    transaction.onerror = () => reject(transaction.error ?? new Error('Não foi possível gravar a matriz.'));
  });
}

export async function readStoredArtistSimilarity(): Promise<StoredArtistSimilarity | null> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).get(DATASET_KEY);
    const record = await new Promise<StoredArtistSimilarity | undefined>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result as StoredArtistSimilarity | undefined);
      request.onerror = () => reject(request.error ?? new Error('Não foi possível ler a matriz salva.'));
    });
    await finish(transaction);
    return record ?? null;
  } finally {
    database.close();
  }
}

export async function saveArtistSimilarity(record: StoredArtistSimilarity): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).put(record, DATASET_KEY);
    await finish(transaction);
  } finally {
    database.close();
  }
}

export async function removeArtistSimilarity(): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).delete(DATASET_KEY);
    await finish(transaction);
  } finally {
    database.close();
  }
}
