function applyAmountToTemplate(template, amountText) {
  const source = String(template || '');

  if (!source.trim()) {
    return `К оплате наличными: ${amountText}.`;
  }

  if (source.includes('{amount}')) {
    return removeDuplicateCurrency(source.replaceAll('{amount}', amountText));
  }

  const paymentPattern = /К\s+оплате\s+наличными:\s*₽/iu;

  if (paymentPattern.test(source)) {
    return removeDuplicateCurrency(source.replace(paymentPattern, `К оплате наличными: ${amountText}`));
  }

  return `${source.replace(/\s+$/u, '')}\n\nК оплате наличными: ${amountText}.`;
}

function buildTransferTemplate(template, apartmentNumber) {
  const source = String(template || '');
  const withoutCashPayment = removeCashPaymentParagraph(source).replace(/\s+$/u, '');
  const header = `(Информация по заселению ${apartmentNumber})`;

  if (withoutCashPayment.startsWith('(Информация по заселению')) {
    return withoutCashPayment;
  }

  return `${header}\n${withoutCashPayment}`;
}

function removeCashPaymentParagraph(template) {
  return String(template || '').replace(/^[^\S\r\n]*К\s+оплате\s+наличными:.*(?:\r?\n)?/imu, '');
}

function removeDuplicateCurrency(text) {
  return String(text || '').replace(/(\d[\d\s]*\s*₽)\s*₽/gu, '$1');
}

module.exports = {
  applyAmountToTemplate,
  buildTransferTemplate,
  removeCashPaymentParagraph
};
