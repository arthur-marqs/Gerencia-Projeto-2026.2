const paths: Record<string, string> = {
  home: 'M3 10l9-7 9 7v11H3z M9 21v-7h6v7',
  orders: 'M7 4h10v17H7z M9 8h6 M9 12h6 M9 16h4',
  planning: 'M3 5h18v16H3z M3 10h18 M8 3v4 M16 3v4 M7 14h4 M7 17h8',
  play: 'M5 4l15 8-15 8z',
  machine: 'M3 21V9l6 4V9l6 4V3h5l1 18z M7 17h2 M13 17h2',
  layers: 'M12 3l9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  box: 'M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10',
  chart: 'M3 3v18h18 M7 16v-4 M12 16V7 M17 16v-7',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M12 6v6l4 2',
  grid: 'M3 3h18v18H3z M3 9h18 M3 15h18 M9 3v18 M15 3v18',
  users: 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M4 21v-2a8 8 0 0 1 16 0v2',
}
export default function NavIcon({ nome }: { nome: string }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={paths[nome] ?? paths.home}/></svg>
}
