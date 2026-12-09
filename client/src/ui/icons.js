// ชุดไอคอน SVG สไตล์โลกลูกกวาดแบบเดียวกันทั้งเกม (วาดด้วยเวกเตอร์ทั้งหมด ไม่ใช้ emoji เพื่อความคมชัดบน Windows 8.1)

const ICON_PATHS = {
  flag:
    '<path d="M5 3v18" stroke="#4a2a55" stroke-width="2.4"/>' +
    '<path d="M5 4h11l-2.5 4.2L16 12.5H5z" fill="#ff5c8a" stroke="#4a2a55" stroke-width="2.1"/>',
  clock:
    '<circle cx="12" cy="12" r="9" fill="#fff3c4" stroke="#4a2a55" stroke-width="2.2"/>' +
    '<path d="M12 7v5l3.5 2.2" fill="none" stroke="#4a2a55" stroke-width="2.2"/>',
  trophy:
    '<path d="M7 4h10v5a5 5 0 0 1-10 0V4z" fill="#ffd21f" stroke="#4a2a55" stroke-width="2.1"/>' +
    '<path d="M7 6H4.5a2 2 0 0 0 0 4H7M17 6h2.5a2 2 0 0 1 0 4H17" fill="none" stroke="#4a2a55" stroke-width="2"/>' +
    '<path d="M12 14v4M8.5 20h7M9.5 18h5v2h-5z" fill="#fbbf24" stroke="#4a2a55" stroke-width="2"/>',
  crown:
    '<path d="M3.5 18L5 7l4.5 4L12 5l2.5 6L19 7l1.5 11H3.5z" fill="#ffd21f" stroke="#4a2a55" stroke-width="2.1"/>' +
    '<circle cx="12" cy="13.5" r="1.4" fill="#ff5c8a"/>',
  dice:
    '<rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="#ffffff" stroke="#4a2a55" stroke-width="2.2"/>' +
    '<circle cx="8.5" cy="8.5" r="1.5" fill="#ff5c8a"/>' +
    '<circle cx="12" cy="12" r="1.5" fill="#4a2a55"/>' +
    '<circle cx="15.5" cy="15.5" r="1.5" fill="#35b8ff"/>',
  wind:
    '<path d="M3 9h11.5a2.5 2.5 0 1 0-2.5-2.5M3 13.5h15a2.5 2.5 0 1 1-2.5 2.5M3 18h8.5" fill="none" stroke="#0284c7" stroke-width="2.4"/>',
  bug:
    '<ellipse cx="12" cy="13" rx="5.2" ry="6" fill="#f4513c" stroke="#4a2a55" stroke-width="2.1"/>' +
    '<circle cx="12" cy="6.5" r="2.8" fill="#4a2a55"/>' +
    '<path d="M7 11H4M7 15H4M17 11h3M17 15h3M9.5 4.2L8 2.5M14.5 4.2L16 2.5" fill="none" stroke="#4a2a55" stroke-width="2"/>' +
    '<circle cx="10.2" cy="12.5" r="1" fill="#ffffff"/><circle cx="13.8" cy="14.5" r="1" fill="#ffffff"/>',
  star:
    '<polygon points="12,2.6 14.9,8.5 21.4,9.4 16.7,14 17.8,20.5 12,17.4 6.2,20.5 7.3,14 2.6,9.4 9.1,8.5" fill="#ffd21f" stroke="#4a2a55" stroke-width="2"/>',
  check:
    '<circle cx="12" cy="12" r="9.5" fill="#22c55e" stroke="#4a2a55" stroke-width="2"/>' +
    '<path d="M7.5 12.2l3 3.1 6-6.2" fill="none" stroke="#ffffff" stroke-width="2.6"/>',
  cross:
    '<circle cx="12" cy="12" r="9.5" fill="#ef4444" stroke="#4a2a55" stroke-width="2"/>' +
    '<path d="M8.5 8.5l7 7M15.5 8.5l-7 7" fill="none" stroke="#ffffff" stroke-width="2.6"/>',
  pause:
    '<rect x="5.5" y="4.5" width="4.8" height="15" rx="2" fill="#ffffff" stroke="#4a2a55" stroke-width="2"/>' +
    '<rect x="13.7" y="4.5" width="4.8" height="15" rx="2" fill="#ffffff" stroke="#4a2a55" stroke-width="2"/>',
  play:
    '<polygon points="6.5,4.5 20,12 6.5,19.5" fill="#ffffff" stroke="#4a2a55" stroke-width="2"/>',
  stop:
    '<rect x="5" y="5" width="14" height="14" rx="3" fill="#ffffff" stroke="#7f1d1d" stroke-width="2"/>',
  door:
    '<path d="M5 4h9v16H5z" fill="#fee2e2" stroke="#7f1d1d" stroke-width="2.1"/>' +
    '<path d="M13 12h7m0 0l-2.6-2.6M20 12l-2.6 2.6" fill="none" stroke="#ffffff" stroke-width="2.3"/>',
  users:
    '<circle cx="9" cy="8.5" r="3.4" fill="#ffdfc4" stroke="#4a2a55" stroke-width="2"/>' +
    '<path d="M3.5 19c.6-3.4 2.7-5 5.5-5s4.9 1.6 5.5 5" fill="#35b8ff" stroke="#4a2a55" stroke-width="2"/>' +
    '<circle cx="16.2" cy="9.5" r="2.7" fill="#f9cba3" stroke="#4a2a55" stroke-width="1.9"/>' +
    '<path d="M14.5 19c.4-2.5 1.8-3.8 3.8-3.8 1.4 0 2.5.8 3 2.3" fill="#ff7eb0" stroke="#4a2a55" stroke-width="1.9"/>',
  user:
    '<circle cx="12" cy="8" r="4" fill="#ffdfc4" stroke="#4a2a55" stroke-width="2.1"/>' +
    '<path d="M5.5 20c.8-4 3.2-6 6.5-6s5.7 2 6.5 6" fill="#7ed957" stroke="#4a2a55" stroke-width="2.1"/>',
  tag:
    '<path d="M4 11.5V5a1 1 0 0 1 1-1h6.5l8.5 8.5-7.5 7.5L4 11.5z" fill="#fde047" stroke="#4a2a55" stroke-width="2"/>' +
    '<circle cx="8.5" cy="8.5" r="1.4" fill="#4a2a55"/>',
  copy:
    '<rect x="8.5" y="7.5" width="11" height="12.5" rx="2" fill="#ffffff" stroke="#4a2a55" stroke-width="2"/>' +
    '<path d="M6.5 16.5H5.5a1.5 1.5 0 0 1-1.5-1.5V5.5A1.5 1.5 0 0 1 5.5 4H14a1.5 1.5 0 0 1 1.5 1.5v1" fill="none" stroke="#4a2a55" stroke-width="2"/>',
  warning:
    '<polygon points="12,3 22,20 2,20" fill="#fde047" stroke="#7f1d1d" stroke-width="2.1"/>' +
    '<path d="M12 9.5v4.8" stroke="#7f1d1d" stroke-width="2.4"/><circle cx="12" cy="17.2" r="1.2" fill="#7f1d1d"/>',
  sparkle:
    '<path d="M12 2.5l2.1 6.4 6.4 2.1-6.4 2.1L12 19.5l-2.1-6.4-6.4-2.1 6.4-2.1z" fill="#ffd93b" stroke="#4a2a55" stroke-width="1.8"/>',
  arrowRight:
    '<path d="M5 12h13m0 0l-5-5m5 5l-5 5" fill="none" stroke="currentColor" stroke-width="2.6"/>',
  link:
    '<path d="M10 14a4 4 0 0 0 5.6 0l2.8-2.8a4 4 0 0 0-5.6-5.6L11 7.4" fill="none" stroke="#4a2a55" stroke-width="2.2"/>' +
    '<path d="M14 10a4 4 0 0 0-5.6 0l-2.8 2.8a4 4 0 0 0 5.6 5.6L13 16.6" fill="none" stroke="#4a2a55" stroke-width="2.2"/>',
  monitor:
    '<rect x="3" y="4" width="18" height="12.5" rx="2.5" fill="#bae6fd" stroke="#4a2a55" stroke-width="2.1"/>' +
    '<path d="M8.5 20h7M12 16.5V20" stroke="#4a2a55" stroke-width="2.2"/>',
  shield:
    '<path d="M12 3l7.5 3v5.5c0 4.8-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.7-7.5-9.5V6L12 3z" fill="#a78bfa" stroke="#4a2a55" stroke-width="2.1"/>' +
    '<path d="M9 12l2.2 2.2L15.5 10" fill="none" stroke="#ffffff" stroke-width="2.2"/>',
  trash:
    '<path d="M4.5 7h15M9 7V4.5h6V7M7 7l1 13h8l1-13" fill="#fee2e2" stroke="#991b1b" stroke-width="2"/>',
  lock:
    '<rect x="5" y="10.5" width="14" height="10" rx="3" fill="#ffd93b" stroke="#4a2a55" stroke-width="2.1"/>' +
    '<path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.6 0v2.7" fill="none" stroke="#4a2a55" stroke-width="2.2"/>' +
    '<circle cx="12" cy="15.5" r="1.4" fill="#4a2a55"/>',
};

/**
 * สร้างโค้ด HTML ของไอคอน SVG ชุดเดียวกันทั้งแอป
 */
export function iconSvg(name, size, extraClass) {
  const s = size || 20;
  const body = ICON_PATHS[name] || ICON_PATHS.sparkle;
  const cls = 'ui-icon' + (extraClass ? ' ' + extraClass : '');
  return (
    '<svg class="' +
    cls +
    '" viewBox="0 0 24 24" width="' +
    s +
    '" height="' +
    s +
    '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    body +
    '</svg>'
  );
}
