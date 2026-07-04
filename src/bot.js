const { AsyncLocalStorage } = require('async_hooks');
const { Telegraf } = require('telegraf');
const config = require('./config');
const { isAdmin } = require('./services/adminService');
const { handleUserText, setupUserHandlers } = require('./handlers/userHandlers');
const { handleAdminText, isAdminState, setupAdminHandlers } = require('./handlers/adminHandlers');

const sessionContext = new AsyncLocalStorage();

function createDefaultSession() {
  return {
    state: 'idle',
    selectedApartmentId: null,
    draft: null,
    edit: null
  };
}

function createSessionProxy() {
  const sessions = new Map();

  function getCurrentSession() {
    const userId = sessionContext.getStore()?.userId || 'default';

    if (!sessions.has(userId)) {
      sessions.set(userId, createDefaultSession());
    }

    return sessions.get(userId);
  }

  return new Proxy({}, {
    get(_target, property) {
      if (property === '__sessions') {
        return sessions;
      }

      return getCurrentSession()[property];
    },
    set(_target, property, value) {
      getCurrentSession()[property] = value;
      return true;
    },
    deleteProperty(_target, property) {
      delete getCurrentSession()[property];
      return true;
    },
    ownKeys() {
      return Reflect.ownKeys(getCurrentSession());
    },
    getOwnPropertyDescriptor(_target, property) {
      return {
        enumerable: true,
        configurable: true,
        value: getCurrentSession()[property]
      };
    }
  });
}

function isAuthorized(ctx) {
  return isAdmin(ctx.from?.id);
}

function isPublicIdCommand(ctx) {
  const text = ctx.message?.text || '';
  return /^\/id(?:@\w+)?(?:\s|$)/i.test(text);
}

async function denyAccess(ctx) {
  if (ctx.callbackQuery) {
    await ctx.answerCbQuery('Доступ запрещён.', { show_alert: true }).catch(() => {});
    return;
  }

  if (ctx.reply) {
    await ctx.reply('Доступ запрещён.').catch(() => {});
  }
}

function createBot() {
  if (!config.botToken) {
    throw new Error('BOT_TOKEN is missing. Add it to .env.');
  }

  const bot = new Telegraf(config.botToken);
  const session = createSessionProxy();

  bot.use(async (ctx, next) => {
    if (isPublicIdCommand(ctx)) {
      await next();
      return;
    }

    if (!isAuthorized(ctx)) {
      await denyAccess(ctx);
      return;
    }

    await sessionContext.run({ userId: Number(ctx.from.id) }, next);
  });

  setupUserHandlers(bot, session);
  setupAdminHandlers(bot, session);

  bot.on('text', async (ctx) => {
    if (isAdminState(session.state)) {
      await handleAdminText(ctx, session);
      return;
    }

    await handleUserText(ctx, session);
  });

  bot.catch((error, ctx) => {
    console.error(`Bot error for update ${ctx.update?.update_id}:`, error);
  });

  return bot;
}

module.exports = {
  createBot
};
