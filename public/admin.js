import { addDays, confirmButton, definitionList, el, formatDate, request, showMessage } from './api.js';
import { createMap } from './map.js';

const PX_PER_MINUTE = 1.3;
const find = (selector) => document.querySelector(selector);
const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

const loginForm = find('#login-form');
const dashboard = find('#dashboard');
const shopSelect = find('#shop');
const searchInput = find('#search');

let overview;
let map;
let shopId;
let week;
let view = 'calendar';

// Runs an action and shows the login form again if the session has ended.
async function run(action) {
  showMessage('');
  try {
    await action();
  } catch (error) {
    if (error.status === 401) {
      dashboard.hidden = true;
      loginForm.hidden = false;
      if (error.message === 'Please log in.') return;
    }
    showMessage(error.message, 'error');
  }
}

// Short labels on small screens, so they don't cover each other.
const mapLabel = (shop) =>
  matchMedia('(max-width: 600px)').matches
    ? shop.name
    : `${shop.name} · ${shop.stats.today} today, ${shop.stats.week} in 7 days`;

async function load() {
  overview = await request('/api/admin/overview');
  loginForm.hidden = true;
  dashboard.hidden = false;

  if (!shopId) {
    shopId = overview.shops[0].id;
    week = overview.week;
    shopSelect.replaceChildren(...overview.shops.map((s) => new Option(s.name, s.id)));
  }
  // The map can only be created once the dashboard is visible.
  map ??= createMap(find('#map'), overview.shops, { label: mapLabel, onSelect: selectShop });
  for (const shop of overview.shops) map.setLabel(shop.id, mapLabel(shop));
  map.select(shopId);

  const { stats } = overview.shops.find((s) => s.id === shopId);
  find('#tiles').replaceChildren(...[
    ['Bookings today', stats.today],
    ['Next 7 days', stats.week],
    ['Expected income, 7 days', `${stats.income} ${overview.currency}`],
    ['Cancelled, 7 days', stats.cancelled],
  ].map(([label, value]) =>
    el('div', { className: 'tile' }, el('span', { textContent: label }), el('strong', { textContent: value }))));

  await loadView();
}

function selectShop(id) {
  shopId = Number(id);
  shopSelect.value = shopId;
  run(load);
}

async function loadView() {
  for (const tab of find('#tabs').children) tab.ariaSelected = tab.dataset.view === view;
  find('#calendar-view').hidden = view !== 'calendar';
  find('#list-view').hidden = view === 'calendar';
  find('#details').hidden = true;
  if (view === 'calendar') await loadCalendar();
  else await loadList();
}

async function cancelBooking(id) {
  await request(`/api/admin/bookings/${id}/cancel`, { method: 'POST' });
  await load();
}

function showDetails(booking) {
  const details = find('#details');
  details.replaceChildren(
    definitionList([
      ['Customer', booking.name],
      ['Phone', booking.phone],
      ['Service', booking.service],
      ['Barber', booking.barber],
      ['When', `${formatDate(booking.date)}, ${booking.start}–${booking.end}`],
      ['Code', booking.code],
    ]),
    confirmButton('Cancel booking', () => run(() => cancelBooking(booking.id))),
  );
  details.hidden = false;
  details.scrollIntoView({ block: 'nearest' });
}

function dayHead({ date, hours, dayOff }) {
  const head = el('div', { className: 'day-head' }, formatDate(date));
  if (!hours) {
    head.append(el('small', { className: 'muted', textContent: 'Closed' }));
  } else if (date >= overview.today) {
    const button = el('button', {
      type: 'button',
      className: 'secondary small',
      textContent: dayOff ? 'Open day' : 'Day off',
      title: dayOff ? 'Take bookings on this day' : 'Stop new bookings. Existing ones stay.',
    });
    button.addEventListener('click', () => run(async () => {
      await request(`/api/admin/days-off/${date}?shopId=${shopId}`, { method: dayOff ? 'DELETE' : 'PUT' });
      await load();
    }));
    head.append(button);
  }
  return head;
}

async function loadCalendar() {
  const { days, barbers, bookings } = await request(`/api/admin/week?shopId=${shopId}&start=${week}`);
  const hours = days.map((d) => d.hours).filter(Boolean);
  const open = Math.min(...hours.map((h) => toMinutes(h.open)));
  const close = Math.max(...hours.map((h) => toMinutes(h.close)));
  const height = `${(close - open) * PX_PER_MINUTE}px`;

  find('#week-label').textContent = `${formatDate(days[0].date)} – ${formatDate(days[6].date)}`;
  find('#legend').replaceChildren(...barbers.map((b) => el('span', { textContent: b.name })));

  const axis = el('div', { className: 'hours' });
  axis.style.height = height;
  for (let minute = open; minute < close; minute += 60) {
    const label = el('span', { textContent: `${String(minute / 60).padStart(2, '0')}:00` });
    label.style.top = `${(minute - open) * PX_PER_MINUTE}px`;
    axis.append(label);
  }

  // Each barber has their own column inside a day, so bookings never cover each other.
  const columns = days.map(({ date, hours: dayHours, dayOff }) => {
    const column = el('div', { className: dayOff || !dayHours ? 'day off' : 'day' });
    column.style.height = height;
    for (const booking of bookings.filter((b) => b.date === date)) {
      const lane = barbers.findIndex((b) => b.id === booking.barberId);
      const start = toMinutes(booking.start);
      const length = toMinutes(booking.end) - start;
      const block = el('button', {
        type: 'button',
        className: lane % 2 ? 'event second' : 'event',
        textContent: `${booking.start}${length < 30 ? ' ' : '\n'}${booking.name.split(' ')[0]}`,
        title: `${booking.start}–${booking.end} ${booking.service}, ${booking.name} (${booking.barber})`,
      });
      block.ariaLabel = `${formatDate(date)} ${block.title}`;
      Object.assign(block.style, {
        top: `${(start - open) * PX_PER_MINUTE}px`,
        height: `${length * PX_PER_MINUTE}px`,
        left: `${(lane * 100) / barbers.length}%`,
        width: `${100 / barbers.length}%`,
      });
      block.addEventListener('click', () => showDetails(booking));
      column.append(block);
    }
    return column;
  });

  find('#calendar').replaceChildren(
    el('div', { className: 'week' }, el('div'), ...days.map(dayHead), axis, ...columns),
  );
}

async function loadList() {
  const query = new URLSearchParams({ shopId, view, q: searchInput.value });
  const { total, bookings } = await request(`/api/admin/bookings?${query}`);
  const list = find('#list');
  if (total === 0) {
    list.replaceChildren(el('p', { className: 'muted', textContent: 'No bookings found.' }));
    return;
  }

  const headings = ['Date', 'Time', 'Customer', 'Phone', 'Service', 'Barber', 'Price', 'Code', ''];
  const rows = bookings.map((b) => {
    const cells = [
      formatDate(b.date), `${b.start}–${b.end}`, b.name, b.phone, b.service, b.barber,
      `${b.price} ${overview.currency}`, b.code,
    ].map((text) => el('td', { textContent: text }));
    const action = el('td');
    if (view === 'upcoming') action.append(confirmButton('Cancel', () => run(() => cancelBooking(b.id)), 'danger small'));
    return el('tr', {}, ...cells, action);
  });
  list.replaceChildren(
    el('table', {},
      el('thead', {}, el('tr', {}, ...headings.map((text) => el('th', { textContent: text })))),
      el('tbody', {}, ...rows)),
    el('p', { className: 'muted', textContent: `Showing ${bookings.length} of ${total}.` }),
  );
}

loginForm.addEventListener('submit', (event) => {
  event.preventDefault();
  run(async () => {
    const password = find('#password');
    await request('/api/admin/login', { method: 'POST', body: { password: password.value } });
    password.value = '';
    await load();
  });
});

shopSelect.addEventListener('change', () => selectShop(shopSelect.value));
searchInput.addEventListener('input', () => run(loadList));

find('#tabs').addEventListener('click', (event) => {
  if (!event.target.dataset.view) return;
  view = event.target.dataset.view;
  run(loadView);
});

for (const [id, days] of [['#previous', -7], ['#next', 7]]) {
  find(id).addEventListener('click', () => {
    week = addDays(week, days);
    run(loadView);
  });
}

find('#logout').addEventListener('click', () => run(async () => {
  await request('/api/admin/logout', { method: 'POST' });
  dashboard.hidden = true;
  loginForm.hidden = false;
}));

run(load);
