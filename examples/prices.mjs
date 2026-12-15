import { getMailingOptions } from './client.mjs';

const { services, pricing } = await getMailingOptions();
console.log(pricing);
for (const { name, priceCents } of services) {
  const amount = Number.isSafeInteger(priceCents) && priceCents > 0
    ? '$' + (priceCents / 100).toFixed(2) : 'Unavailable';
  console.log(name, amount);
}
