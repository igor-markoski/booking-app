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
