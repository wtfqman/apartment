const fs = require('fs');
const config = require('../config');
const { upsertApartment } = require('./apartmentService');

const KNOWN_FIELDS = new Set([
  'apartment_number',
  'key',
  'aliases',
  'title',
  'template',
  'is_active'
]);

function stripBom(content) {
  return String(content || '').replace(/^\uFEFF/, '');
}

function trimOnlyOuterBlankLines(text) {
  return String(text || '').replace(/^(?:[ \t]*\r?\n)+/, '').replace(/(?:\r?\n[ \t]*)+$/, '');
}

function parseJsonApartments(content) {
  const parsed = JSON.parse(content);

  if (Array.isArray(parsed)) {
    return parsed;
  }

  if (Array.isArray(parsed.apartments)) {
    return parsed.apartments;
  }

  throw new Error('JSON must be an array or an object with apartments array.');
}

function parseFieldBlock(block) {
  const result = {};
  let currentField = null;

  for (const rawLine of block.split(/\r?\n/)) {
    const fieldMatch = rawLine.match(/^([a-z_]+):\s*(.*)$/i);

    if (fieldMatch && KNOWN_FIELDS.has(fieldMatch[1])) {
      currentField = fieldMatch[1];
      result[currentField] = fieldMatch[2] || '';
      continue;
    }

    if (currentField) {
      result[currentField] = `${result[currentField]}\n${rawLine}`;
    }
  }

  for (const field of Object.keys(result)) {
    result[field] = String(result[field] || '').trim();
  }

  return result;
}

function parseFieldApartments(content) {
  const blocks = content
    .split(/^\s*---\s*$/m)
    .map((block) => block.trim())
    .filter(Boolean);

  return blocks
    .map(parseFieldBlock)
    .filter((record) => record.key || record.apartment_number || record.template);
}

function firstNonEmptyLine(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean) || '';
}

function findApartmentNumber(block) {
  const match = String(block || '').match(/(?:^|\n)\s*(\d{1,4})\s+квартира\s*(?=\r?\n|$)/iu);
  return match ? match[1] : '';
}

function buildKeyAndAliases(apartmentNumber, title) {
  const normalizedTitle = String(title || '').toLowerCase().replaceAll('ё', 'е');

  if (apartmentNumber === '110' && normalizedTitle.includes('автолюбителей')) {
    return {
      key: '110 авт',
      aliases: '110 авт, 110 автолюбителей, автолюбителей 110'
    };
  }

  if (apartmentNumber === '110' && normalizedTitle.includes('обрывная')) {
    return {
      key: '110 обр',
      aliases: '110 обр, 110 обрывная, обрывная 110'
    };
  }

  return {
    key: apartmentNumber,
    aliases: `${apartmentNumber}, кв ${apartmentNumber}, квартира ${apartmentNumber}`
  };
}

function detectRawBlockStarts(content, markerMatches) {
  return markerMatches.map((match) => {
    const beforeMarker = content.slice(0, match.index);
    const separatorMatch = [...beforeMarker.matchAll(/\r?\n[ \t]*\r?\n/g)].pop();
    return separatorMatch ? separatorMatch.index + separatorMatch[0].length : 0;
  });
}

function parseRawBlocks(content) {
  const markerMatches = [...content.matchAll(/(?:^|\n)\s*(\d{1,4})\s+квартира\s*(?=\r?\n|$)/giu)];

  if (markerMatches.length === 0) {
    return [];
  }

  const starts = detectRawBlockStarts(content, markerMatches);
  const records = [];

  for (let index = 0; index < starts.length; index += 1) {
    const start = starts[index];
    const end = starts[index + 1] ?? content.length;
    const block = trimOnlyOuterBlankLines(content.slice(start, end));
    const apartmentNumber = findApartmentNumber(block);

    if (!apartmentNumber) {
      continue;
    }

    const title = firstNonEmptyLine(block);
    const keyAndAliases = buildKeyAndAliases(apartmentNumber, title);

    records.push({
      apartment_number: apartmentNumber,
      key: keyAndAliases.key,
      aliases: keyAndAliases.aliases,
      title,
      template: block,
      is_active: 1
    });
  }

  return records;
}

function looksLikeFieldFormat(content) {
  return /(^|\n)\s*key:\s*/i.test(content)
    || /(^|\n)\s*apartment_number:\s*/i.test(content)
    || /(^|\n)\s*template:\s*/i.test(content);
}

function parseApartmentsRaw(content) {
  const cleanContent = stripBom(content);
  const trimmed = cleanContent.trim();

  if (!trimmed) {
    return [];
  }

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    return parseJsonApartments(trimmed);
  }

  if (looksLikeFieldFormat(cleanContent)) {
    return parseFieldApartments(cleanContent);
  }

  return parseRawBlocks(cleanContent);
}

function importApartmentsFromFile(filePath = config.rawImportPath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Import file not found: ${filePath}`);
  }

  const content = fs.readFileSync(filePath, 'utf8');
  const records = parseApartmentsRaw(content);
  let created = 0;
  let updated = 0;

  for (const record of records) {
    const result = upsertApartment(record);

    if (result.action === 'created') {
      created += 1;
    } else {
      updated += 1;
    }
  }

  return {
    total: records.length,
    created,
    updated
  };
}

if (require.main === module) {
  try {
    const result = importApartmentsFromFile();
    console.log(`Import complete. Total: ${result.total}. Created: ${result.created}. Updated: ${result.updated}.`);
  } catch (error) {
    console.error(`Import failed: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = {
  buildKeyAndAliases,
  importApartmentsFromFile,
  parseApartmentsRaw,
  parseRawBlocks
};
