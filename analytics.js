'use strict';

const { adminNav } = require('./admin_nav');

// Use only completed trip reports. Repeated license checks and order previews
// aren't evidence of a trip. The browser receives aggregates, never identifiers.
const sql = `WITH clock AS (SELECT NOW() AT TIME ZONE 'UTC' AS stamp),
activity AS (
  SELECT device_id, MAX(finished) AS recent,
    bool_or(finished < stamp - interval '7 days' AND finished >= stamp - interval '14 days') AS previous_week
  FROM trip_reports CROSS JOIN clock
  WHERE device_id IS NOT NULL AND device_id <> ''
    AND finished BETWEEN stamp - interval '30 days' AND stamp
    AND CASE WHEN receipt THEN received_bani IS NOT NULL ELSE real_price > 0 END
  GROUP BY device_id
), ride_stats AS (
  SELECT
    count(*) FILTER (WHERE recent >= stamp - interval '1 day') AS d1,
    count(*) FILTER (WHERE recent >= stamp - interval '7 days') AS d7,
    count(*) AS d30,
    count(*) FILTER (WHERE previous_week) AS previous,
    count(*) FILTER (WHERE previous_week AND recent >= stamp - interval '7 days') AS retained
  FROM activity CROSS JOIN clock
), subscriptions AS (
  SELECT
    count(*) FILTER (WHERE expires > stamp AND trial) AS trial_now,
    count(*) FILTER (WHERE expires > stamp AND trial AND recent >= first_seen) AS trial_used,
    count(*) FILTER (WHERE expires > stamp AND expires <= stamp + interval '3 days') AS soon,
    count(*) FILTER (WHERE expires <= stamp AND trial) AS trial_lost,
    count(*) FILTER (WHERE expires <= stamp AND NOT trial) AS lapsed,
    count(*) FILTER (WHERE expires > stamp AND first_seen <= stamp - interval '7 days'
      AND (recent IS NULL OR recent < stamp - interval '7 days')) AS quiet
  FROM (SELECT device_id, expires, first_seen, COALESCE(type LIKE 'Пробный%',false) AS trial
        FROM devices WHERE status = 'active' AND expires IS NOT NULL) d
  CROSS JOIN clock LEFT JOIN activity a ON d.device_id = a.device_id
  WHERE expires >= stamp - interval '30 days'
), purchases AS (
  SELECT count(*) AS buyers, count(*) FILTER (WHERE payments > 1) AS repeats
  FROM (SELECT p.device_id, count(*) AS payments
     FROM pay_claims p CROSS JOIN clock WHERE p.status='ok' AND p.product IN ('radar','both')
       AND p.decided <= stamp
     GROUP BY p.device_id, stamp HAVING MAX(p.decided) >= stamp - interval '30 days') paid
)
SELECT * FROM ride_stats CROSS JOIN subscriptions CROSS JOIN purchases`;

function render(data) {
  const n = key => Number(data[key] || 0).toLocaleString('ru-RU');
  const stat = (title, key) => '<div><strong>' + n(key) + '</strong><span>' + title + '</span></div>';
  const line = (label, value) => '<div class="metric"><dt>' + label + '</dt><dd>' + value + '</dd></div>';
  const ratio = (a,b) => Number(data[b]) ? n(a) + ' из ' + n(b) : '—';
  return `<!doctype html><html lang="ru"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Водители · Taxi Radar</title>
  <style>
  main{max-width:840px;margin:auto;font-variant-numeric:tabular-nums}
  h1{font-size:clamp(25px,4vw,32px);line-height:1.2;margin:0 0 6px}
  main p{margin:0 0 14px;color:var(--muted);font-size:14px}
  main section{background:white;padding:clamp(14px,3vw,24px);margin:14px 0}
  main h2{margin:0 0 12px;font-size:18px}
  .periods{display:flex;text-align:center;padding:12px 0 20px}
  .periods div{flex:1;min-width:0}.periods div+div{border-left:1px solid var(--line)}
  .periods span{display:block;color:var(--muted);font-size:13px}
  strong{font-size:clamp(21px,5vw,33px);color:var(--brand);overflow-wrap:anywhere}
  dl{margin:0}.metric{display:flex;gap:12px;justify-content:space-between;align-items:baseline;border-top:1px solid var(--line);padding:11px 0}
  dd{margin:0;font-weight:700;text-align:right;flex-shrink:0}
  .actions{display:flex;flex-wrap:wrap;gap:0 20px}
  main a,main summary{display:inline-flex;align-items:center;min-height:46px;font-weight:600;color:var(--brand)}
  main summary::after{content:'+';margin-left:12px}main details[open] summary::after{content:'−'}
  </style></head><body>${adminNav('/admin/analytics')}
  <main><h1>Водители</h1><p>Один телефон считается один раз за каждый период.</p>
  <section class="card"><h2>Завершили поездку</h2>
  <div class="periods">${stat('за сутки','d1')}${stat('за 7 дней','d7')}${stat('за 30 дней','d30')}</div>
  <dl>${line('Вернулись с прошлой недели',ratio('retained','previous'))}
  ${line('Есть доступ, нет поездок за неделю',n('quiet'))}</dl>
  <a href="/admin/trips">Проверить поездки</a></section>
  <section class="card"><h2>Доступ к Радару</h2>
  <dl>${line('Пробный период сейчас',n('trial_now'))}
  ${line('Совершили поездку на пробном',ratio('trial_used','trial_now'))}
  ${line('Истекает в ближайшие 3 дня',n('soon'))}
  ${line('Пробный истёк за 30 дней',n('trial_lost'))}
  ${line('Другой доступ истёк за 30 дней',n('lapsed'))}
  ${line('Оплатили через MIA за 30 дней',n('buyers'))}
  ${line('Из них оплатили повторно',n('repeats'))}</dl>
  <div class="actions"><a href="/admin/view-devices?state=expired">Истёкшие</a><a href="/admin/payments">Оплаты MIA</a></div></section>
  <details><summary>Как считаем</summary>
  <p>Учитываем только переданные завершённые поездки с подтверждённой суммой. Проверка ключа, просмотр заказа и записи на проверке сюда не входят. Если водитель не передал поездки, он может продолжать пользоваться приложением.</p>
  <p>Сравниваем последние семь суток с семью предыдущими. В строке без поездок учитываем только устройства, зарегистрированные неделю назад или раньше. Пробный период определяем по текущему типу доступа. Отключённые и заблокированные устройства в статистику доступа не входят.</p>
  <p>Повторная оплата означает, что до последней подтверждённой оплаты MIA на этом устройстве уже была другая оплата Радара через MIA. Выданные вручную ключи не считаем платежами.</p></details>
  </main></body></html>`;
}

module.exports = function analytics(app, pool) {
  app.get('/admin/analytics', async (_req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const result = await pool.query(sql);
      return res.type('html').send(render(result.rows[0]));
    } catch (err) {
      console.error('admin analytics', err.code || 'query failed');
      return res.status(503).send('Статистика временно недоступна. Обновите страницу через минуту.');
    }
  });
};
module.exports.render = render;
