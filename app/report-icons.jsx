export function ReportIcon({ name, size = 24 }) {
  const paths = {
    shield:<><path d="m12 3 8 3v6c0 5-8 9-8 9S4 17 4 12V6l8-3Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/></>,
    settings:<><path d="m14 4 1 3 3 1 2-1 1 3-2 2v3l2 2-2 3-3-1-2 2h-4l-2-2-3 1-2-3 2-2v-3l-2-2 1-3 3 1 3-1 1-3Z"/><circle cx="12" cy="12" r="3"/></>,
    search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5M8 10.5h5m-2.5-2.5v5"/></>,
    check:<path d="m5 12 4 4L19 6"/>,
    alert:<><path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5m0 3h.01"/></>,
    arrow:<path d="M4 12h16m-6-6 6 6-6 6"/>,
    cloud:<path d="M6 18a5 5 0 0 1-1-9 7 7 0 0 1 13-1 5 5 0 0 1 0 10H6Z"/>,
    server:<><rect x="4" y="3" width="16" height="8" rx="2"/><rect x="4" y="13" width="16" height="8" rx="2"/><path d="M8 7h.01M8 17h.01M12 7h5m-5 10h5"/></>,
    globe:<><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></>,
    chat:<><path d="M21 12a8 8 0 0 1-8 8H5l-3 2 1-6a8 8 0 0 1 1-12 10 10 0 0 1 17 8Z"/><path d="M7 9h10M7 13h7"/></>,
    sparkle:<><path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/><path d="m20 2 1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2Z"/></>,
    help:<><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 .5c0 2-2.5 2-2.5 4M12 17h.01"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name] || paths.help}</svg>;
}
