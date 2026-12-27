import { confirmButton, definitionList, el, formatDate, request, showMessage } from './api.js';

const form = document.querySelector('#lookup-form');
const result = document.querySelector('#result');
let proof;

function show(booking) {
  const children = [
    el('h2', { textContent: booking.status === 'cancelled' ? 'Cancelled booking' : 'Your booking' }),
    definitionList([
      ['Code', booking.code],
      ['Shop', booking.shop],
      ['Service', booking.service],
      ['Barber', booking.barber],
      ['Date', formatDate(booking.date)],
      ['Time', `${booking.start}–${booking.end}`],
      ['Price', `${booking.price} ${booking.currency}`],
    ]),
  ];
  if (booking.canCancel) {
    children.push(confirmButton('Cancel booking', async () => {
      try {
        show(await request('/api/bookings/cancel', { method: 'POST', body: proof }));
        showMessage('Your booking is cancelled.', 'success');
      } catch (error) {
        showMessage(error.message, 'error');
      }
    }));
  }
  result.replaceChildren(...children);
  result.hidden = false;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  result.hidden = true;
  showMessage('');
  proof = {
    code: document.querySelector('#code').value,
    phone: document.querySelector('#phone').value,
  };
  try {
    show(await request('/api/bookings/lookup', { method: 'POST', body: proof }));
  } catch (error) {
    showMessage(error.message, 'error');
  }
});
