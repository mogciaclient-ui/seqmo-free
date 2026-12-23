// Paths, rather than font glyphs, keep status marks identical in Web and PDF.
const paths={
 good:'M4 12l5 5L20 6',
 bad:'M5 5l14 14M19 5L5 19',
 unknown:'M8 8a4 4 0 0 1 8 0c0 3-4 3-4 6M12 18h.01',
};
export function reportStatusIcon(status){
 const key=Object.hasOwn(paths,status)?status:'unknown';
 const path=paths[key];
 return `<svg class="cr-status-icon" data-status="${key}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
}
