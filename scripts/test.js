const assert = require('assert');
const fs = require('fs');
const path = require('path');

const testDbPath = path.resolve(__dirname, '..', 'src', 'data', 'test.sqlite');

function cleanupTestDb() {
  for (const suffix of ['', '-shm', '-wal']) {
    const filePath = `${testDbPath}${suffix}`;

    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (_error) {
      // The OS can keep SQLite files open until process teardown on Windows.
    }
  }
}

cleanupTestDb();
process.on('exit', cleanupTestDb);

process.env.DATABASE_PATH = testDbPath;
process.env.ADMIN_IDS = '867866993,8471141711';

const config = require('../src/config');
const { addAdmin, isAdmin, isMainAdmin, removeAdmin } = require('../src/services/adminService');
const { adminPanelKeyboard } = require('../src/keyboards');
const { parseAmount } = require('../src/services/amountService');
const { applyAmountToTemplate, buildTransferTemplate } = require('../src/services/templateService');
const {
  createApartment,
  searchApartments
} = require('../src/services/apartmentService');
const db = require('../src/db');

function keys(input) {
  return searchApartments(input).map((apartment) => apartment.key);
}

assert.deepStrictEqual(
  config.adminIds,
  [867866993, 8471141711],
  'Конфиг должен принимать двух администраторов'
);

assert.strictEqual(isMainAdmin(867866993), true, '867866993 должен быть главным админом');
assert.strictEqual(isAdmin(8471141711), true, '8471141711 должен быть админом из конфига');
assert.strictEqual(isAdmin(900000001), false, 'Новый ID не должен быть админом до добавления');

const addedAdmin = addAdmin(900000001);
assert.strictEqual(addedAdmin.created, true, 'Новый админ должен сохраняться в SQLite');
assert.strictEqual(isAdmin(900000001), true, 'Новый админ должен получить доступ после добавления');

assert.throws(
  () => removeAdmin(867866993),
  /Главного админа удалить нельзя/,
  'Главного админа нельзя удалить'
);

assert.throws(
  () => removeAdmin(8471141711),
  /указан в \.env/,
  'Админа из .env нельзя удалить через SQLite'
);

const removedAdmin = removeAdmin(900000001);
assert.strictEqual(removedAdmin.removed, true, 'Админ из SQLite должен удаляться');
assert.strictEqual(isAdmin(900000001), false, 'Удаленный админ должен потерять доступ');

assert.strictEqual(
  JSON.stringify(adminPanelKeyboard(false)).includes('Добавить админа'),
  false,
  'Обычный админ не должен видеть кнопку добавления админа'
);

assert.strictEqual(
  JSON.stringify(adminPanelKeyboard(false)).includes('Удалить админа'),
  false,
  'Обычный админ не должен видеть кнопку удаления админа'
);

assert.strictEqual(
  JSON.stringify(adminPanelKeyboard(true)).includes('Добавить админа'),
  true,
  'Главный админ должен видеть кнопку добавления админа'
);

assert.strictEqual(
  JSON.stringify(adminPanelKeyboard(true)).includes('Удалить админа'),
  true,
  'Главный админ должен видеть кнопку удаления админа'
);

assert.strictEqual(
  applyAmountToTemplate('Оплата: {amount}', '3000 ₽'),
  'Оплата: 3000 ₽',
  'Подстановка {amount} должна работать'
);

assert.strictEqual(
  applyAmountToTemplate('К оплате наличными: ₽.', '3000 ₽'),
  'К оплате наличными: 3000 ₽.',
  'Строка оплаты с ₽ должна заменяться'
);

assert.strictEqual(
  applyAmountToTemplate('К оплате наличными:  ₽.', '3000 ₽'),
  'К оплате наличными: 3000 ₽.',
  'Строка оплаты с лишним пробелом должна заменяться'
);

assert.strictEqual(
  applyAmountToTemplate('К оплате наличными: {amount} ₽.', '3000 ₽'),
  'К оплате наличными: 3000 ₽.',
  'Не должно появляться 3000 ₽ ₽'
);

assert.strictEqual(
  applyAmountToTemplate('Инструкция', '3000 ₽'),
  'Инструкция\n\nК оплате наличными: 3000 ₽.',
  'Если места оплаты нет, строка добавляется в конец'
);

const transferTemplate = buildTransferTemplate(
  [
    'Ул. Снесарева, д. 10/1',
    '68 квартира',
    '———',
    'Инструкция',
    '———',
    'К оплате наличными: ₽. Пожалуйста, оставьте наличные в сейфе.',
    '———',
    'Wi-Fi - MTS_Router_5_031620',
    'Пароль - 91526328'
  ].join('\n'),
  '68'
);

assert.strictEqual(
  transferTemplate.includes('(Информация по заселению 68)'),
  true,
  'Шаблон для перевода должен получать заголовок'
);

assert.strictEqual(
  transferTemplate.includes('К оплате наличными'),
  false,
  'Шаблон для перевода не должен содержать оплату наличными'
);

assert.strictEqual(
  transferTemplate.includes('Wi-Fi - MTS_Router_5_031620') && transferTemplate.includes('Пароль - 91526328'),
  true,
  'Шаблон для перевода должен сохранять Wi-Fi и пароль'
);

assert.deepStrictEqual(
  parseAmount('3000 руб'),
  { value: 3000, text: '3000 ₽' },
  '3000 руб должно превращаться в 3000 ₽'
);

assert.deepStrictEqual(
  parseAmount('3 000 рублей'),
  { value: 3000, text: '3000 ₽' },
  '3 000 рублей должно превращаться в 3000 ₽'
);

assert.deepStrictEqual(
  parseAmount('3000₽'),
  { value: 3000, text: '3000 ₽' },
  '3000₽ должно превращаться в 3000 ₽'
);

createApartment({
  apartment_number: '160',
  key: '160',
  aliases: 'кв 160, квартира 160',
  title: 'Ул. Валерия Гассия, д. 26',
  template: 'К оплате наличными: ₽.'
});

createApartment({
  apartment_number: '110',
  key: '110 авт',
  aliases: '110 авт, 110 автолюбителей, автолюбителей 110',
  title: 'Ул. Автолюбителей, д. 52/4',
  template: 'Автолюбителей\nК оплате наличными: ₽.'
});

createApartment({
  apartment_number: '110',
  key: '110 обр',
  aliases: '110 обр, 110 обрывная, обрывная 110',
  title: 'Ул. Обрывная, д. 132/1 к1',
  template: 'Обрывная\nК оплате наличными: ₽.'
});

assert.deepStrictEqual(keys('кв 160'), ['160'], 'кв 160 должно находить 160');
assert.deepStrictEqual(keys('квартира 160'), ['160'], 'квартира 160 должно находить 160');
assert.deepStrictEqual(keys('110'), ['110 авт', '110 обр'], '110 должно возвращать несколько вариантов');
assert.deepStrictEqual(keys('110 авт'), ['110 авт'], '110 авт должно находить Автолюбителей');
assert.deepStrictEqual(keys('110 обр'), ['110 обр'], '110 обр должно находить Обрывную');

db.close();
cleanupTestDb();

console.log('All tests passed.');
