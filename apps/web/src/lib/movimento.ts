import { useSyncExternalStore } from 'react';

// Parar as animações é escolha do Nexus (Modo leve, ou Modo jogo com um jogo aberto),
// que liga a classe "nx-leve" no <html>. O "mostrar animações" do Windows NÃO conta:
// muita gente desliga isso no "melhor desempenho" e o Nexus ficava todo parado sem a pessoa saber.
export function menosMovimento(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('nx-leve');
}

/** O Windows/sistema pede menos animação? (só para avisar nas Configurações) */
export function sistemaPedeMenosMovimento(): boolean {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

// Janela fora de foco (outro programa na frente, minimizada ou aba escondida): os enfeites
// param só enquanto ninguém está olhando. Um ouvinte só para a página toda.
let fora = false;
const ouvintes = new Set<() => void>();
function atualizar() {
  const agora = document.hidden || !document.hasFocus();
  if (agora !== fora) { fora = agora; ouvintes.forEach(f => f()); }
}
function assinarFoco(f: () => void) {
  if (!ouvintes.size) {
    window.addEventListener('focus', atualizar); window.addEventListener('blur', atualizar);
    document.addEventListener('visibilitychange', atualizar);
    atualizar();
  }
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
    if (!ouvintes.size) {
      window.removeEventListener('focus', atualizar); window.removeEventListener('blur', atualizar);
      document.removeEventListener('visibilitychange', atualizar);
    }
  };
}
export function useForaDeFoco(): boolean {
  return useSyncExternalStore(assinarFoco, () => fora, () => false);
}
