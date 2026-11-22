// Тарифы «Отмены»: дни:цена через запятую в CANCEL_TARIFFS (Railway), по умолчанию 3:199,7:399,30:999.
// Чем длиннее срок, тем дешевле день (66 → 57 → 33 лея), поэтому выгоднее всего месяц.
// Месяц «Отмены» (999) даёт радар на месяц в подарок — см. extend() в payments.js.
// Пакет «Радар + Отмена» (product both) остаётся для старых приложений: BUNDLE_PRICE, по умолчанию 999.

// С 22.11.2026 по умолчанию только месяц за 599 (старая цена 999 — зачёркнутой): дни:цена:старая_цена.
function cancelTariffs() {
  const raw = process.env.CANCEL_TARIFFS || '30:599:999';
  const list = raw.split(',').map(p => {
    const [d, pr, old] = p.split(':').map(x => parseInt(String(x).trim(), 10));
    return old > pr ? { days: d, price: pr, old } : { days: d, price: pr };
  }).filter(t => t.days >= 1 && t.days <= 365 && t.price > 0);
  return list.length ? list.sort((a, b) => a.days - b.days) : [{ days: 30, price: 599 }];
}

function bundlePrice() {
  return Number(process.env.BUNDLE_PRICE || process.env.CANCEL_PRICE || 599);
}

// Строка над тарифами «Отмены» (с 2.6.7). Пусто в CANCEL_NOTE_RU — не показывать.
function cancelNote() {
  const ru = process.env.CANCEL_NOTE_RU ?? 'Пока дорабатываем «Отмену» — цена снижена: месяц «Отмены» за 599 лей, радар на месяц в подарок.';
  const ro = process.env.CANCEL_NOTE_RO ?? 'Cât timp îmbunătățim «Anularea» — preț redus: o lună de «Anulare» pentru 599 lei, radarul o lună cadou.';
  return ru ? { ru, ro } : null;
}

module.exports = { cancelTariffs, bundlePrice, cancelNote };
