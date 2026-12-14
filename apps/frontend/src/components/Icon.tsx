import type { CSSProperties } from 'react';
const paths: Record<string, React.ReactNode> = {
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>,
  send: <><path d="m21 3-7 18-4-7-7-4L21 3ZM10 14 21 3"/></>,
  plus: <path d="M12 5v14M5 12h14"/>, close: <path d="m6 6 12 12M6 18 18 6"/>,
  arrow: <path d="M20 12H4m7-7-7 7 7 7"/>, refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 6a8 8 0 0 1 13 3M5 15a8 8 0 0 0 13 3"/></>,
  chevron: <path d="m8 10 4 4 4-4"/>, settings: <><path d="m9 3-1 3-3 1-2 4 2 2 1 4 4 2 2-1 4 1 3-3v-4l2-2-2-4-3-1-1-3Z"/><circle cx="12" cy="12" r="3"/></>,
  upload: <><path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/></>, logout: <><path d="M10 4H4v16h6m4-12 4 4-4 4m-6-4h12"/></>,
  inbox: <><path d="M4 4h16v16H4V4Zm0 10h5l2 3h2l2-3h5"/></>, monitor: <><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4m-5 0h10"/></>,
  star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>, filter: <path d="M4 5h16l-6.2 7.1v5.1l-3.6 1.8v-6.9L4 5Z"/>, attach: <path d="m21.4 11.1-8.5 8.5a5 5 0 0 1-7.1-7.1l9.2-9.2a3.3 3.3 0 0 1 4.7 4.7l-9.2 9.2a1.7 1.7 0 0 1-2.4-2.4l8.5-8.5"/>,
};
export function Icon({ name, size = 18, style }: { name: string; size?: number; style?: CSSProperties }) { return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>{paths[name] || paths.inbox}</svg>; }
