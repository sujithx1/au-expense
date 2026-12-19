import { useEffect, useRef } from 'react';

// Native <dialog> as a modal. Children get a `close` function.
// Closes on Esc, on backdrop click, or when close() is called.
export default function Modal({ className = '', onClose, children }) {
  const ref = useRef(null);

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
