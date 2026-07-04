const config = require('./config');
const { createBot } = require('./bot');

async function main() {
  const bot = createBot();

  await bot.launch();

  console.log(`Apartment bot started. Admin IDs: ${config.adminIds.join(', ')}`);

  process.once('SIGINT', () => bot.stop('SIGINT'));
  process.once('SIGTERM', () => bot.stop('SIGTERM'));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
