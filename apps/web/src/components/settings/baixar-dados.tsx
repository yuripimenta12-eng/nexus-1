'use client';

// "Baixar meus dados" (LGPD): baixa um arquivo .json com tudo o que o Nexus guarda da conta.
import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import api from '@/lib/api';

export function BaixarDados() {
  const [baixando, setBaixando] = useState(false);
  const [erro, setErro] = useState('');

  const baixar = async () => {
    setBaixando(true); setErro('');
    try {
      const { data } = await api.get('/users/@me/dados');
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `nexus-meus-dados-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e: any) {
      setErro(e?.response?.status === 429 ? 'Você já baixou várias vezes agora. Tente de novo daqui a pouco.' : 'Não deu para baixar agora. Tente de novo.');
    } finally {
      setBaixando(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[var(--th-line-2)] bg-[var(--th-panel)] p-6 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white uppercase tracking-wider">Seus dados</h3>
          <p className="text-[#a99cb8] text-xs mt-1 leading-relaxed">
            Baixe uma cópia de tudo o que o Nexus guarda da sua conta: perfil, mensagens, amizades, compras e itens.
            Senha e códigos de segurança não vão no arquivo.
          </p>
        </div>
        <button
          onClick={baixar}
          disabled={baixando}
          className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--th-line-2)] text-[#d1c6da] hover:border-[#8b48ff] hover:text-white text-sm font-medium transition-colors disabled:opacity-50"
        >
          {baixando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          {baixando ? 'Preparando…' : 'Baixar meus dados'}
        </button>
      </div>
      {erro && <p role="alert" className="text-xs text-destructive">{erro}</p>}
    </div>
  );
}
