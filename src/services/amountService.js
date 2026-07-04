function parseAmount(input) {
  const text = String(input || '').trim();
  const match = text.match(/\d[\d\s]*/);

  if (!match) {
    return null;
  }

  const digits = match[0].replace(/\D/g, '');
  const amount = Number(digits);

  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return null;
  }

  return {
    value: amount,
    text: `${amount} ₽`
  };
}

module.exports = {
  parseAmount
};
