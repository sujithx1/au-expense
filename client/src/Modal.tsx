import { useEffect, useRef, type ReactNode } from 'react';

interface ModalProps {
  className?: string;
  onClose: () => void;
  children: ReactNode | ((close: () => void) => ReactNode);
}

// Native <dialog> as a modal. Children can be a function that receives `close`.
// Closes on Esc, on backdrop click, or when close() is called.
export default function Modal({ className = '', onClose, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const close = () => ref.current?.close();

  return (
    <dialog ref={ref} className={className} onClose={onClose} onClick={(e) => e.target === ref.current && close()}>
      {typeof children === 'function' ? children(close) : children}
    </dialog>
  );
}
