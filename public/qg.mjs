const paths={
  design:'M4 16 17 3l4 4L8 20l-5 1z M14 6l4 4M4 16l4 4',
  cinematic:'M3 8h18v13H3z M3 8l-1-4 18-3 1 4z M6 7l3-4m3 3 3-4M10 12l5 3-5 3z',
  qg:'M3 10 12 3l9 7v10H3z M9 20v-7h6v7',
  overview:'M3 4h7v8H3z M14 4h7v5h-7z M3 16h7v4H3z M14 13h7v7h-7z',
  projects:'M2 6a2 2 0 0 1 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2z M3 10h18',
  tasks:'M4 5h16v16H4z M8 3v4m8-4v4M8 13l3 3 5-6',
  studio:'M8 6h8q3 0 4 4l2 7q0 5-5 1l-2-2H9l-2 2q-5 4-5-1l2-7q1-4 4-4z M6 11h4m-2-2v4m7-2h.3m2-2h.3',
  engineering:'M4 17 15 3l6 5-11 14-6-5z M13 6l3 2m-6 1 2 2m-5 1 3 3m-5 0 2 2',
  web:'M3 5h18v14H3z M3 9h18 M6 7h.2M9 7h.2 M10 12l-2 2 2 2m4-4 2 2-2 2',
  mobile:'M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2z M10 5h4m-3 14h2',
  business:'M3 7h18v13H3z M8 7V4h8v3M3 11q9 4 18 0M12 12v3',
  automation:'M3 3h6v6H3z M15 15h6v6h-6z M9 6h6q3 0 3 3v6M6 9v6q0 3 3 3h6',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  external:'M6 18 18 6M6 6h12v12',next:'m9 6 6 6-6 6',prev:'m15 6-6 6 6 6',
  link:'m9 15 6-6M7 10l-3 3a5 5 0 0 0 7 7l3-3M17 14l3-3a5 5 0 0 0-7-7l-3 3',
  chat:'M4 4h16q1 0 1 2v9q0 2-2 2H9l-5 4v-4H3V6q0-2 1-2z M7 9h10m-10 4h6'
};
export const glyph=id=>`<svg class="q-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[id]||paths.link}"/></svg>`;
