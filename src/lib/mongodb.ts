import { Collection, Db, MongoClient, ObjectId } from "mongodb";
import type {
  MemoryLocation,
  MemoryPalette,
  MemorySong,
  Mood,
} from "@/types/memory";

/**
 * MongoDB document shapes for the two-bucket storage architecture:
 * - Bucket 1 (`memories`): Lightweight metadata for fast cursor pagination.
 * - Bucket 2 (`picture_blobs`): Content-addressed (SHA-256) encoded image strings.
 */
export interface MemoryDocument {
  _id?: ObjectId;
  pictureHash: string;
  blurDataUrl: string;
  thoughts: string;
  capturedAt: Date;
  location?: MemoryLocation;
  song?: MemorySong;
  palette: MemoryPalette;
  mood?: Mood;
  createdAt: Date;
}

export interface PictureBlobDocument {
  _id?: ObjectId;
  hash: string;
  encodedData: string;
  mimeType: "image/webp" | "image/jpeg";
  sizeBytes: number;
  width: number;
  height: number;
  createdAt: Date;
}

export interface UserDocument {
  _id?: ObjectId;
  username: string;
  /** Salted scrypt hash stored as `scrypt$<saltHex>$<derivedKeyHex>`. */
  passwordHash: string;
  createdAt: Date;
  updatedAt: Date;
}

interface GlobalMongoCache {
  clientPromise?: Promise<MongoClient>;
  indexesReady?: boolean;
}

const globalForMongo = globalThis as typeof globalThis & {
  __keepsakeMongo?: GlobalMongoCache;
};

const mongoCache: GlobalMongoCache =
  globalForMongo.__keepsakeMongo ?? (globalForMongo.__keepsakeMongo = {});

/**
 * Returns a singleton MongoClient configured with M0-safe connection pool limits
 * so dev hot-reloads and serverless bursts never exhaust MongoDB Atlas's 500
 * connection cap.
 */
async function getMongoClient(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error(
      "MONGODB_URI is not set. Add it to .env.local to connect to MongoDB.",
    );
  }

  if (!mongoCache.clientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 5,
      minPoolSize: 0,
      maxIdleTimeMS: 10_000,
      serverSelectionTimeoutMS: 10_000,
    });
    // Clear the cached promise on failure so a transient cold-start error
    // doesn't permanently poison this serverless container.
    mongoCache.clientPromise = client.connect().catch((err) => {
      mongoCache.clientPromise = undefined;
      throw err;
    });
  }

  return mongoCache.clientPromise;
}

/**
 * Returns the configured MongoDB database instance and ensures required indexes
 * exist once per process lifecycle.
 */
export async function getDatabase(): Promise<Db> {
  const client = await getMongoClient();
  const dbName = process.env.MONGODB_DB || "keepsake_diary";
  const db = client.db(dbName);

  if (!mongoCache.indexesReady) {
    await ensureIndexes(db);
    mongoCache.indexesReady = true;
  }

  return db;
}

/**
 * Creates indexes supporting cursor pagination, orphan cleanup, and
 * content-addressed deduplication.
 */
async function ensureIndexes(db: Db): Promise<void> {
  const memories = db.collection<MemoryDocument>("memories");
  const pictureBlobs = db.collection<PictureBlobDocument>("picture_blobs");
  const users = db.collection<UserDocument>("users");

  await Promise.all([
    memories.createIndex({ capturedAt: -1, _id: -1 }),
    memories.createIndex({ pictureHash: 1 }),
    pictureBlobs.createIndex({ hash: 1 }, { unique: true }),
    users.createIndex({ username: 1 }, { unique: true }),
  ]);
}

export async function getMemoriesCollection(): Promise<
  Collection<MemoryDocument>
> {
  const db = await getDatabase();
  return db.collection<MemoryDocument>("memories");
}

export async function getPictureBlobsCollection(): Promise<
  Collection<PictureBlobDocument>
> {
  const db = await getDatabase();
  return db.collection<PictureBlobDocument>("picture_blobs");
}

export async function getUsersCollection(): Promise<Collection<UserDocument>> {
  const db = await getDatabase();
  return db.collection<UserDocument>("users");
}
