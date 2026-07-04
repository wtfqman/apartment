const db = require('../db');
const config = require('../config');

function now() {
  return new Date().toISOString();
}

function normalizeTelegramId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function isMainAdmin(telegramId) {
  return Number(telegramId) === config.mainAdminId;
}

function getEnvAdminIds() {
  return config.adminIds;
}

function getDbAdminIds() {
  return db.prepare('SELECT telegram_id FROM admins ORDER BY telegram_id').all()
    .map((row) => Number(row.telegram_id));
}

function getAllAdminIds() {
  return [...new Set([config.mainAdminId, ...getEnvAdminIds(), ...getDbAdminIds()])];
}

function isAdmin(telegramId) {
  const id = normalizeTelegramId(telegramId);

  if (!id) {
    return false;
  }

  return getAllAdminIds().includes(id);
}

function addAdmin(telegramId) {
  const id = normalizeTelegramId(telegramId);

  if (!id) {
    throw new Error('Telegram ID должен быть числом.');
  }

  if (getEnvAdminIds().includes(id) || isMainAdmin(id)) {
    return {
      created: false,
      telegramId: id
    };
  }

  const result = db.prepare(`
    INSERT OR IGNORE INTO admins (telegram_id, created_at)
    VALUES (?, ?)
  `).run(id, now());

  return {
    created: result.changes > 0,
    telegramId: id
  };
}

function removeAdmin(telegramId) {
  const id = normalizeTelegramId(telegramId);

  if (!id) {
    throw new Error('Telegram ID должен быть числом.');
  }

  if (isMainAdmin(id)) {
    throw new Error('Главного админа удалить нельзя.');
  }

  if (getEnvAdminIds().includes(id)) {
    throw new Error('Этот админ указан в .env. Удалите его из ADMIN_IDS вручную.');
  }

  const result = db.prepare('DELETE FROM admins WHERE telegram_id = ?').run(id);

  return {
    removed: result.changes > 0,
    telegramId: id
  };
}

module.exports = {
  addAdmin,
  getAllAdminIds,
  isAdmin,
  isMainAdmin,
  normalizeTelegramId,
  removeAdmin
};
