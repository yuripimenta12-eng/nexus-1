// Teste de ponta a ponta da caixa de ideias e bugs: a pessoa manda, só a equipe vê a caixa,
// ideia lançada / bug confirmado paga Nex UMA vez e dá o emblema. Roda DENTRO do container de teste (porta 3005); apaga tudo no final.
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
const criar = async (s, extra = {}) => prisma.user.create({
  data: {
    email: `teste-${rnd}-${s}@exemplo.invalid`, username: `teste_${rnd}_${s}`, ...extra,
    passwordHash: await argon2.hash(SENHA), isVerified: true, profile: { create: { displayName: `Teste ${s}` } },
  },
});
const entrar = async (u) => (await call('POST', '/auth/login', { email: u.email, password: SENHA })).data?.accessToken;
const saldo = async (id) => (await prisma.carteira.findUnique({ where: { userId: id } }))?.saldo || 0;

(async () => {
  const A = await criar('autor'), S = await criar('staff', { isStaff: true }), C = await criar('curioso');
  try {
    const [tA, tS, tC] = [await entrar(A), await entrar(S), await entrar(C)];

    console.log('● Mandar ideia e bug');
    const sem = await call('POST', '/sugestoes', { tipo: 'ideia', titulo: 'Sala de filme', texto: 'Uma sala só para assistir filme' });
    check('sem login não manda', sem.status === 401, String(sem.status));
    const ruim = await call('POST', '/sugestoes', { tipo: 'ideia', titulo: 'oi', texto: 'Uma sala só para assistir filme' }, tA);
    check('título curto é recusado', ruim.status === 400, String(ruim.status));
    const ideia = await call('POST', '/sugestoes', { tipo: 'ideia', titulo: `Sala de filme ${rnd}`, texto: 'Uma sala só para assistir filme junto' }, tA);
    check('manda uma ideia', ideia.status === 201 && ideia.data?.status === 'nova', `${ideia.status} ${JSON.stringify(ideia.data)}`);
    const bug = await call('POST', '/sugestoes', { tipo: 'bug', titulo: `Som cortando ${rnd}`, texto: 'Passo 1: entra na call\nPasso 2: corta' }, tA);
    check('manda um bug', bug.status === 201 && bug.data?.tipo === 'bug');
    const minhas = await call('GET', '/sugestoes/minhas', null, tA);
    check('vê as próprias', minhas.status === 200 && minhas.data?.length === 2);
    const deOutro = await call('GET', '/sugestoes/minhas', null, tC);
    check('outra pessoa não vê as dela', deOutro.status === 200 && deOutro.data?.length === 0);

    console.log('● Caixa da equipe');
    const negada = await call('GET', '/sugestoes/equipe', null, tC);
    check('quem não é equipe não abre a caixa', negada.status === 403, String(negada.status));
    const negResp = await call('PUT', `/sugestoes/equipe/${ideia.data?.id}`, { status: 'lancada' }, tC);
    check('quem não é equipe não responde', negResp.status === 403, String(negResp.status));
    const caixa = await call('GET', '/sugestoes/equipe?status=nova', null, tS);
    const naCaixa = caixa.data?.lista?.find((s) => s.id === ideia.data?.id);
    check('Staff vê a ideia com o autor', caixa.status === 200 && naCaixa?.autor?.username === A.username, `${caixa.status}`);

    console.log('● Recompensa');
    const antes = await saldo(A.id);
    const aceita = await call('PUT', `/sugestoes/equipe/${ideia.data.id}`, { status: 'aceita', resposta: 'Vamos fazer!' }, tS);
    check('"Vamos fazer" ainda não paga a ideia', aceita.status === 200 && !aceita.data?.recompensada && (await saldo(A.id)) === antes);
    const lancada = await call('PUT', `/sugestoes/equipe/${ideia.data.id}`, { status: 'lancada' }, tS);
    check('ideia lançada paga 1000 Nex', lancada.data?.recompensada === true && (await saldo(A.id)) === antes + 1000, `${await saldo(A.id)}`);
    await call('PUT', `/sugestoes/equipe/${ideia.data.id}`, { status: 'aceita' }, tS);
    const de2 = await call('PUT', `/sugestoes/equipe/${ideia.data.id}`, { status: 'lancada' }, tS);
    check('não paga duas vezes', de2.data?.recompensada === false && (await saldo(A.id)) === antes + 1000);
    const conf = await call('PUT', `/sugestoes/equipe/${bug.data.id}`, { status: 'aceita' }, tS);
    check('bug confirmado paga 300 Nex', conf.data?.recompensada === true && (await saldo(A.id)) === antes + 1300);
    const conq = await call('GET', '/placar/conquistas', null, tA);
    const chaves = (conq.data?.desbloqueadas || []).map((c) => c.chave);
    check('ganha os emblemas de ideia e de bug', chaves.includes('ideia-1') && chaves.includes('bug-1'), JSON.stringify(chaves));
    const resposta = (await call('GET', '/sugestoes/minhas', null, tA)).data?.find((s) => s.id === ideia.data.id);
    check('a pessoa vê a situação', resposta?.status === 'lancada');

    console.log('● Anti-spam');
    await prisma.sugestao.createMany({ data: [1, 2, 3].map((n) => ({ userId: A.id, tipo: 'ideia', titulo: `Extra ${n}`, texto: 'texto de teste' })) });
    const demais = await call('POST', '/sugestoes', { tipo: 'ideia', titulo: 'Mais uma ideia', texto: 'Passou do limite do dia' }, tA);
    check('no máximo 5 por dia', demais.status === 400, String(demais.status));
  } catch (e) {
    falhas++; console.log('ERRO no teste:', e.message);
  } finally {
    await prisma.auditLog.deleteMany({ where: { actorId: S.id } }).catch(() => {});
    for (const u of [A, S, C]) await prisma.user.delete({ where: { id: u.id } }).catch((e) => console.log('limpeza:', e.message));
    console.log(`\nResultado: ${ok} ok, ${falhas} falha(s). Contas de teste apagadas.`);
    await prisma.$disconnect();
    process.exit(falhas ? 1 : 0);
  }
})();
