/** Inline SVG icons (24×24, stroke = currentColor). Hand-drawn for this app, no icon font. */
const s = (body: string, cls = '') =>
  `<svg class="ic ${cls}" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  logo: `<svg class="logo" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb36b"/><stop offset="1" stop-color="#ff5a1f"/></linearGradient></defs><path d="M16 3 29 10v12L16 29 3 22V10z" fill="none" stroke="url(#lg)" stroke-width="2.2" stroke-linejoin="round"/><path class="logo-floor" d="M9 13.5 16 10l7 3.5-7 3.5z" fill="url(#lg)" opacity=".9"/><path d="M9 13.5v6L16 23v-6M23 13.5v6L16 23" fill="none" stroke="url(#lg)" stroke-width="1.6" stroke-linejoin="round" opacity=".7"/></svg>`,
  select: s('<path d="M5 3l14 8-6 1.6L10 19z"/><path d="m13 12.6 4.5 5.4"/>'),
  wall: s(
    '<path d="M4 18 10 6l10 4"/><circle cx="4" cy="18" r="1.6"/><circle cx="10" cy="6" r="1.6"/><circle cx="20" cy="10" r="1.6"/>',
  ),
  room: s('<rect x="4" y="5" width="16" height="14" rx="1"/><path d="M4 9h3M17 19v-3"/>'),
  door: s(
    '<path d="M5 20V5h8v15"/><path d="M13 5c4 1 6 5 6 9"/><circle cx="11" cy="13" r=".8" fill="currentColor"/><path d="M3 20h18"/>',
  ),
  window: s('<rect x="4" y="5" width="16" height="14" rx="1"/><path d="M12 5v14M4 12h16"/>'),
  undo: s('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
  redo: s('<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'),
  plan2d: s('<path d="M3 6v13l6-3 6 3 6-3V3l-6 3-6-3z"/><path d="M9 3v13M15 6v13"/>'),
  cube: s('<path d="M12 2 21 7v10l-9 5-9-5V7z"/><path d="m3 7 9 5 9-5M12 12v10"/>', 'spin-y'),
  walk: s('<circle cx="13" cy="4" r="2"/><path d="m9 22 2-7 3 3v4M7 12l3-4 4 1 3 3M11 15l-1-5"/>'),
  orbit: s('<ellipse cx="12" cy="12" rx="10" ry="4"/><circle cx="12" cy="12" r="3"/>', 'orbit'),
  sun: s(
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>',
    'sun',
  ),
  moon: s('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
  sunset: s(
    '<path d="M3 18h18M6 14a6 6 0 0 1 12 0"/><path d="M12 4v3M4.6 8.6l1.8 1.8M19.4 8.6l-1.8 1.8M8 21h8"/>',
  ),
  camera: s('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  record: s('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4" fill="currentColor"/>', 'rec'),
  save: s('<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>'),
  open: s('<path d="M3 7V5h7l2 2h9v12H3z"/><path d="M3 10h18"/>'),
  share: s(
    '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.6M8.2 13.2l7.6 4.6"/>',
  ),
  upload: s('<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>'),
  trash: s('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  copy: s('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>'),
  rotate: s('<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>'),
  plus: s('<path d="M12 5v14M5 12h14"/>'),
  sample: s('<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'),
  file: s('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>'),
  ruler: s('<path d="M3 16 16 3l5 5L8 21z"/><path d="m7 12 2 2M10 9l2 2M13 6l2 2"/>'),
  warning: s('<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17.5v.01"/>', 'pulse'),
  check: s('<path d="m5 12.5 4.5 4.5L19 7"/>', 'draw'),
  close: s('<path d="M6 6l12 12M18 6 6 18"/>'),
  help: s(
    '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7v.5M12 17v.01"/>',
  ),
  menu: s('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  sofa: s(
    '<path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3"/><path d="M2 12a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v6H2zM5 18v2M19 18v2"/>',
  ),
  bed: s('<path d="M3 18V6M3 13h18v5M21 18v-3M7 13v-2.5A1.5 1.5 0 0 1 8.5 9H11v4"/>'),
  dining: s('<path d="M4 9h16M6 9v10M18 9v10M8 4v5M12 4v5M16 4v5"/>'),
  work: s('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>'),
  kitchen: s('<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M4 10h16M8 6.5h.01M8 13v4"/>'),
  bath: s('<path d="M3 12h18v3a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM6 12V5a2 2 0 0 1 4 0M7 20l-1 2M17 20l1 2"/>'),
  decor: s('<path d="M12 21v-7M12 14c-4 0-6-3-6-7 3 0 6 2 6 7zM12 14c4 0 6-3 6-7-3 0-6 2-6 7z"/>'),
  model: s(
    '<path d="M12 2 21 7v10l-9 5-9-5V7z"/><path d="M12 12 21 7M12 12 3 7M12 12v10"/><path d="M15 3.8 7 8.5" opacity=".5"/>',
  ),
  layers: s('<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>'),
  palette: s(
    '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2 0-1.5-1-2 0-3s2 0 4 0a3 3 0 0 0 3-3c0-5.5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7" r="1.2"/>',
  ),
  info: s('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>'),
  fit: s('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  grid: s('<path d="M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18"/>'),
  magnet: s('<path d="M6 3v8a6 6 0 0 0 12 0V3"/><path d="M6 7h4M14 7h4M10 3v8a2 2 0 0 0 4 0V3"/>'),
  height: s('<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4"/>'),
  search: s('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 5 5"/>'),
  keyboard: s(
    '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  ),
  lowwall: s(
    '<path d="M3 20h18M5 20v-6h14v6"/><path d="M5 14V6M19 14V6" stroke-dasharray="2 2.5" opacity=".6"/>',
  ),
  ok: s('<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>', 'draw'),
} as const;

export type IconName = keyof typeof ICONS;
export const icon = (n: IconName): string => ICONS[n];
