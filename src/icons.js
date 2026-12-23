// Small line icons drawn inline, so nothing is loaded from another site. All are decorative.
import { html } from './views.js';

const PATHS = {
  home: 'M3 11l9-8 9 8 M5 10v10h14V10 M10 20v-6h4v6',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M20 20l-4-4',
  list: 'M9 6h11 M9 12h11 M9 18h11 M4 6h.01 M4 12h.01 M4 18h.01',
  bell: 'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7 M10 20a2 2 0 0 0 4 0',
  check: 'M5 12l4 4 10-10',
  shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z M9 12l2 2 4-4',
  clipboard: 'M9 4h6v3H9z M9 5H6v15h12V5h-3 M9 12h6 M9 16h4',
  play: 'M8 5l11 7-11 7z',
  building: 'M5 21V4h14v17 M9 8h2 M13 8h2 M9 12h2 M13 12h2 M10 21v-5h4v5 M3 21h18',
  folder: 'M3 6h6l2 3h10v11H3z M8 14h8',
  camera: 'M4 8h4l2-3h4l2 3h4v11H4z M12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7',
  menu: 'M4 7h16 M4 12h16 M4 17h16',
  up: 'M12 19V6 M6 11l6-6 6 6',
  arrow: 'M5 12h14 M13 6l6 6-6 6',
  employer: 'M4 8h16v11H4z M9 8V5h6v3 M4 13h16',
  chart: 'M5 20V11 M12 20V4 M19 20v-6',
  alert: 'M12 4l9 16H3z M12 10v4 M12 17h.01',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 11v5 M12 8h.01',
  mobile: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1 M11 18h2',
  internet: 'M4 9a12 12 0 0 1 16 0 M7 13a7 7 0 0 1 10 0 M12 18h.01',
  bank: 'M3 6h18v12H3z M3 10h18 M7 15h3',
  utility: 'M13 3L5 14h6l-1 7 8-11h-6z',
  landlord: 'M3 11l9-8 9 8 M5 10v10h14V10',
  online_shop: 'M6 8h12l1 13H5z M9 8V6a3 3 0 0 1 6 0v2',
  shop: 'M4 10h16v10H4z M3 10l2-6h14l2 6 M9 20v-5h6v5',
  delivery: 'M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10',
  travel: 'M10 14L3 11l1-2 8 1 5-6c2-1 4 1 3 3l-6 5 1 8-2 1-3-7',
  insurance: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
  government: 'M3 9l9-5 9 5z M6 10v7 M10 10v7 M14 10v7 M18 10v7 M4 20h16',
  school: 'M2 9l10-5 10 5-10 5z M6 11v5c3 3 9 3 12 0v-5',
  health: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  subscription: 'M4 11a8 8 0 0 1 14-5l2 2 M20 4v4h-4 M20 13a8 8 0 0 1-14 5l-2-2 M4 20v-4h4',
  car: 'M4 16v-4l2-5h12l2 5v4z M4 12h16 M7 16v3 M17 16v3',
  other: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2 M12 17h.01',
};

// The icon of a type of service on its own flat colour.
export const tile = (service) => html`<span class="tile s-${service}">${icon(service)}</span>`;

export const icon = (name) => html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${PATHS[name] ?? PATHS.other}"/></svg>`;
