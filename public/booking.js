import { addDays, definitionList, el, formatDate, request, showMessage } from './api.js';
import { createMap } from './map.js';

const find = (selector) => document.querySelector(selector);
const form = find('#booking-form');
const dateInput = find('#date');
const slotList = find('#slots');
const submitButton = form.querySelector('[type="submit"]');

const { shops, services, currency, firstDate, lastDate, nextOpenDate } = await request('/api/config');
let date = nextOpenDate;
let latestLoad = 0;

const chosen = (name) => new FormData(form).get(name);
const shop = () => shops.find((s) => String(s.id) === chosen('shop'));
const service = () => services.find((s) => String(s.id) === chosen('service'));
const barber = () => shop().barbers.find((b) => String(b.id) === chosen('barber'));

function radio(name, value, className, checked, ...content) {
  const input = el('input', { type: 'radio', name, value, checked, required: true });
  return el('label', { className }, input, el('span', {}, ...content));
}

const card = (title, subtitle) => [el('strong', { textContent: title }), el('small', { textContent: subtitle })];

function renderBarbers() {
  find('#barbers').replaceChildren(
    radio('barber', '', 'chip', true, 'Any barber'),
    ...shop().barbers.map((b) => radio('barber', b.id, 'chip', false, b.name)),
  );
}

function renderSummary() {
  find('#summary').replaceChildren(definitionList([
    ['Shop', shop().name],
    ['Service', service().name],
    ['Barber', barber()?.name ?? 'Any barber'],
    ['Date', date ? formatDate(date) : '–'],
    ['Time', chosen('time') ?? '–'],
    ['Price', `${service().price} ${currency}`],
  ]));
}

function timeGroup(label, times) {
  if (times.length === 0) return [];
  return [
    el('p', { className: 'group-label', textContent: label }),
    el('div', { className: 'chips' }, ...times.map((t) => radio('time', t, 'chip', false, t))),
  ];
}

async function loadSlots() {
  const load = ++latestLoad;
  slotList.replaceChildren();
  renderSummary();
  if (!date) return;

  const query = new URLSearchParams({
    shopId: chosen('shop'),
    serviceId: chosen('service'),
    barberId: chosen('barber'),
    date,
  });
  const { slots } = await request(`/api/slots?${query}`);
  // Ignore the answer if something else was chosen while waiting for it.
  if (load !== latestLoad) return;

  if (slots.length === 0) {
    slotList.replaceChildren(el('p', { className: 'muted', textContent: 'No free times on this day. Try another date.' }));
  } else {
    slotList.replaceChildren(
      ...timeGroup('Morning', slots.filter((t) => t < '12:00')),
      ...timeGroup('Afternoon', slots.filter((t) => t >= '12:00')),
    );
  }
  renderSummary();
}

function refresh() {
  showMessage('');
  return loadSlots().catch((error) => showMessage(error.message, 'error'));
}

function showConfirmation(booking) {
  const again = el('button', { type: 'button', className: 'wide', textContent: 'Book another' });
  again.addEventListener('click', () => location.reload());
  const confirmation = find('#confirmation');
  confirmation.replaceChildren(
    el('h2', { textContent: 'Your booking is confirmed' }),
    el('p', { className: 'muted', textContent: 'Keep this code. You need it to see or cancel the booking.' }),
    el('p', { className: 'code', textContent: booking.code }),
    definitionList([
      ['Shop', booking.shop],
      ['Service', booking.service],
      ['Barber', booking.barber],
      ['Date', formatDate(booking.date)],
      ['Time', `${booking.start}–${booking.end}`],
      ['Price', `${booking.price} ${booking.currency}`],
    ]),
    again,
  );
  form.hidden = true;
  confirmation.hidden = false;
  window.scrollTo(0, 0);
}

form.addEventListener('change', (event) => {
  const { name } = event.target;
  if (name === 'time') return renderSummary();
  if (name === 'shop') {
    renderBarbers();
    map.select(shop().id);
  }
  if (name === 'day') date = dateInput.value = event.target.value;
  if (event.target === dateInput) {
    date = dateInput.value;
    for (const input of form.querySelectorAll('[name="day"]')) input.checked = input.value === date;
  }
  if (['shop', 'service', 'barber', 'day'].includes(name) || event.target === dateInput) refresh();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!chosen('time')) return showMessage('Choose a time.', 'error');
  submitButton.disabled = true;
  showMessage('');
  try {
    showConfirmation(await request('/api/bookings', {
      method: 'POST',
      body: {
        shopId: chosen('shop'),
        serviceId: chosen('service'),
        barberId: chosen('barber'),
        date,
        time: chosen('time'),
        name: find('#name').value,
        phone: find('#phone').value,
      },
    }));
  } catch (error) {
    if (error.status === 409) await loadSlots();
    showMessage(error.message, 'error');
  } finally {
    submitButton.disabled = false;
  }
});

find('#shops').replaceChildren(
  ...shops.map((s, i) => radio('shop', s.id, 'choice', i === 0, ...card(s.name, s.area))),
);
find('#services').replaceChildren(
  ...services.map((s, i) => radio('service', s.id, 'choice', i === 0, ...card(s.name, `${s.duration} min · ${s.price} ${currency}`))),
);
find('#dates').replaceChildren(
  ...Array.from({ length: 14 }, (_, i) => addDays(firstDate, i)).map((day) =>
    radio('day', day, 'chip', day === date, formatDate(day))),
);
// The date chips are only shortcuts, so none of them is required.
for (const input of form.querySelectorAll('[name="day"]')) input.required = false;
Object.assign(dateInput, { min: firstDate, max: lastDate, value: date });
renderBarbers();

const map = createMap(find('#map'), shops, {
  label: (s) => s.name,
  onSelect: (id) => form.querySelector(`[name="shop"][value="${id}"]`).click(),
});
map.select(shop().id);
await refresh();
