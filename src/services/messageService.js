const TELEGRAM_MESSAGE_LIMIT = 4096;
const SAFE_MESSAGE_LIMIT = 3900;

function splitLongMessage(text, limit = SAFE_MESSAGE_LIMIT) {
  const source = String(text || '');

  if (source.length <= limit) {
    return [source];
  }

  const parts = [];
  let rest = source;

  while (rest.length > limit) {
    let splitAt = rest.lastIndexOf('\n\n', limit);

    if (splitAt < Math.floor(limit * 0.5)) {
      splitAt = rest.lastIndexOf('\n', limit);
    }

    if (splitAt < Math.floor(limit * 0.5)) {
      splitAt = rest.lastIndexOf(' ', limit);
    }

    if (splitAt < Math.floor(limit * 0.5)) {
      splitAt = limit;
    }

    parts.push(rest.slice(0, splitAt));
    rest = rest.slice(splitAt).replace(/^\n/, '');
  }

  if (rest) {
    parts.push(rest);
  }

  return parts;
}

async function replyLong(ctx, text, extra = {}) {
  const parts = splitLongMessage(text);

  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    const isLast = index === parts.length - 1;

    await ctx.reply(part, {
      disable_web_page_preview: true,
      ...(isLast ? extra : {})
    });
  }
}

module.exports = {
  SAFE_MESSAGE_LIMIT,
  TELEGRAM_MESSAGE_LIMIT,
  replyLong,
  splitLongMessage
};
