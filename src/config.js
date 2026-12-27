// Opening hours by weekday (0 = Sunday). null means closed.
export const OPENING_HOURS = {
  0: null,
  1: { open: '09:00', close: '17:00' },
  2: { open: '09:00', close: '17:00' },
  3: { open: '09:00', close: '17:00' },
  4: { open: '09:00', close: '17:00' },
  5: { open: '09:00', close: '17:00' },
  6: { open: '09:00', close: '14:00' },
};

// Duration is in minutes.
export const DEFAULT_SERVICES = [
  { name: 'Haircut', duration: 30, price: 15 },
  { name: 'Beard trim', duration: 15, price: 8 },
  { name: 'Haircut and beard', duration: 45, price: 20 },
];

export const CURRENCY = 'EUR';
export const SLOT_STEP = 15;
export const MAX_DAYS_AHEAD = 60;
