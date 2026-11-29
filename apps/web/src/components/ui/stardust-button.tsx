// Botão "pérola" (adaptado do StardustButton do 21st.dev), em roxo. O estilo fica no globals.css (.nx-perola).
import type { ButtonHTMLAttributes } from 'react';

export function StardustButton({ children, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={`nx-perola ${className}`} {...props}>
      <span className="nx-perola-wrap">
        <span className="nx-perola-txt">
          <span aria-hidden>✧</span>
          <span aria-hidden>✦</span>
          {children}
        </span>
      </span>
    </button>
  );
}
