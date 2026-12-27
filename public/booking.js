import { request, showMessage } from './api.js';

const form = document.querySelector('#booking-form');
const serviceSelect = document.querySelector('#service');
const dateInput = document.querySelector('#date');
const slotList = document.querySelector('#slots');
const submitButton = form.querySelector('button');

let latestLoad = 0;

function timeOption(time) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  Object.assign(input, { type: 'radio', name: 'time', value: time, required: true });
  const text = document.createElement('span');
  text.textContent = time;
  label.append(input, text);
  return label;
}

async function loadSlots() {
  const load = ++latestLoad;
  slotList.replaceChildren();
  if (!dateInput.value) return;

  const query = new URLSearchParams({ serviceId: serviceSelect.value, date: dateInput.value });
  const { slots } = await request(`/api/slots?${query}`);
  // Ignore the answer if the date or service changed while waiting for it.
  if (load !== latestLoad) return;

  if (slots.length === 0) {
    slotList.textContent = 'No free times on this day. Try another date.';
  } else {
    slotList.replaceChildren(...slots.map(timeOption));
  }
}

async function refresh() {
  showMessage('');
  try {
    await loadSlots();
  } catch (error) {
    showMessage(error.message, 'error');
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  submitButton.disabled = true;
  try {
    const booking = await request('/api/bookings', {
      method: 'POST',
      body: {
        serviceId: serviceSelect.value,
        date: dateInput.value,
        time: new FormData(form).get('time'),
        name: document.querySelector('#name').value,
        phone: document.querySelector('#phone').value,
      },
    });
    document.querySelector('#name').value = '';
    document.querySelector('#phone').value = '';
    await loadSlots();
    showMessage(`Booked: ${booking.service} on ${booking.date} at ${booking.time}.`, 'success');
  } catch (error) {
    if (error.status === 409) await loadSlots();
    showMessage(error.message, 'error');
  } finally {
    submitButton.disabled = false;
  }
});

serviceSelect.addEventListener('change', refresh);
dateInput.addEventListener('change', refresh);

const { services, currency, firstDate, lastDate, nextOpenDate } = await request('/api/services');
for (const { id, name, duration, price } of services) {
  serviceSelect.add(new Option(`${name} (${duration} min, ${price} ${currency})`, id));
}
Object.assign(dateInput, { min: firstDate, max: lastDate, value: nextOpenDate });
await refresh();
