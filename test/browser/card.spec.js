import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// The demo's trips are relative to "today"; a fixed clock makes "today" Wednesday 21 October 2026.
const NOW = new Date('2026-10-21T12:00:00+02:00');
// A blank map tile: the tests never touch OpenStreetMap's servers.
const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

/** Opens the demo; returns the errors and the hosts outside localhost the page talked to. */
async function openDemo(page, query = '') {
  const errors = [];
  const hosts = new Set();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => { const { hostname } = new URL(r.url()); if (hostname !== 'localhost') hosts.add(hostname); });
  await page.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: TILE }));
  await page.clock.setFixedTime(NOW);
  await page.goto(`/test/demo.html${query}`);
  await expect(trips(page)).not.toHaveCount(0);
  return { errors, hosts };
}

const card = (page) => page.locator('mercedes-trips-card');
const trips = (page) => card(page).locator('button.trip');
const chip = (page, key) => card(page).locator(`.chip[data-key="${key}"]`);

test('the last 7 days, grouped by day, with their totals', async ({ page }) => {
  const { errors, hosts } = await openDemo(page);
  await expect(trips(page)).toHaveCount(12);
  await expect(card(page).locator('.day-head')).toHaveCount(5);
  await expect(card(page).locator('.day-head').first()).toContainText('Hoy, 21 de octubre');
  await expect(card(page).locator('.day-head').nth(1)).toContainText('Ayer, 20 de octubre');
  await expect(chip(page, '7d')).toHaveAttribute('aria-pressed', 'true');

  const stats = card(page).locator('.instrument .stat-value');
  await expect(stats.nth(0)).toHaveText(/^408,9\s*km$/);
  await expect(stats.nth(1)).toHaveText('12');
  // Compared with the 7 days before, from /totals.
  await expect(card(page).locator('.instrument-caption')).toHaveText('Comparado con los 7 días anteriores');
  await expect(card(page).locator('.stat-delta').first()).toContainText('▲');

  // Every trip is on the map: a line and both ends.
  expect(await card(page).evaluate((el) => el._mapLayers.length)).toBe(36);
  expect(errors).toEqual([]);
  expect([...hosts]).toEqual(['tile.openstreetmap.org']);   // nothing else leaves the browser
});

test('quick periods and back to 7 days', async ({ page }) => {
  const { errors } = await openDemo(page);
  const back = card(page).locator('#btn-clear-filter');
  await expect(back).toBeHidden();

  await chip(page, 'today').click();
  await expect(trips(page)).toHaveCount(4);
  await expect(chip(page, 'today')).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, '7d')).not.toHaveAttribute('aria-pressed');
  await expect(card(page).locator('.instrument-caption')).toHaveText('Comparado con el día anterior');

  await chip(page, 'yesterday').click();
  await expect(trips(page)).toHaveCount(2);

  await expect(back).toBeVisible();
  await back.click();
  await expect(trips(page)).toHaveCount(12);
  await expect(back).toBeHidden();
  expect(errors).toEqual([]);
});

test('a custom range with an hour window', async ({ page }) => {
  const { errors } = await openDemo(page);
  const custom = card(page).locator('#chip-custom');
  await custom.click();
  await expect(custom).toHaveAttribute('aria-expanded', 'true');
  await card(page).locator('#f-start').fill('2026-10-18');
  await card(page).locator('#f-end').fill('2026-10-21');
  await card(page).locator('#f-hour-start').selectOption('18');
  await card(page).locator('#f-hour-end').selectOption('23');
  await card(page).locator('#btn-apply-custom').click();

  // Yesterday at 19:40 and 22:34, and three days ago at 18:30.
  await expect(trips(page)).toHaveCount(3);
  await expect(trips(page).locator('.time').first()).toHaveText('22:34');
  await expect(card(page).locator('#filter-summary-text')).toContainText('de 18:00 a 23:00');
  await expect(card(page).locator('.instrument-caption')).toHaveText('Comparado con los 4 días anteriores');
  expect(errors).toEqual([]);
});

test('an empty period offers a wider one', async ({ page }) => {
  await openDemo(page);
  await card(page).locator('#chip-custom').click();
  await card(page).locator('#f-start').fill('2027-01-01');
  await card(page).locator('#f-end').fill('2027-01-31');
  await card(page).locator('#btn-apply-custom').click();
  await expect(card(page).locator('.empty-title')).toHaveText('No hay trayectos en estas fechas');
  await card(page).locator('#empty-cta').click();
  await expect(chip(page, 'month')).toHaveAttribute('aria-pressed', 'true');
  await expect(trips(page)).toHaveCount(12);
});

test('opening a trip shows its details, and clicking it again closes it', async ({ page }) => {
  const { errors } = await openDemo(page);
  const first = trips(page).first();
  await first.click();
  await expect(first).toHaveAttribute('aria-expanded', 'true');
  const detail = card(page).locator('.trip-detail');
  await expect(detail).toHaveCount(1);
  await expect(detail).toContainText('Salida: Plaza de San Miguel, Sol, Madrid');
  await expect(detail).toContainText('Llegada: Calle de Alcalá, 42, Centro, Madrid');
  await expect(card(page).locator('.trip-list')).toHaveClass(/has-selection/);
  expect(await card(page).evaluate((el) => el._selectedTrip?.id)).toBe(4);

  await first.click();
  await expect(first).toHaveAttribute('aria-expanded', 'false');
  await expect(detail).toHaveCount(0);
  await expect(card(page).locator('.trip-list')).not.toHaveClass(/has-selection/);
  expect(errors).toEqual([]);
});

test('English, from the user\'s language', async ({ page }) => {
  await openDemo(page, '?lang=en');
  await expect(card(page).locator('.card-title')).toHaveText('Trip logbook');
  await expect(chip(page, 'today')).toHaveText('Today');
  await expect(card(page).locator('.day-head').first()).toContainText('Today, October 21');
  await expect(card(page).locator('.instrument .stat-value').first()).toHaveText(/^408\.9\s*km$/);
});

test('light and dark follow the theme', async ({ page }) => {
  await openDemo(page);
  await expect(card(page).locator('.card')).toHaveClass(/dark/);
  await openDemo(page, '?theme=light');
  await expect(card(page).locator('.card')).not.toHaveClass(/dark/);
});

test('fits a phone without scrolling sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { errors } = await openDemo(page, '?w=360');
  const columns = await card(page).locator('.instrument').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  expect(columns).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const box = await card(page).boundingBox();
  expect(box.width).toBeLessThanOrEqual(360);
  expect(errors).toEqual([]);
});

// The car's live position: the demo parks it where today's last trip ended.
const strip = (page) => card(page).locator('#live-strip');
const followBtn = (page) => card(page).locator('#btn-follow');

/** New states for some of the car's entities, as Home Assistant would push them. */
async function pushStates(page, states) {
  await card(page).evaluate((el, states) => {
    const now = new Date().toISOString();
    const next = { ...el._hass.states };
    for (const [id, st] of Object.entries(states)) next[id] = { attributes: {}, last_updated: now, ...st };
    el.hass = { ...el._hass, states: next };
  }, states);
}
const at = (lat, lon) => ({ state: 'not_home', attributes: { latitude: lat, longitude: lon } });
const TRACKER = 'device_tracker.eqb_300_device_tracker';
const ACTIVE = 'sensor.mercedes_trips_active_trip';
const mapCenter = (page) => card(page).evaluate((el) => { const c = el._map.getCenter(); return [+c.lat.toFixed(4), +c.lng.toFixed(4)]; });
const trail = (page) => card(page).evaluate((el) => el._carTrail?.getLatLngs().length ?? 0);

test('the parked car, where today\'s last trip ended', async ({ page }) => {
  const { errors } = await openDemo(page);
  await expect(strip(page)).toBeVisible();
  await expect(card(page).locator('#live-place')).toHaveText('Calle de Alcalá 42');
  await expect(card(page).locator('#live-meta')).toHaveText('78 % · 312 km');
  // Parked since today's last trip ended, at 10:05; it's 12:00.
  await expect(card(page).locator('#live-ago')).toHaveText(/^Aparcado desde hace 1 h 55 min · actualizado hace 40/);
  await expect(card(page).locator('.mt-car')).toHaveCount(1);
  await expect(card(page).locator('.mt-car')).not.toHaveClass(/driving/);
  await expect(card(page).locator('.mt-car .parked')).toBeVisible();    // a car, not the driving arrow
  await expect(card(page).locator('.mt-car .arrow')).toBeHidden();
  await expect(followBtn(page)).toHaveText('Ver el coche');
  await expect(followBtn(page)).toHaveAttribute('aria-pressed', 'false');
  expect(await trail(page)).toBe(0);
  expect(errors).toEqual([]);
});

test('driving: the car moves on the map, which follows it until dragged', async ({ page }) => {
  const { errors } = await openDemo(page);
  // A trip starts: the integration's sensor turns active and the API has the trip.
  await page.evaluate(() => {
    const d = new Date(); d.setHours(10, 30, 0, 0);
    window.demoActiveTrip = { start_time: d.toISOString(), waypoints: [[40.4183, -3.6966, null, null], [40.4193, -3.6931, null, null]] };
  });
  await pushStates(page, { [ACTIVE]: { state: 'active' }, [TRACKER]: at(40.4253, -3.6905) });
  await expect(card(page).locator('#active-badge')).toBeVisible();
  await expect(card(page).locator('#live-place')).toHaveText('En ruta desde 10:30');
  await expect(card(page).locator('.mt-car')).toHaveClass(/driving/);
  await expect(card(page).locator('.mt-car .arrow')).toBeVisible();
  await expect(card(page).locator('.mt-car .parked')).toBeHidden();
  await expect(followBtn(page)).toHaveText('Siguiendo al coche');
  await expect(followBtn(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => trail(page)).toBe(3);                  // the logged route, then the car
  await expect.poll(() => mapCenter(page)).toEqual([40.4253, -3.6905]);
  // The ring round the marker fills up until the next fix is due.
  const ring = card(page).locator('.mt-car .ring .fill');
  await expect(ring).toHaveClass(/run/);
  await expect(ring).toHaveCSS('animation-duration', '120s');

  // Two minutes later: a new fix. The map keeps the car in view.
  await pushStates(page, { [TRACKER]: at(40.4335, -3.6889) });
  await expect.poll(() => trail(page)).toBe(4);
  await expect.poll(() => mapCenter(page)).toEqual([40.4335, -3.6889]);

  // Dragging the map stops the following; the car still moves.
  const box = await card(page).locator('#map').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 120, box.y + box.height / 2 - 60, { steps: 8 });
  await page.mouse.up();
  await expect(followBtn(page)).toHaveText('Seguir al coche');
  await expect(followBtn(page)).toHaveAttribute('aria-pressed', 'false');
  const dragged = await mapCenter(page);
  await pushStates(page, { [TRACKER]: at(40.4405, -3.6914) });
  await expect.poll(() => trail(page)).toBe(5);
  expect(await mapCenter(page)).toEqual(dragged);

  // The button brings it back.
  await followBtn(page).click();
  await expect(followBtn(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => mapCenter(page)).toEqual([40.4405, -3.6914]);

  // The trip ends: no route in progress, and the car is parked again.
  await page.evaluate(() => { window.demoActiveTrip = null; });
  await pushStates(page, { [ACTIVE]: { state: 'idle' } });
  await expect(card(page).locator('#active-badge')).toBeHidden();
  await expect(card(page).locator('#live-place')).toHaveText('Aparcado');
  await expect(card(page).locator('.mt-car')).not.toHaveClass(/driving/);
  await expect.poll(() => trail(page)).toBe(0);
  expect(errors).toEqual([]);
});

test('in a zone, the strip names it as Home Assistant does', async ({ page }) => {
  const { errors } = await openDemo(page);
  await card(page).evaluate((el) => { el.hass = { ...el._hass, formatEntityState: (st) => (st.state === 'home' ? 'En casa' : st.state) }; });
  await pushStates(page, { [TRACKER]: { state: 'home', attributes: { latitude: 40.4183, longitude: -3.6966 } } });
  await expect(card(page).locator('#live-place')).toHaveText('En casa');
  expect(errors).toEqual([]);
});

test('a late fix: the ring stays full and blinks until it arrives', async ({ page }) => {
  const { errors } = await openDemo(page);
  const ring = card(page).locator('.mt-car .ring .fill');
  const late = new Date(NOW.getTime() - 200_000).toISOString();       // 200 s before the page's clock: past the 120 s rhythm
  await pushStates(page, { [ACTIVE]: { state: 'active' }, [TRACKER]: { ...at(40.4253, -3.6905), last_updated: late } });
  await expect(card(page).locator('.mt-car')).toHaveClass(/driving/);
  await expect(ring).toHaveClass(/late/);
  await expect(ring).not.toHaveClass(/run/);
  await pushStates(page, { [TRACKER]: at(40.4335, -3.6889) });       // it arrives: the ring starts over
  await expect(ring).toHaveClass(/run/);
  await expect(ring).not.toHaveClass(/late/);
  expect(errors).toEqual([]);
});

test('no position from the tracker: no strip, marker or button', async ({ page }) => {
  const { errors } = await openDemo(page);
  await expect(strip(page)).toBeVisible();
  await pushStates(page, { [TRACKER]: { state: 'unavailable', attributes: {} } });
  await expect(strip(page)).toBeHidden();
  await expect(followBtn(page)).toBeHidden();
  await expect(card(page).locator('.mt-car')).toHaveCount(0);
  await pushStates(page, { [TRACKER]: at(40.4183, -3.6966) });          // back again
  await expect(strip(page)).toBeVisible();
  await expect(card(page).locator('.mt-car')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('picking a period while driving stops following, to show its trips', async ({ page }) => {
  const { errors } = await openDemo(page);
  await pushStates(page, { [ACTIVE]: { state: 'active' }, [TRACKER]: at(40.4253, -3.6905) });
  await expect(followBtn(page)).toHaveAttribute('aria-pressed', 'true');
  await chip(page, 'today').click();
  await expect(trips(page)).toHaveCount(4);
  await expect(followBtn(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(followBtn(page)).toHaveText('Seguir al coche');
  expect(errors).toEqual([]);
});

test('moved since the last trip without logging one: no parked time', async ({ page }) => {
  const { errors } = await openDemo(page);
  await expect(card(page).locator('#live-ago')).toHaveText(/^Aparcado desde hace/);
  await pushStates(page, { [TRACKER]: at(40.4300, -3.6894) });          // 1.4 km away, too short to be a trip
  await expect(card(page).locator('#live-place')).toHaveText('Aparcado');
  await expect(card(page).locator('#live-ago')).toHaveText('Actualizado ahora');
  expect(errors).toEqual([]);
});

// ── Languages ────────────────────────────────────────────────────────────
// The card's own tables, read from its source as the browser gets them.
const STRINGS = (() => {
  const src = readFileSync(new URL('../../custom_components/mercedes_trips/frontend/mercedes-trips-card.js', import.meta.url), 'utf8');
  const start = src.indexOf('const STRINGS = {') + 'const STRINGS = '.length;
  return Function(`return ${src.slice(start, src.indexOf('\n};', start) + 2)}`)();
})();

test('every language has every text, with the same placeholders', () => {
  const placeholders = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const [lang, table] of Object.entries(STRINGS)) {
    expect(Object.keys(table).sort(), lang).toEqual(Object.keys(STRINGS.en).sort());
    for (const [key, text] of Object.entries(table)) {
      expect(text.trim(), `${lang} ${key}`).not.toBe('');
      expect(placeholders(text), `${lang} ${key}`).toBe(placeholders(STRINGS.en[key]));
    }
  }
  expect(Object.keys(STRINGS).length).toBeGreaterThan(50);
});

// [Home Assistant's language, the table it gets]
for (const [lang, table] of [['de', 'de'], ['pt', 'pt'], ['pt-BR', 'pt-br'], ['zh-Hans', 'zh'], ['zh-Hant', 'zh-hant'],
  ['zh-TW', 'zh-hant'], ['sr-Latn', 'sr-latn'], ['nb', 'nb'], ['gsw', 'de'], ['ar', 'ar'], ['ja', 'ja'], ['xx', 'en']]) {
  test(`the ${lang} user gets the ${table} texts`, async ({ page }) => {
    const { errors } = await openDemo(page, `?lang=${lang}`);
    await expect(card(page).locator('.card-title')).toHaveText(STRINGS[table].title);
    await expect(chip(page, 'today')).toHaveText(STRINGS[table]['filter.today']);
    await expect(followBtn(page)).toHaveText(STRINGS[table]['live.show']);
    expect(errors).toEqual([]);
  });
}

test('right to left: the card follows the language, the map stays left to right', async ({ page }) => {
  // Where the car sits on the map, from its left edge, in a language.
  const carX = async (lang, dir) => {
    await page.addInitScript((d) => document.addEventListener('DOMContentLoaded', () => { document.documentElement.dir = d; }), dir);
    const { errors } = await openDemo(page, `?lang=${lang}`);
    await followBtn(page).click();
    const [box, marker] = await Promise.all([card(page).locator('#map').boundingBox(), card(page).locator('.mt-car').boundingBox()]);
    expect(errors).toEqual([]);
    return marker.x - box.x;
  };
  const ltr = await carX('en', 'ltr');
  const rtl = await carX('ar', 'rtl');
  const direction = (sel) => card(page).locator(sel).evaluate((el) => getComputedStyle(el).direction);
  expect(await direction('.card')).toBe('rtl');
  expect(await direction('#map-container')).toBe('ltr');
  expect(Math.abs(rtl - ltr)).toBeLessThan(2);
});
