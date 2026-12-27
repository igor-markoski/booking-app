import { el } from './api.js';

// A street map with one marker per shop. Leaflet is loaded by the page.
export function createMap(container, shops, { label, onSelect }) {
  const { L } = window;
  const map = L.map(container, { scrollWheelZoom: false });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  const markers = new Map();
  for (const [index, shop] of shops.entries()) {
    // The pin has the same colour as the shop's card.
    const icon = L.divIcon({
      className: '',
      html: el('span', { className: `pin pin-${index % 3}` }),
      iconSize: [24, 24],
      iconAnchor: [12, 29],
    });
    const marker = L.marker([shop.lat, shop.lng], { icon, title: shop.name, alt: shop.name }).addTo(map);
    marker.bindTooltip(el('span', { textContent: label(shop) }), { permanent: true, direction: 'bottom', offset: [0, -2] });
    marker.on('click', () => onSelect(shop.id));
    markers.set(shop.id, marker);
  }
  map.fitBounds(shops.map((shop) => [shop.lat, shop.lng]), { padding: [60, 60] });

  return {
    select(id) {
      for (const [shopId, marker] of markers) marker.setOpacity(shopId === id ? 1 : 0.5);
    },
    setLabel(id, text) {
      markers.get(id).setTooltipContent(el('span', { textContent: text }));
    },
  };
}
