const {
  createApartment,
  getApartmentById,
  getApartmentByKey,
  getApartmentsPage,
  searchApartments,
  softDeleteApartment,
  updateApartment
} = require('../services/apartmentService');
const { parseAmount } = require('../services/amountService');
const { applyAmountToTemplate } = require('../services/templateService');
const { importApartmentsFromFile } = require('../services/importService');
const { addAdmin, getAllAdminIds, isMainAdmin, removeAdmin } = require('../services/adminService');
const { replyLong } = require('../services/messageService');
const {
  addPreviewKeyboard,
  adminListKeyboard,
  adminPanelKeyboard,
  apartmentAdminSelectKeyboard,
  deleteConfirmKeyboard,
  editMenuKeyboard,
  searchResultKeyboard
} = require('../keyboards');
const { resetSession } = require('./userHandlers');

const ADMIN_STATES = new Set([
  'admin_add_key',
  'admin_add_number',
  'admin_add_title',
  'admin_add_aliases',
  'admin_add_template',
  'admin_add_preview',
  'admin_add_admin',
  'admin_remove_admin',
  'admin_edit_select',
  'admin_edit_value',
  'admin_delete_select',
  'admin_search_select',
  'admin_test_amount'
]);

const FIELD_LABELS = {
  key: 'ключ',
  apartment_number: 'номер квартиры',
  title: 'название',
  aliases: 'aliases',
  template: 'полный шаблон'
};

function isAdminState(state) {
  return ADMIN_STATES.has(state);
}

function isEmpty(value) {
  return !String(value || '').trim();
}

function normalizeOptionalAliases(value) {
  const text = String(value || '').trim();
  return ['-', 'нет', 'no', 'none'].includes(text.toLowerCase()) ? '' : text;
}

function validateUniqueKey(key, currentApartmentId = null) {
  const existing = getApartmentByKey(key);

  if (existing && Number(existing.id) !== Number(currentApartmentId)) {
    return false;
  }

  return true;
}

function formatApartmentLine(apartment) {
  return `${apartment.key} — ${apartment.title}`;
}

function formatApartmentDetails(apartment) {
  const status = apartment.is_active ? 'активна' : 'выключена';

  return [
    `Квартира: ${apartment.key}`,
    `Номер: ${apartment.apartment_number}`,
    `Название: ${apartment.title}`,
    `Aliases: ${apartment.aliases || '-'}`,
    `Статус: ${status}`
  ].join('\n');
}

function formatAddPreview(draft) {
  return [
    'Проверьте данные перед сохранением:',
    '',
    `key: ${draft.key}`,
    `apartment_number: ${draft.apartment_number}`,
    `title: ${draft.title}`,
    `aliases: ${draft.aliases || '-'}`,
    '',
    'template:',
    draft.template
  ].join('\n');
}

async function showAdminPanel(ctx) {
  await ctx.reply('Админ-панель', adminPanelMarkup(ctx));
}

function adminPanelMarkup(ctx) {
  return adminPanelKeyboard(isMainAdmin(ctx.from?.id));
}

async function denyOwnerOnly(ctx) {
  if (ctx.callbackQuery) {
    await ctx.answerCbQuery('Только главный админ может добавлять админов.', { show_alert: true });
    return;
  }

  await ctx.reply('Только главный админ может добавлять админов.');
}

async function showAdminList(ctx, page = 0) {
  const pageInfo = getApartmentsPage({ activeOnly: true, page, pageSize: 10 });

  if (pageInfo.total === 0) {
    await ctx.reply('Активные квартиры пока не добавлены.', adminPanelMarkup(ctx));
    return;
  }

  const lines = pageInfo.apartments.map(formatApartmentLine);
  const text = [
    `Активные квартиры (${pageInfo.total})`,
    `Страница ${pageInfo.page + 1} из ${pageInfo.totalPages}`,
    '',
    ...lines
  ].join('\n');

  await ctx.reply(text, adminListKeyboard(pageInfo.apartments, pageInfo));
}

async function showEditMenu(ctx, apartmentId) {
  const apartment = getApartmentById(apartmentId);

  if (!apartment) {
    await ctx.reply('Квартира не найдена.');
    return;
  }

  await ctx.reply(formatApartmentDetails(apartment), editMenuKeyboard(apartment.id));
}

async function showDeleteConfirm(ctx, apartmentId) {
  const apartment = getApartmentById(apartmentId, { activeOnly: true });

  if (!apartment) {
    await ctx.reply('Квартира не найдена или уже выключена.');
    return;
  }

  await ctx.reply(`Точно отключить квартиру ${apartment.key}?`, deleteConfirmKeyboard(apartment.id));
}

async function handleMatches(ctx, session, matches, mode) {
  if (matches.length === 0) {
    await ctx.reply('Квартира не найдена. Введите номер или ключ еще раз.');
    return;
  }

  if (matches.length > 1) {
    const action = mode === 'delete' ? 'delete_select' : 'edit_select';
    await ctx.reply('Найдено несколько квартир. Выберите нужную:', apartmentAdminSelectKeyboard(matches, action));
    return;
  }

  const apartment = matches[0];

  if (mode === 'delete') {
    session.deleteApartmentId = apartment.id;
    await showDeleteConfirm(ctx, apartment.id);
    return;
  }

  await showEditMenu(ctx, apartment.id);
}

function setupAdminHandlers(bot, session) {
  bot.command('admin', async (ctx) => {
    resetSession(session);
    await showAdminPanel(ctx);
  });

  bot.action('admin:panel', async (ctx) => {
    resetSession(session);
    await ctx.answerCbQuery();
    await showAdminPanel(ctx);
  });

  bot.action('admin:close', async (ctx) => {
    resetSession(session);
    await ctx.answerCbQuery();
    await ctx.reply('Админ-панель закрыта.');
  });

  bot.action('admin:cancel', async (ctx) => {
    resetSession(session);
    await ctx.answerCbQuery();
    await ctx.reply('Действие отменено.');
  });

  bot.action(/^admin:list:(\d+)$/, async (ctx) => {
    await ctx.answerCbQuery();
    await showAdminList(ctx, Number(ctx.match[1]));
  });

  bot.action('admin:add', async (ctx) => {
    resetSession(session);
    session.state = 'admin_add_key';
    session.draft = {};

    await ctx.answerCbQuery();
    await ctx.reply('Введите ключ квартиры. Например: 160 или 110 авт');
  });

  bot.action('admin:add_save', async (ctx) => {
    await ctx.answerCbQuery();

    if (session.state !== 'admin_add_preview' || !session.draft) {
      await ctx.reply('Нет квартиры для сохранения. Начните добавление заново.');
      return;
    }

    try {
      const apartment = createApartment(session.draft);
      resetSession(session);
      await ctx.reply(`Квартира сохранена: ${apartment.key} — ${apartment.title}`, adminPanelMarkup(ctx));
    } catch (error) {
      await ctx.reply(`Не удалось сохранить квартиру: ${error.message}`);
    }
  });

  bot.action('admin:add_admin', async (ctx) => {
    if (!isMainAdmin(ctx.from?.id)) {
      await denyOwnerOnly(ctx);
      return;
    }

    resetSession(session);
    session.state = 'admin_add_admin';

    await ctx.answerCbQuery();
    await ctx.reply('Введите Telegram ID нового админа. Например: 8471141711');
  });

  bot.action('admin:remove_admin', async (ctx) => {
    if (!isMainAdmin(ctx.from?.id)) {
      await denyOwnerOnly(ctx);
      return;
    }

    resetSession(session);
    session.state = 'admin_remove_admin';

    await ctx.answerCbQuery();
    await ctx.reply('Введите Telegram ID админа, которого нужно удалить. Главного админа удалить нельзя.');
  });

  bot.action('admin:edit', async (ctx) => {
    resetSession(session);
    session.state = 'admin_edit_select';

    await ctx.answerCbQuery();
    await ctx.reply('Введите номер или ключ квартиры.');
  });

  bot.action(/^admin:edit_select:(\d+)$/, async (ctx) => {
    resetSession(session);
    await ctx.answerCbQuery();
    await showEditMenu(ctx, Number(ctx.match[1]));
  });

  bot.action(/^admin:edit_menu:(\d+)$/, async (ctx) => {
    resetSession(session);
    await ctx.answerCbQuery();
    await showEditMenu(ctx, Number(ctx.match[1]));
  });

  bot.action(/^admin:edit_field:(\d+):([a-z_]+)$/, async (ctx) => {
    const apartmentId = Number(ctx.match[1]);
    const field = ctx.match[2];
    const apartment = getApartmentById(apartmentId);

    await ctx.answerCbQuery();

    if (!apartment || !FIELD_LABELS[field]) {
      resetSession(session);
      await ctx.reply('Поле или квартира не найдены.');
      return;
    }

    session.state = 'admin_edit_value';
    session.edit = { apartmentId, field };

    const suffix = field === 'aliases'
      ? '\nЕсли aliases не нужны, отправьте "-".'
      : '';

    await ctx.reply(`Введите новое значение: ${FIELD_LABELS[field]}.${suffix}`);
  });

  bot.action(/^admin:view_template:(\d+)$/, async (ctx) => {
    const apartment = getApartmentById(Number(ctx.match[1]));

    await ctx.answerCbQuery();

    if (!apartment) {
      await ctx.reply('Квартира не найдена.');
      return;
    }

    await replyLong(ctx, apartment.template);
  });

  bot.action(/^admin:test_amount:(\d+)$/, async (ctx) => {
    const apartment = getApartmentById(Number(ctx.match[1]));

    await ctx.answerCbQuery();

    if (!apartment) {
      await ctx.reply('Квартира не найдена.');
      return;
    }

    session.state = 'admin_test_amount';
    session.edit = { apartmentId: apartment.id };

    await ctx.reply(`Введите сумму для проверки шаблона ${apartment.key}. Например: 3000`);
  });

  bot.action('admin:delete', async (ctx) => {
    resetSession(session);
    session.state = 'admin_delete_select';

    await ctx.answerCbQuery();
    await ctx.reply('Введите номер или ключ квартиры, которую нужно отключить.');
  });

  bot.action(/^admin:delete_select:(\d+)$/, async (ctx) => {
    resetSession(session);
    session.state = 'admin_delete_select';
    session.deleteApartmentId = Number(ctx.match[1]);

    await ctx.answerCbQuery();
    await showDeleteConfirm(ctx, session.deleteApartmentId);
  });

  bot.action(/^admin:delete_yes:(\d+)$/, async (ctx) => {
    const apartment = softDeleteApartment(Number(ctx.match[1]));

    resetSession(session);
    await ctx.answerCbQuery();

    if (!apartment) {
      await ctx.reply('Квартира не найдена.');
      return;
    }

    await ctx.reply(`Квартира отключена: ${apartment.key} — ${apartment.title}`, adminPanelMarkup(ctx));
  });

  bot.action('admin:search', async (ctx) => {
    resetSession(session);
    session.state = 'admin_search_select';

    await ctx.answerCbQuery();
    await ctx.reply('Введите номер или ключ квартиры для поиска.');
  });

  bot.action('admin:import', async (ctx) => {
    resetSession(session);
    await ctx.answerCbQuery();

    try {
      const result = importApartmentsFromFile();
      await ctx.reply(`Импорт завершён. Добавлено: ${result.created}. Обновлено: ${result.updated}.`, adminPanelMarkup(ctx));
    } catch (error) {
      await ctx.reply(`Импорт не выполнен: ${error.message}`, adminPanelMarkup(ctx));
    }
  });
}

async function handleAddState(ctx, session) {
  const text = ctx.message.text;
  const draft = session.draft || {};

  if (session.state === 'admin_add_admin') {
    if (!isMainAdmin(ctx.from?.id)) {
      resetSession(session);
      await denyOwnerOnly(ctx);
      return;
    }

    const match = text.match(/\d{5,}/);

    if (!match) {
      await ctx.reply('Не вижу Telegram ID. Введите только число, например: 8471141711');
      return;
    }

    try {
      const result = addAdmin(Number(match[0]));
      const admins = getAllAdminIds().join(', ');
      const status = result.created ? 'Новый админ добавлен.' : 'Этот админ уже есть в списке.';

      resetSession(session);
      await ctx.reply(`${status}\nID: ${result.telegramId}\n\nАдмины: ${admins}`, adminPanelMarkup(ctx));
    } catch (error) {
      await ctx.reply(`Не удалось добавить админа: ${error.message}`);
    }

    return;
  }

  if (session.state === 'admin_remove_admin') {
    if (!isMainAdmin(ctx.from?.id)) {
      resetSession(session);
      await denyOwnerOnly(ctx);
      return;
    }

    const match = text.match(/\d{5,}/);

    if (!match) {
      await ctx.reply('Не вижу Telegram ID. Введите только число, например: 8471141711');
      return;
    }

    try {
      const result = removeAdmin(Number(match[0]));
      const admins = getAllAdminIds().join(', ');
      const status = result.removed ? 'Админ удалён.' : 'Такого админа не было в базе.';

      resetSession(session);
      await ctx.reply(`${status}\nID: ${result.telegramId}\n\nАдмины: ${admins}`, adminPanelMarkup(ctx));
    } catch (error) {
      await ctx.reply(`Не удалось удалить админа: ${error.message}`);
    }

    return;
  }

  if (session.state === 'admin_add_key') {
    if (isEmpty(text)) {
      await ctx.reply('Ключ не может быть пустым. Введите ключ еще раз.');
      return;
    }

    if (!validateUniqueKey(text)) {
      await ctx.reply('Такой ключ уже есть. Введите другой ключ.');
      return;
    }

    draft.key = text.trim();
    session.draft = draft;
    session.state = 'admin_add_number';
    await ctx.reply('Введите номер квартиры. Например: 160');
    return;
  }

  if (session.state === 'admin_add_number') {
    if (isEmpty(text)) {
      await ctx.reply('Номер квартиры не может быть пустым. Введите номер еще раз.');
      return;
    }

    draft.apartment_number = text.trim();
    session.draft = draft;
    session.state = 'admin_add_title';
    await ctx.reply('Введите короткое название. Например: Ул. Валерия Гассия, 26 — кв. 160');
    return;
  }

  if (session.state === 'admin_add_title') {
    if (isEmpty(text)) {
      await ctx.reply('Название не может быть пустым. Введите название еще раз.');
      return;
    }

    draft.title = text.trim();
    session.draft = draft;
    session.state = 'admin_add_aliases';
    await ctx.reply('Введите aliases через запятую. Например: 160, кв 160, квартира 160');
    return;
  }

  if (session.state === 'admin_add_aliases') {
    draft.aliases = normalizeOptionalAliases(text);
    session.draft = draft;
    session.state = 'admin_add_template';
    await ctx.reply('Отправьте полный готовый шаблон сообщения по квартире');
    return;
  }

  if (session.state === 'admin_add_template') {
    if (isEmpty(text)) {
      await ctx.reply('Шаблон не может быть пустым. Отправьте шаблон еще раз.');
      return;
    }

    draft.template = text;
    session.draft = draft;
    session.state = 'admin_add_preview';
    await replyLong(ctx, formatAddPreview(draft), addPreviewKeyboard());
    return;
  }

  if (session.state === 'admin_add_preview') {
    await ctx.reply('Проверьте предпросмотр и нажмите “✅ Сохранить” или “❌ Отмена”.');
  }
}

async function handleEditValueText(ctx, session) {
  const text = ctx.message.text;
  const edit = session.edit || {};
  const apartmentId = edit.apartmentId;
  const field = edit.field;

  if (!apartmentId || !FIELD_LABELS[field]) {
    resetSession(session);
    await ctx.reply('Не удалось продолжить редактирование. Начните заново через /admin.');
    return;
  }

  const value = field === 'aliases'
    ? normalizeOptionalAliases(text)
    : field === 'template'
      ? text
      : text.trim();

  if (field !== 'aliases' && isEmpty(value)) {
    await ctx.reply('Значение не может быть пустым. Введите еще раз.');
    return;
  }

  if (field === 'key' && !validateUniqueKey(value, apartmentId)) {
    await ctx.reply('Такой ключ уже есть. Введите другой ключ.');
    return;
  }

  try {
    const apartment = updateApartment(apartmentId, field, value);
    resetSession(session);
    await ctx.reply(`Готово. Обновлено: ${apartment.key} — ${apartment.title}`, editMenuKeyboard(apartment.id));
  } catch (error) {
    await ctx.reply(`Не удалось обновить: ${error.message}`);
  }
}

async function handleAdminSearchText(ctx, session, mode) {
  const matches = searchApartments(ctx.message.text, { activeOnly: mode !== 'edit_all' });

  if (session.state === 'admin_search_select') {
    if (matches.length === 0) {
      await ctx.reply('Квартира не найдена. Введите номер или ключ еще раз.');
      return;
    }

    const text = [
      `Найдено квартир: ${matches.length}`,
      '',
      ...matches.map(formatApartmentDetails)
    ].join('\n\n');

    await replyLong(ctx, text, searchResultKeyboard(matches));
    resetSession(session);
    return;
  }

  await handleMatches(ctx, session, matches, mode);
}

async function handleTestAmount(ctx, session) {
  const parsedAmount = parseAmount(ctx.message.text);

  if (!parsedAmount) {
    await ctx.reply('Не получилось распознать сумму. Введите число, например: 3000');
    return;
  }

  const apartment = getApartmentById(session.edit?.apartmentId);

  if (!apartment) {
    resetSession(session);
    await ctx.reply('Квартира не найдена.');
    return;
  }

  const result = applyAmountToTemplate(apartment.template, parsedAmount.text);
  resetSession(session);
  await replyLong(ctx, result, editMenuKeyboard(apartment.id));
}

async function handleAdminText(ctx, session) {
  const text = ctx.message?.text || '';

  if (text.startsWith('/')) {
    return;
  }

  if (session.state.startsWith('admin_add_')) {
    await handleAddState(ctx, session);
    return;
  }

  if (session.state === 'admin_edit_select') {
    await handleAdminSearchText(ctx, session, 'edit_all');
    return;
  }

  if (session.state === 'admin_delete_select') {
    await handleAdminSearchText(ctx, session, 'delete');
    return;
  }

  if (session.state === 'admin_search_select') {
    await handleAdminSearchText(ctx, session, 'search');
    return;
  }

  if (session.state === 'admin_edit_value') {
    await handleEditValueText(ctx, session);
    return;
  }

  if (session.state === 'admin_test_amount') {
    await handleTestAmount(ctx, session);
    return;
  }

  await showAdminPanel(ctx);
}

module.exports = {
  handleAdminText,
  isAdminState,
  setupAdminHandlers
};
