import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';
export function Dialog({ title, children, onClose, locked = false, full = false, actions }: { title: string; children: ReactNode; onClose: () => void; locked?: boolean; full?: boolean; actions?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null); const titleId = useId();
  useEffect(() => { const previous = document.activeElement as HTMLElement | null; const dialog = ref.current!; dialog.showModal(); return () => { dialog.close(); previous?.focus(); }; }, []);
  return <dialog ref={ref} className={full ? 'app-dialog compose-dialog' : 'app-dialog'} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); if (!locked) onClose(); }}>
    <header className="dialog-header"><div className="dialog-title">{full && <button type="button" className="icon-button" disabled={locked} onClick={onClose} aria-label="Back to emails"><Icon name="arrow"/></button>}<h2 id={titleId}>{title}</h2></div>{actions}{!full && <button type="button" className="icon-button" disabled={locked} onClick={onClose} aria-label="Close dialog"><Icon name="close"/></button>}</header>
    {children}
  </dialog>;
}
