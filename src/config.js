const path = require('path');
const dotenv = require('dotenv');

dotenv.config();

const DEFAULT_ADMIN_IDS = [867866993, 8471141711];
const MAIN_ADMIN_ID = 867866993;

function toAbsolutePath(filePath) {
  if (!filePath) {
    return null;
  }

  return path.isAbsolute(filePath)
    ? filePath
    : path.resolve(process.cwd(), filePath);
}

function parseAdminIds() {
  const rawValue = process.env.ADMIN_IDS || process.env.ADMIN_ID || DEFAULT_ADMIN_IDS.join(',');
  const ids = String(rawValue)
    .split(',')
    .map((item) => Number(item.trim()))
    .filter((item) => Number.isInteger(item));

  return [...new Set(ids)];
}

const adminIds = parseAdminIds();

if (adminIds.length === 0) {
  throw new Error('ADMIN_IDS must contain at least one integer Telegram user id.');
}

module.exports = {
  botToken: process.env.BOT_TOKEN || '',
  adminId: adminIds[0],
  adminIds,
  mainAdminId: MAIN_ADMIN_ID,
  databasePath: toAbsolutePath(process.env.DATABASE_PATH || 'src/data/apartments.sqlite'),
  rawImportPath: toAbsolutePath(process.env.RAW_IMPORT_PATH || 'src/data/apartments_raw.txt')
};
