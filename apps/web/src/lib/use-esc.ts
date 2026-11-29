import { useEffect, useRef } from 'react';

/** Fecha uma janela com a tecla Esc enquanto "ativo" for verdadeiro. */
export function useEsc(ativo: boolean, fechar: () => void) {
  const ref = useRef(fechar);
  ref.current = fechar;
  useEffect(() => {
    if (!ativo) return;
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') ref.current(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [ativo]);
}
