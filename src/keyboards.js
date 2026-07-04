const { Markup } = require('telegraf');

function shortLabel(value, maxLength = 48) {
  const text = String(value || '').trim();

  if (text.length <= maxLength) {
    return text;
  }

  return `${text.slice(0, maxLength - 1)}…`;
}

function apartmentButtonLabel(apartment) {
  return shortLabel(`${apartment.key} — ${apartment.title}`);
}

function apartmentChoiceKeyboard(apartments, action = 'apt') {
  return Markup.inlineKeyboard(
    apartments.map((apartment) => [
      Markup.button.callback(apartmentButtonLabel(apartment), `${action}:${apartment.id}`)
    ])
  );
}

function adminPanelKeyboard(isOwner = false) {
  const rows = [
    [Markup.button.callback('📋 Список квартир', 'admin:list:0')],
    [Markup.button.callback('➕ Добавить квартиру', 'admin:add')],
    [Markup.button.callback('✏️ Редактировать квартиру', 'admin:edit')],
    [Markup.button.callback('🗑 Удалить квартиру', 'admin:delete')],
    [Markup.button.callback('🔎 Найти квартиру', 'admin:search')],
    [Markup.button.callback('📥 Импорт квартир из файла', 'admin:import')]
  ];

  if (isOwner) {
    rows.push([Markup.button.callback('👤 Добавить админа', 'admin:add_admin')]);
    rows.push([Markup.button.callback('🚫 Удалить админа', 'admin:remove_admin')]);
  }

  rows.push([Markup.button.callback('❌ Закрыть', 'admin:close')]);

  return Markup.inlineKeyboard(rows);
}

function adminListKeyboard(apartments, pageInfo) {
  const rows = apartments.map((apartment) => [
    Markup.button.callback(`✏️ ${apartmentButtonLabel(apartment)}`, `admin:edit_menu:${apartment.id}`)
  ]);

  const nav = [];

  if (pageInfo.page > 0) {
    nav.push(Markup.button.callback('⬅️ Назад', `admin:list:${pageInfo.page - 1}`));
  }

  if (pageInfo.page < pageInfo.totalPages - 1) {
    nav.push(Markup.button.callback('➡️ Далее', `admin:list:${pageInfo.page + 1}`));
  }

  if (nav.length > 0) {
    rows.push(nav);
  }

  rows.push([Markup.button.callback('⬅️ В админ-панель', 'admin:panel')]);

  return Markup.inlineKeyboard(rows);
}

function apartmentAdminSelectKeyboard(apartments, action) {
  return Markup.inlineKeyboard(
    apartments.map((apartment) => [
      Markup.button.callback(apartmentButtonLabel(apartment), `admin:${action}:${apartment.id}`)
    ])
  );
}

function addPreviewKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('✅ Сохранить', 'admin:add_save'),
      Markup.button.callback('❌ Отмена', 'admin:cancel')
    ]
  ]);
}

function deleteConfirmKeyboard(apartmentId) {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('✅ Да, отключить', `admin:delete_yes:${apartmentId}`),
      Markup.button.callback('❌ Отмена', 'admin:cancel')
    ]
  ]);
}

function editMenuKeyboard(apartmentId) {
  return Markup.inlineKeyboard([
    [Markup.button.callback('✏️ Изменить ключ', `admin:edit_field:${apartmentId}:key`)],
    [Markup.button.callback('✏️ Изменить номер квартиры', `admin:edit_field:${apartmentId}:apartment_number`)],
    [Markup.button.callback('✏️ Изменить название', `admin:edit_field:${apartmentId}:title`)],
    [Markup.button.callback('✏️ Изменить aliases', `admin:edit_field:${apartmentId}:aliases`)],
    [Markup.button.callback('✏️ Изменить полный шаблон', `admin:edit_field:${apartmentId}:template`)],
    [Markup.button.callback('👁 Посмотреть шаблон', `admin:view_template:${apartmentId}`)],
    [Markup.button.callback('🧪 Проверить с суммой', `admin:test_amount:${apartmentId}`)],
    [Markup.button.callback('⬅️ Назад', 'admin:panel')]
  ]);
}

function searchResultKeyboard(apartments) {
  return Markup.inlineKeyboard(
    apartments.map((apartment) => [
      Markup.button.callback(`✏️ ${apartmentButtonLabel(apartment)}`, `admin:edit_menu:${apartment.id}`)
    ]).concat([[Markup.button.callback('⬅️ В админ-панель', 'admin:panel')]])
  );
}

function resultActionKeyboard(apartmentId) {
  return Markup.inlineKeyboard([
    [Markup.button.callback('💳 Перевод', `result:transfer:${apartmentId}`)],
    [Markup.button.callback('🏠 Другая квартира', 'result:other')]
  ]);
}

module.exports = {
  addPreviewKeyboard,
  adminListKeyboard,
  adminPanelKeyboard,
  apartmentAdminSelectKeyboard,
  apartmentChoiceKeyboard,
  deleteConfirmKeyboard,
  editMenuKeyboard,
  resultActionKeyboard,
  searchResultKeyboard
};
