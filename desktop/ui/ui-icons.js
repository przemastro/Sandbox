const paths={
 android:'M4 16a8 8 0 0 1 16 0z M7 5l2 3 M17 5l-2 3 M9 12h.1 M15 12h.1',
 browser:'M3 4h18v16H3z M3 9h18 M6 6.5h.2 M9 6.5h.2',
 ios:'M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2z M10 5h4 M11 19h2',
 sources:'M3 6h7l2 3h9v11H3z M5 4h6l2 2h6',
 credentials:'M14 4a5 5 0 1 1-3 9l-7 7H2v-3l7-7a5 5 0 0 1 5-6z M16 7h.1',
 models:'M9 5h6v5H9z M3 16h6v5H3z M15 16h6v5h-6z M12 10v3 M6 16v-3h12v3',
 stories:'M4 4h12v15H4z M8 8h5 M8 12h5 M19 7v15H7',
 map:'M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2z M9 3v15 M15 6v15',
 gherkin:'M6 4l14 8-14 8z',
 plan:'M8 5H5v16h14V5h-3 M9 3h6v4H9z M8 12h8 M8 16h6',
 custom:'M3 6h7 M14 6h7 M3 12h12 M19 12h2 M3 18h3 M10 18h11 M10 4v4 M15 10v4 M6 16v4',
 verify:'M15 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0z M14 15l7 7 M6 10l2 2 4-5',
 trash:'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
 up:'M6 14l6-6 6 6',down:'M6 10l6 6 6-6'
};
export function iconButton(button,icon,label){
 button.title=label;button.setAttribute('aria-label',label);
 button.innerHTML='<svg aria-hidden="true" focusable="false" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[icon]+'"/></svg>';
}
