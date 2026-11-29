'use client';

// Auras de moldura em shader (WebGL): fogo, energia etc. em alta definição.
// Os navegadores aguentam poucos contextos WebGL por página (~16), então existe UM só,
// escondido: ele desenha a aura de cada foto e o resultado é copiado (drawImage) para o
// canvas 2D daquela foto. Usa o mesmo relógio único das auras em canvas (assinar).
// Shaders escritos aqui, do zero (sem código do Shadertoy, que em geral não permite uso comercial).
import { useEffect, useRef } from 'react';
import { menosMovimento } from '@/lib/movimento';
import { assinar } from './aura-moldura';

export type TipoShader = 'fogo-hd' | 'energia-hd' | 'dragao' | 'vanguarda' | 'rubi' | 'imperial';

// Efeitos que leem a arte da moldura (textura) para seguir o desenho: ficam NA FRENTE dela, em modo "tela"
export const SHADER_NA_ARTE = new Set<TipoShader>(['dragao', 'vanguarda', 'rubi', 'imperial']);

// Cores padrão de cada efeito: escura → média → clara
export const CORES_SHADER: Record<TipoShader, string[]> = {
  'fogo-hd': ['#b3122e', '#ff6a00', '#ffe08a'],
  'energia-hd': ['#3b1aa8', '#9a5cff', '#e9dcff'],
  dragao: ['#5a1fd6', '#b45cff', '#f3dcff'],
  vanguarda: ['#ff1a2e', '#ff6070', '#ffe0e4'],
  rubi: ['#ff1f45', '#ffd27a', '#fff4e0'],
  imperial: ['#9a4dff', '#ffcf5a', '#fff2cc'],
};

const MAX = 512; // lado máximo desenhado (px); fotos maiores são esticadas pelo drawImage

const VERT = 'attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }';

// Ruído próprio (valor 3D com hash) e fbm. q: coordenada em "raios da foto" (1 = borda da foto).
const COMUM = `
precision highp float;
uniform float uLado, uT, uK;
uniform vec3 uC0, uC1, uC2;
uniform sampler2D uTex;
uniform vec3 uArte; // posição da arte da moldura em "fotos": x, y (canto) e escala
float h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * n3(p); p *= 2.03; a *= 0.5; } return v; }
// ---- efeitos que seguem a arte da moldura ----
vec2 cuDe(){ vec2 cu = gl_FragCoord.xy / uLado; cu.y = 1.0 - cu.y; return cu; }   // 0..1, y para baixo
vec2 auDe(){ return ((cuDe() * 3.0 - 1.0) - uArte.xy) / uArte.z; }              // na arte: 0..1
vec4 arteEm(vec2 au){ return (au.x >= 0.0 && au.x <= 1.0 && au.y >= 0.0 && au.y <= 1.0) ? texture2D(uTex, au) : vec4(0.0); }
vec2 centroArte(){ return (0.5 - uArte.xy) / uArte.z; }                         // centro da foto na arte
// Separa as partes da arte pela cor
float mVermelho(vec4 A){ return smoothstep(0.16, 0.38, A.r - max(A.g, A.b)) * A.a; }
float mCiano(vec4 A){ return smoothstep(0.08, 0.28, min(A.g, A.b) - A.r) * A.a; }
float mOuro(vec4 A){ return smoothstep(0.1, 0.28, min(A.r, A.g) - A.b) * smoothstep(0.45, 0.65, A.r) * A.a; }
float mRoxo(vec4 A){ return smoothstep(0.05, 0.2, min(A.r, A.b) - A.g) * smoothstep(0.35, 0.55, A.b) * A.a; }
// Saída na frente da arte: nada em cima da foto e some antes da borda do canvas
void sairFrente(vec3 cor, float alfa){
  vec2 cu = cuDe();
  float m = smoothstep(0.98, 1.02, length((cu * 3.0 - 1.0) - 0.5) * 2.0) * smoothstep(1.0, 0.85, length(cu - 0.5) * 2.0);
  gl_FragColor = vec4(cor * m, clamp(alfa, 0.0, 1.0) * m);
}
// Faixa de luz atravessando a moldura na diagonal a cada "periodo" segundos
float faixaLuz(vec2 au, float periodo){
  float f = fract(uT / periodo), d = (au.x + au.y) * 0.5;
  return exp(-pow((d - (f * 1.8 - 0.4)) * 12.0, 2.0));
}
// Estrelinhas de 4 pontas que acendem e apagam só em cima de uma parte da arte (0 vermelho, 1 ouro, 2 roxo)
float cintila(vec2 au, float N, float sem, int qual){
  vec2 g = au * N, id = floor(g), f = fract(g) - 0.5;
  float r1 = h(vec3(id, sem)), r2 = h(vec3(id, sem + 3.1)), r3 = h(vec3(id, sem + 7.7));
  vec2 pos = (vec2(r1, r2) - 0.5) * 0.5, d = f - pos;
  float vida = fract(uT * 0.3 + r3 * 5.0);
  float pisca = smoothstep(0.0, 0.12, vida) * smoothstep(0.35, 0.12, vida);
  float forma = exp(-length(d) * 16.0) * 0.8 + exp(-abs(d.x) * 55.0 - abs(d.y) * 7.0) + exp(-abs(d.y) * 55.0 - abs(d.x) * 7.0);
  vec4 A = arteEm((id + 0.5 + pos) / N);
  float m = qual == 0 ? mVermelho(A) : (qual == 1 ? mOuro(A) : mRoxo(A));
  return forma * pisca * m;
}
// Partículas soltas (fagulhas, poeira): bolinhas de luz numa grade que anda (vel > 0 sobe)
float particulas(vec2 au, float N, float sem, float vel){
  vec2 g = au * N + vec2(0.0, uT * vel), id = floor(g), f = fract(g) - 0.5;
  float r1 = h(vec3(id, sem)), r2 = h(vec3(id, sem + 2.3)), r3 = h(vec3(id, sem + 5.9));
  vec2 pos = (vec2(r1, r2) - 0.5) * 0.6;
  float d = length(f - pos);
  float pisca = 0.55 + 0.45 * sin(uT * 3.0 + r1 * 30.0);
  return step(0.7, r3) * exp(-d * d * 220.0) * pisca;
}
// p: -1..1 no canvas (que tem 3x o lado da foto: a borda da foto fica em 1/3)
vec2 coord(){ return (gl_FragCoord.xy / uLado - 0.5) * 2.0; }
// Fim comum: buraco da foto limpo, some antes da borda do canvas, cor pré-multiplicada
void sair(vec3 cor, float alfa){
  vec2 p = coord();
  float foto = length(p * 3.0);
  alfa *= smoothstep(0.97, 1.01, foto) * smoothstep(1.0, 0.82, length(p));
  alfa = clamp(alfa, 0.0, 1.0);
  gl_FragColor = vec4(cor * alfa, alfa);
}
`;

const FRAG: Record<TipoShader, string> = {
  // Línguas de fogo saindo da moldura para fora, girando devagar
  'fogo-hd': `
void main(){
  vec2 q = coord() * 3.0 / uK;
  float r = length(q), a = atan(q.y, q.x);
  vec2 d = vec2(cos(a), sin(a));
  // as línguas sobem para fora; o ruído rápido rasga as pontas
  float n1 = fbm(vec3(d * 2.2, r * 1.6 - uT * 1.7));
  float n2 = fbm(vec3(d * 5.0 + 7.0, r * 3.2 - uT * 2.9));
  // a arte da moldura vai até ~1,45: as chamas nascem atrás dela e passam para fora
  float chama = n1 * 1.35 + n2 * 0.65 - (r - 1.38) * 2.3 - 0.62;
  chama *= smoothstep(1.1, 1.35, r);
  float v = clamp(chama * 1.6, 0.0, 1.0);
  vec3 cor = mix(uC0, uC1, smoothstep(0.08, 0.5, v));
  cor = mix(cor, uC2, smoothstep(0.55, 1.0, v));
  // brilho quente colado na moldura
  float base = exp(-pow((r - 1.45) * 4.0, 2.0)) * 0.4;
  sair(cor + uC1 * base, smoothstep(0.05, 0.4, v) + base);
}`,
  // Anel de energia com faixas girando e arcos elétricos correndo em volta
  'energia-hd': `
void main(){
  vec2 q = coord() * 3.0 / uK;
  float r = length(q), a = atan(q.y, q.x);
  vec2 d = vec2(cos(a), sin(a));
  float giro = a + fbm(vec3(q * 1.3, uT * 0.35)) * 2.6 + uT * 0.7;
  float faixas = 0.5 + 0.5 * sin(giro * 5.0);
  float anel = exp(-pow((r - 1.5) * 3.6, 2.0));
  float arco = 1.0 - abs(fbm(vec3(d * 3.2, uT * 1.4 + r * 2.2)) * 2.0 - 1.0);
  arco = pow(arco, 10.0) * smoothstep(2.1, 1.5, r) * smoothstep(1.3, 1.45, r);
  float brilho = anel * (0.3 + 0.7 * faixas) + arco * 1.4 + exp(-pow((r - 1.42) * 8.0, 2.0)) * 0.5;
  vec3 cor = mix(uC0, uC1, faixas);
  cor = mix(cor, uC2, clamp(arco * 1.6, 0.0, 1.0));
  sair(cor, brilho);
}`,
  // Dragão Ametista: pulsos de energia correndo pelo corpo (só onde a arte tem desenho)
  // e baforadas de fogo saindo da boca a cada ~4,5 s. Medidas em coordenadas da arte (0..1).
  dragao: `
void main(){
  vec2 cu = gl_FragCoord.xy / uLado; cu.y = 1.0 - cu.y;
  vec2 P = cu * 3.0 - 1.0;                 // em fotos: 0..1 é a foto
  vec2 au = (P - uArte.xy) / uArte.z;      // na arte: 0..1
  bool dentro = au.x >= 0.0 && au.x <= 1.0 && au.y >= 0.0 && au.y <= 1.0;
  vec4 arte = dentro ? texture2D(uTex, au) : vec4(0.0);

  // energia: dois pulsos dando a volta no corpo + veias que tremem
  vec2 v = au - vec2(0.4895, 0.508);
  float th = atan(v.y, v.x), rr = length(v);
  float s = fract(th / 6.2831853 * 2.0 - uT * 0.2);
  float pulso = exp(-pow((s - 0.5) * 8.0, 2.0));
  float n = fbm(vec3(au * 10.0, uT * 0.9));
  float veia = pow(1.0 - abs(n * 2.0 - 1.0), 8.0);
  float corpo = smoothstep(0.45, 0.85, arte.a) * smoothstep(0.3, 0.34, rr);
  float energia = corpo * (pulso * (0.35 + 1.1 * veia) + veia * 0.22);
  vec3 cE = mix(uC1, uC2, clamp(pulso * veia * 2.2, 0.0, 1.0));

  // fogo: cone saindo da boca, para a direita e um pouco para baixo
  vec2 dir = normalize(vec2(1.0, 0.3));
  vec2 m = au - vec2(0.9, 0.272);
  float ao = dot(m, dir), lado = dot(m, vec2(-dir.y, dir.x));
  float ciclo = fract(uT / 4.5);
  float sopro = smoothstep(0.0, 0.07, ciclo) * smoothstep(0.62, 0.44, ciclo);
  float alcance = 0.06 + 0.46 * sopro;     // parado, só uma chaminha na boca
  // o cone abre e ondula; o ruído rápido rasga as bordas em línguas
  float onda = (fbm(vec3(ao * 6.0 - uT * 4.0, 3.0, uT)) - 0.5) * ao * 0.9;
  float fn = fbm(vec3(ao * 11.0 - uT * 8.0, (lado + onda) * 13.0, uT * 1.4));
  float larg = 0.016 + ao * 0.62;
  float dist = abs(lado + onda) / larg;    // 0 = meio do cone, 1 = borda
  float cone = smoothstep(1.0, 0.1, dist + (fn - 0.5) * 1.5)
             * smoothstep(-0.01, 0.02, ao) * smoothstep(alcance, alcance * 0.25, ao + (fn - 0.5) * 0.12);
  float fogo = clamp(cone * pow(fn, 1.5) * 3.2, 0.0, 1.0);
  // faíscas soltas na ponta da baforada
  float fa = pow(n3(vec3(au * 70.0 - vec2(uT * 6.0, uT * 1.8), uT)), 18.0) * 3.0;
  fogo = max(fogo, fa * smoothstep(alcance * 1.25, alcance * 0.5, ao) * step(0.03, ao) * smoothstep(1.6, 0.6, dist) * sopro);
  // temperatura: quente na boca, esfria (fica vermelho) na ponta
  float quente = fogo * (1.0 - 0.7 * clamp(ao / max(alcance, 0.01), 0.0, 1.0));
  vec3 cF = mix(vec3(0.7, 0.1, 0.06), vec3(1.0, 0.45, 0.08), smoothstep(0.05, 0.4, quente));
  cF = mix(cF, vec3(1.0, 0.78, 0.3), smoothstep(0.4, 0.75, quente));
  cF = mix(cF, vec3(1.0, 0.96, 0.85), smoothstep(0.8, 1.0, quente));

  float foto = length(P - 0.5) * 2.0;      // nada por cima da foto
  float borda = smoothstep(1.0, 0.85, length(cu - 0.5) * 2.0);
  float mascara = smoothstep(0.98, 1.02, foto) * borda;
  gl_FragColor = vec4((cE * energia + cF * fogo) * mascara, clamp(max(energia, fogo), 0.0, 1.0) * mascara);
}`,
  // Vanguarda (armadura sci-fi, a mais imponente): plasma vermelho girando atrás da armadura,
  // relâmpagos vermelhos saindo para fora, onda de choque a cada batida das lâminas, arcos
  // elétricos por cima da armadura e uma faixa de aura dando a volta. "fora" = onde não tem
  // arte: é ali que o fundo aparece, então parece que ele está atrás da moldura.
  vanguarda: `
void main(){
  vec2 au = auDe(); vec4 A = arteEm(au);
  vec2 v = au - centroArte();
  float rr = length(v), th = atan(v.y, v.x), u = th / 6.2831853 + 0.5;
  vec2 d = v / max(rr, 0.0001);
  float fora = 1.0 - smoothstep(0.1, 0.6, A.a);

  // batida dupla das lâminas (tum-tum) a cada 2,4 s: comanda tudo
  float b = fract(uT / 2.4);
  float bat = exp(-b * 10.0) + 0.6 * exp(-max(b - 0.16, 0.0) * 10.0) * step(0.16, b);

  // 1. plasma vermelho girando em volta, atrás da armadura
  float gira = th + uT * 0.45;
  float pl = fbm(vec3(cos(gira) * 2.2, sin(gira) * 2.2, rr * 9.0 - uT * 1.4));
  float pl2 = fbm(vec3(d * 5.0 + 3.0, rr * 14.0 - uT * 2.2));
  float plasma = clamp((pl * 1.3 + pl2 * 0.6 - (rr - 0.44) * 11.0 - 0.72 + bat * 0.12) * 1.4, 0.0, 0.5)
               * smoothstep(0.36, 0.44, rr);

  // 2. onda de choque saindo a cada batida
  float onda = exp(-pow((rr - (0.43 + b * 0.14)) * 50.0, 2.0)) * pow(1.0 - b, 2.0) * 0.55;

  // 3. relâmpagos: três raios que aparecem, piscam e trocam de lugar
  float raio = 0.0;
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float janela = floor(uT * 2.2 + fk * 0.37);
    float vivo = step(0.4, h(vec3(janela, fk, 9.0)));
    float a0 = h(vec3(janela, fk, 1.0)) * 6.2831853;
    float desvio = (fbm(vec3(rr * 16.0, janela + fk * 5.0, 2.0)) - 0.5) * 0.4
                 + (fbm(vec3(rr * 45.0, janela, fk)) - 0.5) * 0.14;
    float da = th - a0 - desvio;
    float dist = abs(atan(sin(da), cos(da))) * rr;
    float linha = 0.0032 / (dist + 0.0032) + exp(-dist * 120.0) * 0.5;
    float pisca = fract(uT * 2.2 + fk * 0.37);
    raio += linha * vivo * smoothstep(0.42, 0.46, rr) * smoothstep(0.74, 0.58, rr) * 1.4
          * smoothstep(0.0, 0.04, pisca) * smoothstep(0.5, 0.12, pisca);
  }

  // 4. arcos elétricos correndo por cima da armadura
  float n = fbm(vec3(au * 14.0, uT * 1.6));
  float arco = pow(1.0 - abs(n * 2.0 - 1.0), 14.0) * A.a * (0.35 + bat);

  // lâminas vermelhas batendo, com o brilho vazando
  float halo = 0.0;
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 1.0471976;
    halo += mVermelho(arteEm(au + vec2(cos(a), sin(a)) * 0.035));
  }
  halo /= 6.0;
  float laminas = mVermelho(A) * (0.15 + 1.0 * bat) + halo * bat * 0.9;

  // 5. aura passando: faixa de luz dando a volta a cada 2 s
  float ang = fract(u - uT / 2.0);
  float varre = (exp(-ang * 35.0) + exp(-(1.0 - ang) * 4.0) * 0.35) * (A.a * 0.7 + plasma * 0.25);

  // as faixas de neon levam energia vermelha
  float fluxo = smoothstep(0.5, 0.95, 0.5 + 0.5 * sin((u * 30.0 - uT * 3.0) * 6.2831853));
  float dados = mCiano(A) * (0.3 + 1.4 * fluxo);

  vec3 escuro = vec3(0.45, 0.0, 0.06);
  vec3 cPl = mix(escuro, uC0, smoothstep(0.1, 0.6, plasma));
  cPl = mix(cPl, uC1, smoothstep(0.75, 1.0, plasma) * 0.6);
  vec3 eletrico = mix(uC1, uC2, 0.6);
  vec3 cor = cPl * plasma * fora
           + uC0 * (onda * fora + laminas + varre * 0.8)
           + eletrico * (raio * fora + arco)
           + mix(uC0, uC2, 0.35) * dados;
  float alfa = max(max(plasma * fora, onda * fora), max(max(laminas, varre), max(raio * fora + arco, dados)));
  sairFrente(cor, alfa);
}`,
  // Rubi: as pedras brilham por dentro (respirando), reflexos correm pelas facetas, estrelinhas
  // piscam nas pedras, uma faixa de luz passa pelo ouro e fagulhas vermelhas sobem em volta.
  rubi: `
void main(){
  vec2 au = auDe(); vec4 A = arteEm(au);
  float pedra = mVermelho(A), ouro = mOuro(A);
  float resp = 0.5 + 0.5 * sin(uT * 1.5);
  float facetas = pow(n3(vec3(au * 26.0, uT * 0.8)), 3.0);
  float rubiL = pedra * (0.1 + 0.2 * resp + facetas * 0.9);
  float ouroL = ouro * faixaLuz(au, 4.0) * 1.1;
  float est = cintila(au, 9.0, 1.0, 0) * 1.4 + cintila(au, 14.0, 5.0, 1) * 0.8;
  float rr = length(au - centroArte());
  float fag = particulas(au, 22.0, 2.0, 0.6) * smoothstep(0.36, 0.44, rr) * smoothstep(0.6, 0.48, rr) * 1.3;
  vec3 cor = uC0 * (rubiL + fag) + uC1 * ouroL + uC2 * est;
  sairFrente(cor, max(max(rubiL, ouroL), max(est, fag)));
}`,
  // Imperial: energia roxa correndo pela treliça de cristal, a joia da coroa irradiando raios,
  // o ouro reluzindo e uma poeira dourada flutuando em volta.
  imperial: `
void main(){
  vec2 au = auDe(); vec4 A = arteEm(au);
  float roxo = mRoxo(A), ouro = mOuro(A);
  vec2 v = au - centroArte();
  float u = atan(v.y, v.x) / 6.2831853 + 0.5, rr = length(v);
  float n = fbm(vec3(au * 12.0, uT * 0.8));
  float veia = pow(1.0 - abs(n * 2.0 - 1.0), 9.0);
  float pulso = exp(-pow((fract(u * 3.0 - uT * 0.25) - 0.5) * 6.0, 2.0));
  float energia = roxo * (0.12 + veia * 0.9 + pulso * 0.55);
  vec2 dj = au - vec2(0.5, 0.11);
  float rj = length(dj), aj = atan(dj.y, dj.x);
  float raios = pow(0.5 + 0.5 * sin(aj * 12.0 + uT * 1.2), 6.0) * exp(-rj * 8.0) * (0.55 + 0.45 * sin(uT * 2.0));
  float nucleo = exp(-rj * 40.0) * (0.75 + 0.25 * sin(uT * 3.0));
  float coroa = raios * 1.5 + nucleo * 1.2;
  float ouroL = ouro * faixaLuz(au, 5.0) + cintila(au, 12.0, 9.0, 1) * 1.1;
  float poeira = particulas(au, 24.0, 4.0, -0.35) * smoothstep(0.38, 0.46, rr) * smoothstep(0.62, 0.5, rr) * 1.2;
  vec3 cor = uC0 * energia + mix(uC1, uC2, 0.5) * coroa + uC1 * (ouroL + poeira);
  sairFrente(cor, max(max(energia, coroa), max(ouroL, poeira)));
}`,
};

// ---------- o WebGL único ----------
let gl: WebGLRenderingContext | null = null;
let tela: HTMLCanvasElement | null = null;
let semWebgl = false;
type Prog = { p: WebGLProgram; pos: number; u: Record<string, WebGLUniformLocation | null> };
const progs = new Map<TipoShader, Prog | null>();

function iniciar() {
  if (gl || semWebgl) return gl;
  tela = document.createElement('canvas');
  tela.width = tela.height = MAX;
  gl = tela.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: false }) as WebGLRenderingContext | null;
  if (!gl) { semWebgl = true; return null; }
  // Placa de vídeo reiniciou: recria tudo no próximo quadro
  tela.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gl = null; tela = null; progs.clear(); texturas.clear(); });
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  return gl;
}

function compilar(g: WebGLRenderingContext, tipo: number, src: string) {
  const s = g.createShader(tipo)!;
  g.shaderSource(s, src);
  g.compileShader(s);
  if (!g.getShaderParameter(s, g.COMPILE_STATUS)) { console.warn('[aura-shader]', g.getShaderInfoLog(s)); return null; }
  return s;
}

function programa(g: WebGLRenderingContext, tipo: TipoShader): Prog | null {
  if (progs.has(tipo)) return progs.get(tipo)!;
  const v = compilar(g, g.VERTEX_SHADER, VERT), f = compilar(g, g.FRAGMENT_SHADER, COMUM + FRAG[tipo]);
  let pr: Prog | null = null;
  if (v && f) {
    const p = g.createProgram()!;
    g.attachShader(p, v); g.attachShader(p, f); g.linkProgram(p);
    if (g.getProgramParameter(p, g.LINK_STATUS)) {
      const u: Prog['u'] = {};
      for (const n of ['uLado', 'uT', 'uK', 'uC0', 'uC1', 'uC2', 'uTex', 'uArte']) u[n] = g.getUniformLocation(p, n);
      pr = { p, pos: g.getAttribLocation(p, 'aPos'), u };
    }
  }
  progs.set(tipo, pr);
  return pr;
}

// Arte da moldura como textura (carrega uma vez por endereço; enquanto carrega, o efeito espera)
const texturas = new Map<string, WebGLTexture | null>();
function textura(g: WebGLRenderingContext, url: string) {
  if (texturas.has(url)) return texturas.get(url)!;
  texturas.set(url, null);
  const img = new Image();
  img.onload = () => {
    if (gl !== g) return; // o WebGL foi recriado no meio do caminho
    const tx = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, tx);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, img);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    texturas.set(url, tx);
  };
  img.src = url;
  return null;
}

export type ArteShader = { url: string; x: number; y: number; escala: number };

const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** Desenha um quadro do efeito no canvas 2D. false = sem WebGL (quem chamou pode cair para outra aura). */
export function desenharShader(tipo: TipoShader, ctx: CanvasRenderingContext2D, t: number, k: number, cores: string[], arte?: ArteShader) {
  const g = iniciar();
  const pr = g && programa(g, tipo);
  if (!g || !pr || !tela) return false;
  const tx = arte ? textura(g, arte.url) : null;
  if (arte && !tx) return true; // a arte ainda está carregando
  const alvo = ctx.canvas;
  const s = Math.max(1, Math.min(MAX, alvo.width));
  g.viewport(0, 0, s, s);
  g.useProgram(pr.p);
  g.enableVertexAttribArray(pr.pos);
  g.vertexAttribPointer(pr.pos, 2, g.FLOAT, false, 0, 0);
  g.uniform1f(pr.u.uLado, s);
  g.uniform1f(pr.u.uT, t);
  g.uniform1f(pr.u.uK, k);
  const [c0, c1, c2] = [0, 1, 2].map(i => rgb(cores[i] ?? cores[cores.length - 1]));
  g.uniform3f(pr.u.uC0, ...c0); g.uniform3f(pr.u.uC1, ...c1); g.uniform3f(pr.u.uC2, ...c2);
  if (arte && tx) {
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, tx);
    g.uniform1i(pr.u.uTex, 0);
    g.uniform3f(pr.u.uArte, arte.x, arte.y, arte.escala);
  }
  g.clearColor(0, 0, 0, 0);
  g.clear(g.COLOR_BUFFER_BIT);
  g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, alvo.width, alvo.height);
  // O WebGL desenha no canto de baixo do seu canvas (origem embaixo): copia só esse pedaço
  ctx.drawImage(tela, 0, MAX - s, s, s, 0, 0, alvo.width, alvo.height);
  return true;
}

/** Mesmo encaixe da AuraMoldura: canvas 3× a foto, centrado nela (o pai é o quadrado da foto).
 *  Fica ATRÁS da arte da moldura (z-0): o efeito sai de trás dela. */
export function AuraShader({ tipo, cores, escala = 1.45, arte }: { tipo: TipoShader; cores?: string[]; escala?: number; arte?: ArteShader }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const chaveCores = (cores ?? CORES_SHADER[tipo]).join(',');
  useEffect(() => {
    const cv = ref.current, ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const lista = chaveCores.split(','), k = escala / 1.45;
    const arteOk = arte && SHADER_NA_ARTE.has(tipo) ? arte : undefined;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const medir = () => { const lado = cv.getBoundingClientRect().width; cv.width = cv.height = Math.max(1, Math.min(MAX, Math.round(lado * dpr))); };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(cv);
    const inicio = performance.now();
    if (menosMovimento()) {
      // parado: tenta de novo até a arte carregar
      const id = window.setInterval(() => desenharShader(tipo, ctx, 2, k, lista, arteOk), 300);
      return () => { window.clearInterval(id); ro.disconnect(); };
    }
    let sair: (() => void) | null = null;
    const passo = (agora: number) => { desenharShader(tipo, ctx, (agora - inicio) / 1000, k, lista, arteOk); };
    // Só anima o que está na tela
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !sair) sair = assinar(passo);
      else if (!e.isIntersecting && sair) { sair(); sair = null; }
    });
    io.observe(cv);
    return () => { sair?.(); io.disconnect(); ro.disconnect(); };
  }, [tipo, chaveCores, escala, arte?.url, arte?.x, arte?.y, arte?.escala]);
  // Efeito que segue a arte vai na frente dela, somando luz (modo "tela"); os outros saem de trás
  const frente = SHADER_NA_ARTE.has(tipo);
  return <canvas ref={ref} aria-hidden className={`pointer-events-none absolute ${frente ? 'z-[2]' : 'z-0'}`}
    style={{ left: '-100%', top: '-100%', width: '300%', height: '300%', mixBlendMode: frente ? 'screen' : undefined }} />;
}
