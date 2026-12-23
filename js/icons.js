// Drawn for Astra on a 24px grid.
const s = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`
export const I = {
  search: s('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4 21 21"/>'),
  tonight: s('<path d="M19.5 14.2A8 8 0 1 1 9.8 4.5a6.4 6.4 0 0 0 9.7 9.7Z"/><path d="M17.5 3v4M15.5 5h4"/>'),
  journeys: s('<circle cx="5" cy="18.5" r="2"/><circle cx="18.5" cy="5" r="2.6"/><path d="M7 18.5h6.5a3.4 3.4 0 0 0 0-6.8h-3a3.35 3.35 0 0 1 0-6.7H15.500"/>'),
  time: s('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.200l3.400 2"/>'),
  view: s('<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.500" cy="7" r="2.300"/><circle cx="8.500" cy="17" r="2.300"/>'),
  cam: s('<rect x="6.500" y="2.500" width="11" height="19" rx="2.600"/><path d="m12 8 .900 2.700 2.600.900-2.600.900L12 15.200l-.900-2.700-2.600-.900 2.600-.900Z"/>'),
  shot: s('<path d="M4 8.500h3.200L8.700 6h6.600l1.500 2.500H20v10.500H4Z"/><circle cx="12" cy="13.300" r="3.300"/>'),
  compass: s('<circle cx="12" cy="12" r="8.500"/><path d="m15.500 8.500-2.200 4.800-4.800 2.200 2.200-4.800Z"/>'),
  target: s('<circle cx="12" cy="12" r="6"/><path d="M12 2.500V7M12 17v4.500M2.500 12H7M17 12h4.500"/>'),
  share: s('<path d="M12 14.500V3.500M8 7l4-3.700L16 7M5.500 12v8h13v-8"/>'),
  close: s('<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>'),
  night: s('<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z"/><circle cx="12" cy="12" r="3"/>'),
  sound: s('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500ZM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/>'),
  place: s('<path d="M12 21s-6.500-5.700-6.500-11a6.500 6.500 0 0 1 13 0c0 5.300-6.500 11-6.500 11Z"/><circle cx="12" cy="10" r="2.400"/>'),
  next: s('<path d="m9.500 5 7 7-7 7"/>'), prev: s('<path d="m14.500 5-7 7 7 7"/>'),
  stars: s('<path d="M4 17 9 7l6.500 5L20 5"/><circle cx="4" cy="17" r="1.500"/><circle cx="9" cy="7" r="1.500"/><circle cx="15.500" cy="12" r="1.500"/><circle cx="20" cy="5" r="1.500"/>')
}
