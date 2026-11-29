// Teste de ponta a ponta do "Baixar meus dados" (LGPD): entrega os dados da própria conta
// e nunca a senha, o segredo do 2FA ou tokens. Roda DENTRO do container de teste (porta 3005); apaga tudo no final.
const HOST = process.env.E2E_HOST || '127.0.0.1:3005';
const { PrismaClient } = require('@prisma/client');
const argon2 = require('argon2');
const prisma = new PrismaClient();
const API = `http://${HOST}/api`;
const ORIGIN = 'https://www.nexuslink.art';
const SENHA = 'Teste#12345';
let ok = 0, falhas = 0;
const check = (nome, cond, extra = '') => { if (cond) { ok++; console.log('  ✔', nome); } else { falhas++; console.log('  ✘', nome, extra); } };
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, {
    method, headers: { Origin: ORIGIN, 'content-type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null; try { data = await r.json(); } catch {}
  return { status: r.status, data };
};
const rnd = Math.random().toString(36).slice(2, 8);
const criar = async (s) => prisma.user.create({
  data: {
    email: `teste-${rnd}-${s}@exemplo.invalid`, username: `teste_${rnd}_${s}`,
    passwordHash: await argon2.hash(SENHA), isVerified: true, profile: { create: { displayName: `Teste ${s}` } },
  },
});
const entrar = async (u) => (await call('POST', '/auth/login', { email: u.email, password: SENHA })).data?.accessToken;

(async () => {
  const A = await criar('dona'), B = await criar('amigo');
  try {
    const tA = await entrar(A);
    await prisma.directMessage.create({ data: { senderId: A.id, receiverId: B.id, content: `oi ${rnd}` } });
    await prisma.nexMovimento.create({ data: { userId: A.id, valor: 50, motivo: 'Teste' } });

    console.log('● Baixar meus dados');
    const sem = await call('GET', '/users/@me/dados');
    check('sem login não baixa nada', sem.status === 401, String(sem.status));

    const r = await call('GET', '/users/@me/dados', null, tA);
    check('baixa os próprios dados', r.status === 200 && r.data?.conta?.email === A.email, `${r.status} ${JSON.stringify(r.data)?.slice(0, 200)}`);
    check('traz o perfil', r.data?.conta?.profile?.displayName === 'Teste dona');
    check('traz as mensagens diretas', r.data?.mensagensDiretas?.some((m) => m.content === `oi ${rnd}` && m.receiver?.username === B.username));
    check('traz o extrato de Nex', r.data?.economia?.extratoNex?.some((m) => m.motivo === 'Teste' && m.valor === 50));
    const texto = JSON.stringify(r.data || {});
    check('não manda a senha', !texto.includes('passwordHash') && !texto.includes('$argon2'));
    check('não manda segredo do 2FA nem tokens', !texto.includes('twoFactorSecret') && !texto.includes('refreshToken'));
    check('não traz dados de outra pessoa além do @ da conversa', !texto.includes(B.email));
  } catch (e) {
    falhas++; console.log('ERRO no teste:', e.message);
  } finally {
    for (const u of [A, B]) await prisma.user.delete({ where: { id: u.id } }).catch((e) => console.log('limpeza:', e.message));
    console.log(`\nResultado: ${ok} ok, ${falhas} falha(s). Contas de teste apagadas.`);
    await prisma.$disconnect();
    process.exit(falhas ? 1 : 0);
  }
})();
