export async function request(url, { method = 'GET', body } = {}) {
  const res = await fetch(url, {
    method,
    headers: body && { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status });
  return data;
}

export function showMessage(text, type = '') {
  const message = document.querySelector('#message');
  message.textContent = text;
  message.className = type;
}

// Builds an element. Text is always added as text, never as HTML.
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export function formatDate(date, options = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
}

export function addDays(date, days) {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

export function definitionList(pairs) {
  return el('dl', {}, ...pairs.flatMap(([term, value]) => [
    el('dt', { textContent: term }),
    el('dd', { textContent: value }),
  ]));
}

// The first click asks for confirmation, so nothing is cancelled by accident.
export function confirmButton(label, action, className = 'danger') {
  const button = el('button', { type: 'button', className, textContent: label });
  button.addEventListener('click', () => {
    if (button.textContent === label) button.textContent = `Confirm: ${label.toLowerCase()}`;
    else action();
  });
  return button;
}
