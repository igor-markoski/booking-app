import { request, showMessage } from './api.js';

const loginForm = document.querySelector('#login-form');
const dashboard = document.querySelector('#dashboard');
const dayInput = document.querySelector('#day');
const dayOffButton = document.querySelector('#day-off');
const dayStatus = document.querySelector('#day-status');
const list = document.querySelector('#bookings');

let isDayOff = false;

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

function bookingRow({ id, start, end, name, phone, service, status }) {
  const row = document.createElement('li');
  row.className = status;
  const details = document.createElement('span');
  details.textContent = `${start}–${end} · ${service} · ${name}, ${phone}`;
  row.append(details);

  if (status === 'confirmed') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary';
    button.textContent = 'Cancel';
    // Cancelling takes two clicks, so it can't happen by accident.
    button.addEventListener('click', () => {
      if (button.textContent === 'Cancel') {
        button.textContent = 'Confirm cancel';
        return;
      }
      run(async () => {
        await request(`/api/admin/bookings/${id}/cancel`, { method: 'POST' });
        await loadDay();
      });
    });
    row.append(button);
  }
  return row;
}

async function loadDay() {
  const query = dayInput.value ? `?date=${dayInput.value}` : '';
  const { date, dayOff, bookings } = await request(`/api/admin/day${query}`);

  loginForm.hidden = true;
  dashboard.hidden = false;
  dayInput.value = date;
  isDayOff = dayOff;
  dayOffButton.textContent = dayOff ? 'Open this day' : 'Mark as day off';

  const active = bookings.filter((b) => b.status === 'confirmed').length;
  const count = `${active} active booking${active === 1 ? '' : 's'}.`;
  dayStatus.textContent = dayOff ? `Day off. ${count}` : count;
  list.replaceChildren(...bookings.map(bookingRow));
}

loginForm.addEventListener('submit', (event) => {
  event.preventDefault();
  run(async () => {
    const password = document.querySelector('#password');
    await request('/api/admin/login', { method: 'POST', body: { password: password.value } });
    password.value = '';
    await loadDay();
  });
});

dayInput.addEventListener('change', () => run(loadDay));

dayOffButton.addEventListener('click', () =>
  run(async () => {
    await request(`/api/admin/days-off/${dayInput.value}`, { method: isDayOff ? 'DELETE' : 'PUT' });
    await loadDay();
  }),
);

document.querySelector('#logout').addEventListener('click', () =>
  run(async () => {
    await request('/api/admin/logout', { method: 'POST' });
    dashboard.hidden = true;
    loginForm.hidden = false;
  }),
);

run(loadDay);
