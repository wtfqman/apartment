const {
  getAllApartments,
  getApartmentById,
  searchApartments
} = require('../services/apartmentService');
const { parseAmount } = require('../services/amountService');
const { applyAmountToTemplate, buildTransferTemplate } = require('../services/templateService');
const { replyLong } = require('../services/messageService');
const { apartmentChoiceKeyboard, resultActionKeyboard } = require('../keyboards');

const START_TEXT = `Бот готов к работе.

Напишите номер квартиры, например: 160.
Я спрошу сумму и сформирую готовый текст для заселения.

Админ-панель: /admin`;

const HELP_TEXT = `${START_TEXT}

Команды:
/id — показать ваш Telegram ID
/list — список квартир
/admin — админ-панель
/cancel — отменить текущее действие`;

function resetSession(session) {
  session.state = 'idle';
  session.selectedApartmentId = null;
  session.draft = null;
  session.edit = null;
  session.deleteApartmentId = null;
  session.searchMode = null;
}

function clearWorkingState(session) {
  session.state = 'idle';
  session.selectedApartmentId = null;
  session.draft = null;
  session.edit = null;
  session.deleteApartmentId = null;
  session.searchMode = null;
}

function formatApartmentList(apartments) {
  if (apartments.length === 0) {
    return 'Квартиры пока не добавлены.';
  }

  const lines = apartments.map((apartment) => `${apartment.key} — ${apartment.title}`);

  return `Список квартир:\n\n${lines.join('\n')}`;
}

async function sendApartmentList(ctx) {
  const apartments = getAllApartments({ activeOnly: true });
  await replyLong(ctx, formatApartmentList(apartments));
}

function setupUserHandlers(bot, session) {
  bot.start(async (ctx) => {
    resetSession(session);
    await ctx.reply(START_TEXT);
  });

  bot.help(async (ctx) => {
    await ctx.reply(HELP_TEXT);
  });

  bot.command('cancel', async (ctx) => {
    resetSession(session);
    await ctx.reply('Действие отменено.');
  });

  bot.command('id', async (ctx) => {
    const id = ctx.from?.id;
    const username = ctx.from?.username ? `\nUsername: @${ctx.from.username}` : '';

    await ctx.reply(`Ваш Telegram ID: ${id}${username}`);
  });

  bot.command('list', async (ctx) => {
    await sendApartmentList(ctx);
  });

  bot.action(/^apt:(\d+)$/, async (ctx) => {
    const apartmentId = Number(ctx.match[1]);
    const apartment = getApartmentById(apartmentId, { activeOnly: true });

    if (!apartment) {
      resetSession(session);
      await ctx.answerCbQuery('Квартира не найдена или выключена.', { show_alert: true });
      return;
    }

    session.state = 'waiting_amount';
    session.selectedApartmentId = apartment.id;

    await ctx.answerCbQuery();
    await ctx.reply(`Выбрано: ${apartment.key} — ${apartment.title}\n\nВведите сумму к оплате наличными`);
  });

  bot.action(/^result:(again|amount):(\d+)$/, async (ctx) => {
    const apartmentId = Number(ctx.match[2]);
    const apartment = getApartmentById(apartmentId, { activeOnly: true });

    if (!apartment) {
      clearWorkingState(session);
      await ctx.answerCbQuery('Квартира не найдена или выключена.', { show_alert: true });
      return;
    }

    session.state = 'waiting_amount';
    session.selectedApartmentId = apartment.id;

    await ctx.answerCbQuery();
    await ctx.reply(`Введите сумму к оплате наличными для ${apartment.key} — ${apartment.title}`);
  });

  bot.action(/^result:transfer:(\d+)$/, async (ctx) => {
    const apartmentId = Number(ctx.match[1]);
    const apartment = getApartmentById(apartmentId, { activeOnly: true });

    if (!apartment) {
      clearWorkingState(session);
      await ctx.answerCbQuery('Квартира не найдена или выключена.', { show_alert: true });
      return;
    }

    clearWorkingState(session);
    await ctx.answerCbQuery();
    await replyLong(ctx, buildTransferTemplate(apartment.template, apartment.apartment_number));
  });

  bot.action('result:other', async (ctx) => {
    clearWorkingState(session);
    await ctx.answerCbQuery();
    await ctx.reply('Напишите номер другой квартиры.');
  });
}

async function handleWaitingAmount(ctx, session) {
  const parsedAmount = parseAmount(ctx.message.text);

  if (!parsedAmount) {
    await ctx.reply('Не получилось распознать сумму. Введите число, например: 3000');
    return;
  }

  const apartment = getApartmentById(session.selectedApartmentId, { activeOnly: true });

  if (!apartment) {
    resetSession(session);
    await ctx.reply('Квартира не найдена или выключена. Начните заново.');
    return;
  }

  const result = applyAmountToTemplate(apartment.template, parsedAmount.text);
  clearWorkingState(session);
  await replyLong(ctx, result, resultActionKeyboard(apartment.id));
}

async function handleApartmentSearch(ctx, session) {
  const query = ctx.message.text;
  const matches = searchApartments(query, { activeOnly: true });

  if (matches.length === 0) {
    await ctx.reply('Квартира не найдена. Проверьте номер или ключ.');
    return;
  }

  if (matches.length === 1) {
    const apartment = matches[0];
    session.state = 'waiting_amount';
    session.selectedApartmentId = apartment.id;
    await ctx.reply(`Найдена: ${apartment.key} — ${apartment.title}\n\nВведите сумму к оплате наличными`);
    return;
  }

  await ctx.reply(
    'Найдено несколько квартир. Выберите нужный вариант:',
    apartmentChoiceKeyboard(matches)
  );
}

async function handleUserText(ctx, session) {
  const text = ctx.message?.text || '';

  if (text.startsWith('/')) {
    return;
  }

  if (session.state === 'waiting_amount') {
    await handleWaitingAmount(ctx, session);
    return;
  }

  await handleApartmentSearch(ctx, session);
}

module.exports = {
  HELP_TEXT,
  START_TEXT,
  formatApartmentList,
  handleUserText,
  clearWorkingState,
  resetSession,
  sendApartmentList,
  setupUserHandlers
};
