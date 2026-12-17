// Inline SVG icons (stroke-based, inherit currentColor).
const svg = (body, vb = '0 0 24 24') => `<svg viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ICONS = {
  adrenaline: svg('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'),
  barrier: svg('<path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5z"/><path d="M8 11h8M12 7v8"/>'),
  cloak: svg('<path d="M2 12s3.5-7 10-7c2 0 3.7.6 5.1 1.5M22 12s-3.5 7-10 7c-2 0-3.7-.6-5.1-1.5"/><path d="M3 21 21 3"/><path d="M9.5 14.5a3.5 3.5 0 0 1 5-5"/>'),
  heal: svg('<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>'),
  turret: svg('<path d="M6 21h12M8 21l2-6h4l2 6"/><rect x="7" y="8" width="10" height="7" rx="1.5"/><path d="M17 11h5M12 8V4"/>'),
  cluster: svg('<circle cx="11" cy="14" r="6"/><path d="M15 9l3-3M17 4l3 3"/><circle cx="20" cy="3" r="0.8" fill="currentColor"/>'),
  scan: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12 19 5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>'),
  dash: svg('<path d="M4 6l6 6-6 6M12 6l6 6-6 6"/>'),
  grenade: svg('<circle cx="11" cy="14" r="6.5"/><path d="M9 7.5V5h4v2.5M13 5l4-2M17 3l1.5 3"/>'),
  skull: svg('<path d="M12 3c-4.4 0-8 3.2-8 7.5 0 2.6 1.3 4.5 3 5.6V19h10v-2.9c1.7-1.1 3-3 3-5.6C20 6.2 16.4 3 12 3z"/><circle cx="9" cy="11" r="1.6"/><circle cx="15" cy="11" r="1.6"/><path d="M10 19v2M14 19v2"/>'),
  pad: svg('<path d="M7 8h10a4 4 0 0 1 4 4l.5 5a2 2 0 0 1-3.6 1.4L16 16H8l-1.9 2.4A2 2 0 0 1 2.5 17L3 12a4 4 0 0 1 4-4z"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="16" cy="11.5" r=".8" fill="currentColor"/><circle cx="18" cy="13.5" r=".8" fill="currentColor"/>'),
  keyboard: svg('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'),
  bot: svg('<rect x="5" y="8" width="14" height="11" rx="2"/><path d="M12 8V4M9 13h.01M15 13h.01M9 16h6"/><circle cx="12" cy="3.5" r="1"/>'),
};
