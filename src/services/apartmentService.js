const db = require('../db');

const EDITABLE_FIELDS = new Map([
  ['apartment_number', 'apartment_number'],
  ['key', '"key"'],
  ['aliases', 'aliases'],
  ['title', 'title'],
  ['template', 'template'],
  ['is_active', 'is_active']
]);

function now() {
  return new Date().toISOString();
}

function normalizeSearchText(input) {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[.,:;!?()[\]{}"'`]+/gu, ' ')
    .replace(/(^|\s)(кв|квартира)(?=\s|$)/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseAliases(aliases) {
  const value = String(aliases || '').trim();

  if (!value) {
    return [];
  }

  try {
    const parsed = JSON.parse(value);

    if (Array.isArray(parsed)) {
      return parsed.map((item) => String(item).trim()).filter(Boolean);
    }
  } catch (_error) {
    // Comma-separated aliases are the default simple format.
  }

  return value
    .split(/[,;\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeApartmentInput(record) {
  const isActive = record.is_active === undefined ? 1 : parseIsActive(record.is_active);

  return {
    apartment_number: String(record.apartment_number || '').trim(),
    key: String(record.key || '').trim(),
    aliases: String(record.aliases || '').trim(),
    title: String(record.title || '').trim(),
    template: String(record.template || ''),
    is_active: isActive
  };
}

function validateApartment(record) {
  const requiredFields = ['apartment_number', 'key', 'title', 'template'];
  const missing = requiredFields.filter((field) => !String(record[field] || '').trim());

  if (missing.length > 0) {
    throw new Error(`Missing required apartment fields: ${missing.join(', ')}`);
  }
}

function parseIsActive(value) {
  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }

  const text = String(value).trim().toLowerCase();

  if (['0', 'false', 'no', 'нет', 'off', 'выкл'].includes(text)) {
    return 0;
  }

  return 1;
}

function getAllApartments(options = {}) {
  const activeOnly = Boolean(options.activeOnly);
  const sql = `
    SELECT *
    FROM apartments
    ${activeOnly ? 'WHERE is_active = 1' : ''}
    ORDER BY apartment_number COLLATE NOCASE, "key" COLLATE NOCASE
  `;

  return db.prepare(sql).all();
}

function getApartmentsPage(options = {}) {
  const page = Math.max(0, Number(options.page || 0));
  const pageSize = Math.max(1, Number(options.pageSize || 10));
  const activeOnly = options.activeOnly !== false;
  const where = activeOnly ? 'WHERE is_active = 1' : '';
  const total = db.prepare(`SELECT COUNT(*) AS count FROM apartments ${where}`).get().count;
  const apartments = db.prepare(`
    SELECT *
    FROM apartments
    ${where}
    ORDER BY apartment_number COLLATE NOCASE, "key" COLLATE NOCASE
    LIMIT ? OFFSET ?
  `).all(pageSize, page * pageSize);

  return {
    apartments,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize))
  };
}

function getApartmentById(id, options = {}) {
  const activeOnly = Boolean(options.activeOnly);
  const sql = `
    SELECT *
    FROM apartments
    WHERE id = ?
    ${activeOnly ? 'AND is_active = 1' : ''}
  `;

  return db.prepare(sql).get(Number(id));
}

function getApartmentByKey(key) {
  return db.prepare('SELECT * FROM apartments WHERE "key" = ?').get(String(key || '').trim());
}

function createApartment(input) {
  const record = normalizeApartmentInput(input);
  validateApartment(record);

  const timestamp = now();

  const result = db.prepare(`
    INSERT INTO apartments (
      apartment_number,
      "key",
      aliases,
      title,
      template,
      is_active,
      created_at,
      updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    record.apartment_number,
    record.key,
    record.aliases,
    record.title,
    record.template,
    record.is_active,
    timestamp,
    timestamp
  );

  return getApartmentById(result.lastInsertRowid);
}

function updateApartment(id, field, value) {
  if (!EDITABLE_FIELDS.has(field)) {
    throw new Error(`Field "${field}" cannot be edited.`);
  }

  const column = EDITABLE_FIELDS.get(field);
  const nextValue = field === 'is_active'
    ? Number(Boolean(Number(value)))
    : field === 'template'
      ? String(value || '')
      : String(value || '').trim();

  if (field !== 'aliases' && field !== 'is_active' && !nextValue) {
    throw new Error('Value cannot be empty.');
  }

  db.prepare(`
    UPDATE apartments
    SET ${column} = ?, updated_at = ?
    WHERE id = ?
  `).run(nextValue, now(), Number(id));

  return getApartmentById(id);
}

function upsertApartment(input) {
  const record = normalizeApartmentInput(input);
  validateApartment(record);

  const existing = getApartmentByKey(record.key);

  if (!existing) {
    return {
      action: 'created',
      apartment: createApartment(record)
    };
  }

  const timestamp = now();

  db.prepare(`
    UPDATE apartments
    SET
      apartment_number = ?,
      aliases = ?,
      title = ?,
      template = ?,
      is_active = ?,
      updated_at = ?
    WHERE id = ?
  `).run(
    record.apartment_number,
    record.aliases,
    record.title,
    record.template,
    record.is_active,
    timestamp,
    existing.id
  );

  return {
    action: 'updated',
    apartment: getApartmentById(existing.id)
  };
}

function toggleApartmentActive(id) {
  const apartment = getApartmentById(id);

  if (!apartment) {
    return null;
  }

  return updateApartment(id, 'is_active', apartment.is_active ? 0 : 1);
}

function softDeleteApartment(id) {
  const apartment = getApartmentById(id);

  if (!apartment) {
    return null;
  }

  return updateApartment(id, 'is_active', 0);
}

function getApartmentSearchCandidates(apartment) {
  return [
    apartment.key,
    apartment.apartment_number,
    ...parseAliases(apartment.aliases)
  ]
    .map(normalizeSearchText)
    .filter(Boolean);
}

function searchApartments(input, options = {}) {
  const query = normalizeSearchText(input);

  if (!query) {
    return [];
  }

  const apartments = getAllApartments({ activeOnly: options.activeOnly !== false });
  const seenIds = new Set();
  const matches = [];

  for (const apartment of apartments) {
    const candidates = getApartmentSearchCandidates(apartment);

    if (candidates.includes(query) && !seenIds.has(apartment.id)) {
      seenIds.add(apartment.id);
      matches.push(apartment);
    }
  }

  return matches;
}

module.exports = {
  createApartment,
  getAllApartments,
  getApartmentById,
  getApartmentByKey,
  getApartmentsPage,
  normalizeSearchText,
  parseAliases,
  searchApartments,
  softDeleteApartment,
  toggleApartmentActive,
  updateApartment,
  upsertApartment
};
