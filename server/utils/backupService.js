const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { AppError } = require('../middleware/errorHandler');

const BACKUP_DIR = path.join(__dirname, '..', 'backups');

const ensureBackupDir = () => {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
};

/**
 * Create a full JSON snapshot of all Mongoose model collections.
 */
const createDatabaseBackup = async (actorId = null) => {
  ensureBackupDir();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `backup-${timestamp}.json`;
  const filePath = path.join(BACKUP_DIR, fileName);

  const collections = {};
  const counts = {};
  for (const [modelName, Model] of Object.entries(mongoose.models)) {
    const docs = await Model.find({}).lean();
    collections[modelName] = docs;
    counts[modelName] = docs.length;
  }

  const payload = {
    version: '1.0',
    createdAt: new Date().toISOString(),
    createdBy: actorId ? String(actorId) : 'system',
    counts,
    collections,
  };

  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
  return { fileName, filePath, counts, createdAt: payload.createdAt };
};

/**
 * List available backup files in server/backups/.
 */
const listDatabaseBackups = () => {
  ensureBackupDir();
  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.json') && /^backup-[A-Za-z0-9_-]+\.json$/.test(f))
    .sort()
    .reverse();

  return files.map((fileName) => {
    const stat = fs.statSync(path.join(BACKUP_DIR, fileName));
    return { fileName, sizeBytes: stat.size, createdAt: stat.mtime };
  });
};

/**
 * Restore database collections from a validated backup file inside server/backups/.
 */
const restoreDatabaseBackup = async (fileName) => {
  ensureBackupDir();
  if (!fileName || !/^backup-[A-Za-z0-9_-]+\.json$/.test(fileName)) {
    throw new AppError('Invalid backup filename.', 400);
  }
  const resolved = path.resolve(BACKUP_DIR, fileName);
  if (!resolved.startsWith(path.resolve(BACKUP_DIR))) {
    throw new AppError('Invalid backup file path.', 400);
  }
  if (!fs.existsSync(resolved)) {
    throw new AppError('Backup file not found.', 404);
  }

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  } catch {
    throw new AppError('Corrupted backup file.', 400);
  }
  if (!parsed || typeof parsed.collections !== 'object') {
    throw new AppError('Invalid backup structure.', 400);
  }

  const restoredCounts = {};
  for (const [modelName, docs] of Object.entries(parsed.collections)) {
    const Model = mongoose.models[modelName];
    if (!Model || !Array.isArray(docs)) continue;
    await Model.deleteMany({});
    if (docs.length > 0) {
      await Model.insertMany(docs, { ordered: false });
    }
    restoredCounts[modelName] = docs.length;
  }

  return { fileName, restoredCounts };
};

module.exports = {
  createDatabaseBackup,
  listDatabaseBackups,
  restoreDatabaseBackup,
};
