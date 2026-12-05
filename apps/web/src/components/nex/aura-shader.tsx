'use client';

// Auras de moldura em shader (WebGL): fogo, energia etc. em alta definição.
// Os navegadores aguentam poucos contextos WebGL por página (~16), então existe UM só,
// escondido: ele desenha a aura de cada foto e o resultado é copiado (drawImage) para o
// canvas 2D daquela foto. Usa o mesmo relógio único das auras em canvas (assinar).
// Shaders escritos aqui, do zero (sem código do Shadertoy, que em geral não permite uso comercial).
import { useEffect, useRef } from 'react';
import { menosMovimento } from '@/lib/movimento';
import { assinar } from './aura-moldura';

export type TipoCena = 'bau-estreia' | 'bau-aco' | 'bau-neon' | 'bau-som' | 'bau-natal' | 'bau-joias' | 'bau-real' | 'bau-cosmico'
  | 'ef-nevoa' | 'ef-raios' | 'ef-estrelas' | 'ef-aurora' | 'ef-neve'
  | 't-neblina' | 't-arcade' | 't-sakura' | 't-mar' | 't-aurora' | 't-84'
  | 'n-chama' | 'n-mare' | 'n-vagalume' | 'n-sakura' | 'n-holo' | 'n-brilho';
export type TipoShader = 'fogo-hd' | 'energia-hd' | 'dragao' | 'vanguarda' | 'rubi' | 'imperial' | 'kit' | TipoCena;

// Kit de efeitos (shader "kit"): blocos ligados por moldura em lib/itens.ts (MOLDURA_SHADER).
// alvo/alvo2: a cor da parte da arte que recebe a energia / o brilho. Forças de 0 a ~1,5.
export type KitShader = {
  alvo: string; alvo2?: string;
  energia?: number; brilho?: number; aura?: number; raios?: number;
  orbitas?: number; onda?: number; glitch?: number; vel?: number;
  part?: 'brasas' | 'neve' | 'poeira' | 'bolhas' | 'petalas' | 'pixels'; partForca?: number; cintila?: number;
};
const TIPO_PART = { brasas: 1, neve: 2, poeira: 3, bolhas: 4, petalas: 5, pixels: 6 } as const;

// Efeitos que leem a arte da moldura (textura) para seguir o desenho: ficam NA FRENTE dela, em modo "tela"
export const SHADER_NA_ARTE = new Set<TipoShader>(['dragao', 'vanguarda', 'rubi', 'imperial', 'kit']);

// Cores padrão de cada efeito: escura → média → clara
export const CORES_SHADER: Record<TipoShader, string[]> = {
  'fogo-hd': ['#b3122e', '#ff6a00', '#ffe08a'],
  'energia-hd': ['#3b1aa8', '#9a5cff', '#e9dcff'],
  dragao: ['#5a1fd6', '#b45cff', '#f3dcff'],
  vanguarda: ['#ff1a2e', '#ff6070', '#ffe0e4'],
  rubi: ['#ff1f45', '#ffd27a', '#fff4e0'],
  imperial: ['#9a4dff', '#ffcf5a', '#fff2cc'],
  kit: ['#9b5cff', '#ffd25a', '#ffffff'],
  'bau-estreia': ['#ff7a1a', '#ffc46b', '#fff1cc'],
  'bau-aco': ['#3b6bff', '#9fd8ff', '#ffffff'],
  'bau-neon': ['#9b3dff', '#ff9a3d', '#ffe6ff'],
  'bau-som': ['#ff3dc8', '#7a5cff', '#7fd8ff'],
  'bau-natal': ['#ff3b3b', '#3ddc84', '#ffd66b'],
  'bau-joias': ['#ff1f45', '#ff8cc6', '#fff0f4'],
  'bau-real': ['#ffb81f', '#fff0a8', '#b366ff'],
  'bau-cosmico': ['#7a2cff', '#3ee0ff', '#ff9ad8'],
  'ef-nevoa': ['#7a2cff', '#b366ff', '#3b1a73'],
  'ef-raios': ['#7fb2ff', '#c8e2ff', '#5b6bff'],
  'ef-estrelas': ['#ffffff', '#ffe28a', '#9fd8ff'],
  'ef-aurora': ['#3dffb0', '#7a2cff', '#00d4ff'],
  'ef-neve': ['#ffffff', '#d8f1ff', '#9fd8ff'],
  't-neblina': ['#8fa3c7', '#b48cff', '#e6ecff'],
  't-arcade': ['#9b3dff', '#ff9a3d', '#3ee0ff'],
  't-sakura': ['#ff8cc6', '#ffd1e6', '#ffb070'],
  't-mar': ['#19c2c2', '#7dfff0', '#b366ff'],
  't-aurora': ['#3dffb0', '#7a2cff', '#00d4ff'],
  't-84': ['#ff6a3d', '#ff3d9a', '#ffd23d'],
  'n-chama': ['#ff4d00', '#ffb23d', '#fff1b0'],
  'n-mare': ['#19c2c2', '#3ee0ff', '#d6fffb'],
  'n-vagalume': ['#c8ff5a', '#fff6a8', '#3f9a62'],
  'n-sakura': ['#ff8cc6', '#ffd1e6', '#ffb070'],
  'n-holo': ['#b366ff', '#3ee0ff', '#ffffff'],
  'n-brilho': ['#b366ff', '#ff6ad5', '#ffffff'],
};

const MAX = 512; // lado máximo desenhado (px); fotos maiores são esticadas pelo drawImage

const VERT = 'attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }';

// Ruído próprio (valor 3D com hash) e fbm. q: coordenada em "raios da foto" (1 = borda da foto).
const COMUM = `
precision highp float;
uniform float uLado, uT, uK;
uniform vec2 uRes; // largura e altura desenhadas (as cenas não são quadradas)
uniform vec3 uC0, uC1, uC2;
uniform sampler2D uTex;
uniform vec3 uArte; // posição da arte da moldura em "fotos": x, y (canto) e escala
uniform vec4 uK1, uK2, uK3; // kit: (energia, brilho, aura, raios) (órbitas, onda, glitch, vel) (partícula, força, cintila, -)
uniform vec3 uAlvo, uAlvo2;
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
// ---- cenas retangulares (atrás dos baús) ----
vec2 cenaUV(){ return gl_FragCoord.xy / uRes; }                                   // 0..1, y para cima
vec2 cenaP(){ vec2 u = cenaUV(); return vec2((u.x - 0.5) * uRes.x / uRes.y, u.y - 0.45); } // baú na origem; 1 = altura
// bolinhas de luz numa grade que anda (vel em alturas por segundo)
float pontos(vec2 p, float N, float sem, vec2 vel, float nit){
  vec2 g = p * N - vel * uT * N, id = floor(g), f = fract(g) - 0.5;
  float r1 = h(vec3(id, sem)), r2 = h(vec3(id, sem + 2.3)), r3 = h(vec3(id, sem + 5.9));
  vec2 pos = (vec2(r1, r2) - 0.5) * 0.6;
  float d = length(f - pos);
  float pisca = 0.55 + 0.45 * sin(uT * 3.0 + r1 * 30.0);
  return step(0.62, r3) * exp(-d * d * nit) * pisca;
}
float estrela4(vec2 d, float k){ return exp(-length(d) * k) * 0.8 + exp(-abs(d.x) * k * 3.5 - abs(d.y) * k * 0.45) + exp(-abs(d.y) * k * 3.5 - abs(d.x) * k * 0.45); }
void sairCena(vec3 cor, float a){
  vec2 u = cenaUV();
  float borda = smoothstep(0.0, 0.1, u.x) * smoothstep(1.0, 0.9, u.x) * smoothstep(0.0, 0.08, u.y) * smoothstep(1.0, 0.86, u.y);
  a = clamp(a, 0.0, 1.0) * borda;
  gl_FragColor = vec4(cor * a, a);
}
// Efeito de perfil por cima do cartão: sem borda apagando; "meio" deixa o centro mais limpo para ler
void sairEfeito(vec3 cor, float a){ a = clamp(a, 0.0, 1.0); gl_FragColor = vec4(cor * a, a); }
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
  // Kit: energia na cor alvo, brilho e estrelinhas na cor alvo2, aura atrás, relâmpagos,
  // órbitas, onda na batida, glitch e partículas do tema. Cada moldura liga o que combina com ela.
  kit: `
float mCor(vec4 A, vec3 alvo){
  float l = max(A.r, max(A.g, A.b));
  vec3 cn = A.rgb / max(l, 0.001), an = alvo / max(max(alvo.r, max(alvo.g, alvo.b)), 0.001);
  return smoothstep(0.5, 0.15, distance(cn, an)) * smoothstep(0.2, 0.45, l) * A.a;
}
float cintilaAlvo(vec2 au, float N, float sem){
  vec2 g = au * N, id = floor(g), f = fract(g) - 0.5;
  float r1 = h(vec3(id, sem)), r2 = h(vec3(id, sem + 3.1)), r3 = h(vec3(id, sem + 7.7));
  vec2 pos = (vec2(r1, r2) - 0.5) * 0.5, d = f - pos;
  float vida = fract(uT * 0.3 + r3 * 5.0);
  float pisca = smoothstep(0.0, 0.12, vida) * smoothstep(0.35, 0.12, vida);
  float forma = exp(-length(d) * 16.0) * 0.8 + exp(-abs(d.x) * 55.0 - abs(d.y) * 7.0) + exp(-abs(d.y) * 55.0 - abs(d.x) * 7.0);
  return forma * pisca * mCor(arteEm((id + 0.5 + pos) / N), uAlvo2);
}
void main(){
  vec2 au = auDe(); vec4 A = arteEm(au);
  vec2 c0 = centroArte(), v = au - c0;
  float rr = length(v), th = atan(v.y, v.x), u = th / 6.2831853 + 0.5;
  float vel = max(uK2.w, 0.2);
  float m1 = mCor(A, uAlvo), m2 = mCor(A, uAlvo2);
  float fora = 1.0 - smoothstep(0.1, 0.6, A.a);

  // energia correndo pela cor alvo
  float n = fbm(vec3(au * 11.0, uT * 0.8 * vel));
  float veia = pow(1.0 - abs(n * 2.0 - 1.0), 9.0);
  float pulso = exp(-pow((fract(u * 2.0 - uT * 0.22 * vel) - 0.5) * 6.0, 2.0));
  float energia = uK1.x * m1 * (0.1 + veia * 0.9 + pulso * 0.6);

  // brilho passando e estrelinhas na cor alvo2
  float brilho = uK1.y * m2 * faixaLuz(au, 4.5 / vel) * 1.1;
  float cint = uK3.z * (cintilaAlvo(au, 12.0, 3.0) + cintilaAlvo(au, 19.0, 8.0) * 0.6) * 1.2;

  // aura atrás da moldura, respirando
  float aura = uK1.z * 0.7 * fora * exp(-pow((rr - 0.48) * 12.0, 2.0)) * (0.55 + 0.45 * sin(uT * 1.6 * vel))
             * (0.6 + 0.8 * fbm(vec3(cos(th) * 2.0, sin(th) * 2.0, uT * 0.5)));

  // relâmpagos saindo para fora
  float raio = 0.0;
  if (uK1.w > 0.0) {
    for (int k = 0; k < 2; k++) {
      float fk = float(k);
      float janela = floor(uT * 1.8 * vel + fk * 0.5);
      float vivo = step(0.35, h(vec3(janela, fk, 9.0)));
      float a0 = h(vec3(janela, fk, 1.0)) * 6.2831853;
      float desvio = (fbm(vec3(rr * 16.0, janela + fk * 5.0, 2.0)) - 0.5) * 0.4 + (fbm(vec3(rr * 45.0, janela, fk)) - 0.5) * 0.14;
      float da = th - a0 - desvio;
      float dist = abs(atan(sin(da), cos(da))) * rr;
      float pisca = fract(uT * 1.8 * vel + fk * 0.5);
      raio += (0.0028 / (dist + 0.0028)) * vivo * smoothstep(0.42, 0.46, rr) * smoothstep(0.72, 0.56, rr)
            * smoothstep(0.0, 0.04, pisca) * smoothstep(0.5, 0.12, pisca);
    }
    raio *= uK1.w * fora;
  }

  // órbitas: esferas de luz dando a volta, com rastro
  float orb = 0.0;
  for (int k = 0; k < 6; k++) {
    if (float(k) >= uK2.x) break;
    float fk = float(k);
    float ang = uT * 0.6 * vel + fk * 6.2831853 / max(uK2.x, 1.0);
    vec2 c = c0 + vec2(cos(ang), sin(ang)) * 0.47;
    float d = length(au - c);
    float da = atan(sin(th - ang), cos(th - ang));
    orb += exp(-d * d * 7000.0) * 1.3 + exp(-d * 55.0) * 0.3
         + exp(-pow((rr - 0.47) * 70.0, 2.0)) * smoothstep(-0.9, -0.02, da) * step(da, 0.0) * (1.0 + da / 0.9) * 0.5;
  }

  // onda saindo na batida (uK2.y = batidas por segundo)
  float onda = 0.0;
  if (uK2.y > 0.0) {
    float bt = fract(uT * uK2.y);
    onda = exp(-pow((rr - (0.46 + bt * 0.14)) * 45.0, 2.0)) * pow(1.0 - bt, 2.0) * fora * 0.9 + m1 * exp(-bt * 6.0) * 0.35;
  }

  // glitch: faixas da arte deslocadas com cor separada
  float gl = 0.0; vec3 corGl = vec3(0.0);
  if (uK2.z > 0.0) {
    float faixa = step(0.9, h(vec3(floor(au.y * 36.0), floor(uT * 10.0), 1.0)));
    float desl = (h(vec3(floor(au.y * 36.0), floor(uT * 10.0), 2.0)) - 0.5) * 0.06 * faixa;
    float aR = arteEm(au + vec2(desl + 0.008, 0.0)).a, aB = arteEm(au - vec2(desl + 0.008, 0.0)).a;
    gl = uK2.z * (faixa * max(aR, aB) * 0.8 + (aR - A.a) * 0.35 + (aB - A.a) * 0.35);
    corGl = vec3(1.0, 0.2, 0.9) * aR + vec3(0.2, 0.9, 1.0) * aB;
  }

  // partículas do tema, na faixa em volta da moldura
  float part = 0.0; vec3 corP = uC1;
  float faixaP = smoothstep(0.36, 0.44, rr) * smoothstep(0.64, 0.5, rr);
  float tp = uK3.x;
  if (tp > 0.5 && tp < 1.5) part = particulas(au, 22.0, 2.0, 0.6);
  else if (tp < 2.5 && tp > 1.5) part = particulas(au + vec2(sin(uT + au.y * 6.0) * 0.01, 0.0), 18.0, 5.0, -0.22) * 1.2;
  else if (tp < 3.5 && tp > 2.5) part = particulas(au, 26.0, 7.0, 0.1);
  else if (tp < 4.5 && tp > 3.5) {
    vec2 g = au * 14.0 + vec2(sin(uT + au.y * 8.0) * 0.2, uT * 1.0), id = floor(g), f = fract(g) - 0.5;
    float r1 = h(vec3(id, 2.0)), r2 = h(vec3(id, 3.0));
    part = step(0.75, r1) * exp(-pow((length(f - (vec2(r1, r2) - 0.5) * 0.4) - (0.12 + 0.1 * r2)) * 50.0, 2.0)) * 1.1;
  } else if (tp < 5.5 && tp > 4.5) {
    vec2 g = au * 9.0 + vec2(sin(uT * 0.6 + au.y * 3.0) * 0.4, -uT * 0.5), id = floor(g), f = fract(g) - 0.5;
    float r1 = h(vec3(id, 1.0)), r2 = h(vec3(id, 4.0));
    vec2 d = f - (vec2(r1, r2) - 0.5) * 0.5;
    float ang = uT * (1.0 + r1) + r2 * 6.28;
    vec2 q = vec2(d.x * cos(ang) - d.y * sin(ang), d.x * sin(ang) + d.y * cos(ang));
    part = step(0.6, h(vec3(id, 7.0))) * exp(-(q.x * q.x * 160.0 + q.y * q.y * 600.0)) * 1.1;
  } else if (tp > 5.5) {
    vec2 g = au * 30.0 + vec2(0.0, uT * 2.0), id = floor(g), f = fract(g) - 0.5;
    float r1 = h(vec3(id, 6.0));
    part = step(0.86, r1) * step(abs(f.x), 0.32) * step(abs(f.y), 0.32) * (0.6 + 0.4 * sin(uT * 4.0 + r1 * 40.0));
    float qual = h(vec3(id, 9.0));
    corP = qual < 0.33 ? uC0 : (qual < 0.66 ? uC1 : uC2);
  }
  part *= uK3.y * faixaP;

  vec3 cor = mix(uC0, uC2, veia * 0.6) * energia + uC1 * brilho + uC2 * cint + uC0 * aura
           + mix(uC0, uC2, 0.6) * raio + uC2 * orb + uC0 * onda + corP * part + corGl * gl;
  float alfa = max(max(max(energia, brilho), max(cint, aura)), max(max(raio, orb), max(max(onda, part), gl)));
  sairFrente(cor, alfa);
}`,
  // ---------- cenas dos baús (atrás da arte do baú) ----------
  // Estreia: halo quente, raios de luz lentos e brasas subindo
  'bau-estreia': `
void main(){
  vec2 p = cenaP(); float r = length(p * vec2(0.8, 1.15)), a = atan(p.y, p.x);
  float halo = exp(-r * 2.6) * 0.8;
  float raios = pow(0.5 + 0.5 * sin(a * 9.0 + uT * 0.35), 8.0) * exp(-r * 1.8) * 0.85;
  float brasas = pontos(p + vec2(sin(p.y * 6.0 + uT) * 0.02, 0.0), 11.0, 1.0, vec2(0.0, 0.16), 90.0) * smoothstep(-0.3, 0.1, p.y);
  brasas *= 2.0;
  vec3 cor = uC0 * halo + uC1 * raios + mix(uC1, uC2, 0.5) * brasas;
  sairCena(cor, halo + raios + brasas);
}`,
  // Aço: arcos elétricos frios dando a volta no baú, faíscas caindo e um brilho metálico passando
  'bau-aco': `
void main(){
  vec2 p = cenaP(); float r = length(p * vec2(0.72, 1.3));
  float halo = exp(-r * 3.0) * 0.35;
  float faixa = exp(-pow((r - 0.48) * 6.0, 2.0));
  float n = fbm(vec3(p * 5.0, uT * 2.2));
  float vivo = step(0.35, h(vec3(floor(uT * 3.0), 1.0, 2.0)));
  float arco = pow(1.0 - abs(n * 2.0 - 1.0), 18.0) * faixa * (0.4 + 0.9 * vivo);
  float faisca = pontos(p, 16.0, 3.0, vec2(0.03, -0.5), 260.0) * 1.3;
  vec2 u = cenaUV();
  float varre = exp(-pow((u.x + u.y * 0.4 - fract(uT / 3.5) * 1.8 + 0.2) * 9.0, 2.0)) * exp(-r * 2.0) * 0.4;
  vec3 cor = uC0 * halo + uC2 * arco * 1.3 + uC1 * (faisca + varre);
  sairCena(cor, halo + arco + faisca + varre);
}`,
  // Neon: anéis de neon saindo do baú no ritmo e dois feixes de laser varrendo por trás
  'bau-neon': `
void main(){
  vec2 p = cenaP(); float r = length(p * vec2(0.7, 1.25));
  float aneis = exp(-pow((fract(r * 2.2 - uT * 0.55) - 0.5) * 12.0, 2.0)) * exp(-r * 1.1) * 1.3;
  vec2 b = p - vec2(0.0, -0.45); float ang = atan(b.x, b.y);
  float l1 = exp(-pow((ang - sin(uT * 0.8) * 0.9) * 22.0, 2.0)), l2 = exp(-pow((ang + sin(uT * 0.8 + 1.7) * 0.9) * 22.0, 2.0));
  float laser = (l1 + l2) * smoothstep(1.3, 0.1, length(b)) * 0.95;
  float halo = exp(-r * 2.8) * 0.4;
  vec3 cor = uC0 * (aneis + halo) + uC1 * laser + uC2 * aneis * 0.3;
  sairCena(cor, aneis + laser + halo);
}`,
  // Som: batida de 120 bpm, ondas sonoras, equalizador embaixo e notas (bolhas) subindo
  'bau-som': `
void main(){
  vec2 p = cenaP(), u = cenaUV(); float r = length(p * vec2(0.7, 1.2));
  float bt = fract(uT * 2.0), batida = exp(-bt * 6.0);
  float ondas = exp(-pow((fract(r * 1.8 - uT * 0.9) - 0.5) * 10.0, 2.0)) * exp(-r * 1.5) * (0.35 + 0.5 * batida);
  float coluna = floor(u.x * 28.0);
  float altura = 0.08 + 0.22 * fbm(vec3(coluna * 0.37, uT * 2.5, 1.0)) * (0.6 + 0.6 * batida);
  float barra = step(u.y, altura) * step(0.18, fract(u.x * 28.0)) * smoothstep(0.0, 0.05, altura - u.y + 0.05) * 0.55;
  float notas = pontos(p + vec2(sin(uT + p.y * 4.0) * 0.03, 0.0), 9.0, 7.0, vec2(0.0, 0.12), 70.0) * 1.2;
  vec3 cor = mix(uC0, uC2, u.x) * barra + uC1 * ondas + mix(uC0, uC1, 0.5) * exp(-r * 3.0) * 0.4 * (0.5 + batida) + uC2 * notas;
  sairCena(cor, barra + ondas + notas + exp(-r * 3.0) * 0.3);
}`,
  // Natal: três camadas de neve e luzinhas coloridas piscando num varal atrás do baú
  'bau-natal': `
void main(){
  vec2 p = cenaP(), u = cenaUV();
  float neve = pontos(p + vec2(sin(uT * 0.6 + p.y * 3.0) * 0.04, 0.0), 7.0, 1.0, vec2(0.02, -0.09), 60.0)
             + pontos(p, 12.0, 4.0, vec2(-0.02, -0.14), 140.0) * 0.8 + pontos(p, 20.0, 8.0, vec2(0.0, -0.2), 300.0) * 0.6;
  float y = 0.78 + 0.05 * sin(u.x * 9.0);
  float idx = floor(u.x * 16.0);
  vec2 c = vec2((idx + 0.5) / 16.0, y + 0.05 * sin((idx + 0.5) / 16.0 * 9.0) - 0.05 * sin(u.x * 9.0));
  float luz = exp(-length((u - vec2(c.x, y)) * vec2(uRes.x / uRes.y, 1.0)) * 45.0) * (0.5 + 0.5 * sin(uT * 3.0 + idx * 2.1));
  float k = mod(idx, 3.0);
  vec3 cl = k < 1.0 ? uC0 : (k < 2.0 ? uC1 : uC2);
  float halo = exp(-length(p * vec2(0.8, 1.2)) * 3.0) * 0.35;
  vec3 cor = vec3(0.95, 0.98, 1.0) * neve + cl * luz * 1.6 + uC0 * halo;
  sairCena(cor, neve + luz + halo);
}`,
  // Joias: cáusticas de luz (como luz passando por pedra), brilhos de 4 pontas e feixes saindo das facetas
  'bau-joias': `
void main(){
  vec2 p = cenaP(); float r = length(p * vec2(0.75, 1.2)), a = atan(p.y, p.x);
  float c1 = fbm(vec3(p * 6.0, uT * 0.5)), c2 = fbm(vec3(p * 6.0 + 4.0, uT * 0.5 + 3.0));
  float caustica = pow(1.0 - abs(c1 - c2) * 3.0, 5.0) * exp(-r * 1.7) * 1.2;
  float feixes = pow(0.5 + 0.5 * sin(a * 6.0 - uT * 0.6), 14.0) * exp(-r * 1.9) * 0.95;
  vec2 g = p * 7.0, id = floor(g), f = fract(g) - 0.5;
  float rr = h(vec3(id, 3.0)), vida = fract(uT * 0.4 + rr * 7.0);
  float brilho = 1.8 * step(0.55, rr) * estrela4(f - (vec2(h(vec3(id, 1.0)), h(vec3(id, 2.0))) - 0.5) * 0.5, 14.0)
               * smoothstep(0.0, 0.1, vida) * smoothstep(0.35, 0.1, vida) * smoothstep(0.9, 0.2, r);
  vec3 cor = mix(uC0, uC1, c1) * caustica + uC0 * feixes + uC2 * brilho * 1.3 + uC0 * exp(-r * 3.0) * 0.3;
  sairCena(cor, caustica + feixes + brilho + exp(-r * 3.0) * 0.3);
}`,
  // Real: raios de luz descendo como de uma coroa, chuva de purpurina dourada e halo
  'bau-real': `
void main(){
  vec2 p = cenaP(); float r = length(p * vec2(0.75, 1.2));
  vec2 t = p - vec2(0.0, 0.75); float a = atan(t.x, -t.y);
  float raios = pow(0.5 + 0.5 * sin(a * 14.0 + uT * 0.5), 8.0) * smoothstep(1.3, 0.2, length(t)) * smoothstep(1.4, 0.0, abs(a)) * 0.5;
  float ouro = pontos(p + vec2(sin(uT * 2.0 + p.y * 9.0) * 0.01, 0.0), 18.0, 2.0, vec2(0.0, -0.11), 220.0) * 1.5
             + pontos(p, 10.0, 6.0, vec2(0.01, -0.07), 90.0) * 0.8;
  float halo = exp(-r * 3.0) * 0.45;
  vec3 cor = uC1 * raios + mix(uC0, uC1, 0.6) * ouro + uC0 * halo + uC2 * exp(-r * 5.0) * 0.15;
  sairCena(cor, raios + ouro + halo);
}`,
  // Cósmico: nebulosa girando, estrelas piscando e estrelas cadentes
  'bau-cosmico': `
void main(){
  vec2 p = cenaP(), u = cenaUV(); float r = length(p), a = atan(p.y, p.x);
  vec2 q = vec2(cos(a + uT * 0.08 + r * 1.5), sin(a + uT * 0.08 + r * 1.5)) * r;
  float neb = fbm(vec3(q * 3.0, uT * 0.12));
  float neb2 = fbm(vec3(q * 5.0 + 9.0, uT * 0.1));
  float nuvem = smoothstep(0.35, 0.85, neb) * 0.55;
  float estrelas = pontos(p, 26.0, 5.0, vec2(0.0), 500.0) * 1.4 + pontos(p, 13.0, 9.0, vec2(0.0), 200.0);
  float ciclo = fract(uT / 2.6), id = floor(uT / 2.6);
  vec2 ini = vec2(h(vec3(id, 1.0, 1.0)) * 1.4 - 0.2, 0.95);
  vec2 cad = ini + vec2(-0.55, -0.45) * ciclo;
  vec2 dv = u - cad; vec2 dir = normalize(vec2(-0.55, -0.45));
  float ao = dot(dv, dir), lado = abs(dv.x * dir.y - dv.y * dir.x);
  float cadente = exp(-lado * 260.0) * smoothstep(-0.22, 0.0, ao) * smoothstep(0.01, -0.005, ao) * smoothstep(0.0, 0.1, ciclo) * smoothstep(0.7, 0.4, ciclo);
  vec3 cor = mix(uC0, uC1, neb2) * nuvem + vec3(1.0) * estrelas + uC2 * cadente * 1.5 + uC0 * exp(-r * 3.0) * 0.35;
  sairCena(cor, nuvem + estrelas + cadente + exp(-r * 3.0) * 0.3);
}`,
  // ---------- efeitos de perfil (por cima do cartão) ----------
  // Névoa: bancos de névoa que se dobram devagar, mais densos em cima e embaixo do cartão
  'ef-nevoa': `
void main(){
  vec2 u = cenaUV(); vec2 p = vec2(u.x * uRes.x / uRes.y, u.y);
  vec2 w = vec2(fbm(vec3(p * 1.6, uT * 0.08)), fbm(vec3(p * 1.6 + 5.0, uT * 0.08)));
  float n = fbm(vec3(p * 2.2 + w * 1.6 + vec2(uT * 0.05, 0.0), uT * 0.06));
  float borda = 0.35 + 0.65 * max(smoothstep(0.45, 0.0, u.y), smoothstep(0.55, 1.0, u.y));
  float nevoa = smoothstep(0.28, 0.75, n) * borda;
  float brilho = pow(smoothstep(0.55, 0.9, n), 2.0) * borda * 0.6;
  vec3 cor = mix(uC0, uC1, smoothstep(0.4, 0.8, n)) * nevoa * 0.9 + uC1 * brilho;
  sairEfeito(cor, nevoa * 0.7 + brilho);
}`,
  // Tempestade: nuvem carregada no alto, relâmpagos ramificados caindo com clarão, faíscas no chão
  'ef-raios': `
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y; vec2 p = vec2(u.x * asp, u.y);
  float nuvem = smoothstep(0.45, 0.9, fbm(vec3(p * vec2(2.5, 4.0) + vec2(uT * 0.04, 0.0), uT * 0.1))) * smoothstep(0.55, 1.0, u.y) * 0.55;
  float raio = 0.0, clarao = 0.0;
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float per = 1.1 + fk * 0.55;
    float id = floor((uT + fk * 0.6) / per), t = fract((uT + fk * 0.6) / per) * per;
    float vivo = step(0.15, h(vec3(id, fk, 3.0)));
    float x0 = (0.15 + 0.7 * h(vec3(id, fk, 1.0))) * asp;
    float x = x0 + (fbm(vec3(p.y * 5.0, id, fk)) - 0.5) * 0.5 + (fbm(vec3(p.y * 18.0, id + 3.0, fk)) - 0.5) * 0.12;
    float fundo = 0.15 + 0.35 * h(vec3(id, fk, 2.0));
    float d = abs(p.x - x);
    float galhoX = x + (p.y - 0.6) * (h(vec3(id, fk, 4.0)) - 0.5) * 1.6 + (fbm(vec3(p.y * 14.0, id, 7.0)) - 0.5) * 0.1;
    float dg = abs(p.x - galhoX) + step(0.62, p.y) * 9.0 + step(p.y, 0.32) * 9.0;
    float vis = vivo * smoothstep(0.0, 0.02, t) * smoothstep(0.45, 0.15, t) * (0.65 + 0.35 * step(0.5, fract(t * 22.0)));
    float corpo = step(fundo, p.y);
    raio += (0.0045 / (d + 0.0045) + exp(-d * 60.0) * 0.7) * corpo * vis + 0.0028 / (dg + 0.0028) * vis * 0.7;
    clarao += vivo * exp(-t * 14.0) * 0.28;
  }
  vec3 cor = uC2 * nuvem * (1.0 + clarao * 3.0) + mix(uC0, uC1, 0.6) * raio + uC0 * clarao;
  sairEfeito(cor, nuvem + raio + clarao);
}`,
  // Chuva de estrelas: céu de estrelas piscando e várias estrelas cadentes com cauda longa
  'ef-estrelas': `
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y; vec2 p = vec2(u.x * asp, u.y);
  float ceu = pontos(p, 22.0, 2.0, vec2(0.0), 600.0) * 1.2 + pontos(p, 11.0, 5.0, vec2(0.0), 250.0) * 0.9;
  float cad = 0.0;
  for (int k = 0; k < 3; k++) {
    float fk = float(k), per = 1.3 + fk * 0.55;
    float id = floor((uT + fk) / per), c = fract((uT + fk) / per);
    vec2 ini = vec2((0.3 + 1.0 * h(vec3(id, fk, 1.0))) * asp, 1.05 - 0.3 * h(vec3(id, fk, 2.0)));
    vec2 dir = normalize(vec2(-1.0, -0.62));
    vec2 cab = ini + dir * c * 1.3;
    vec2 dv = p - cab;
    float ao = dot(dv, dir), lado = abs(dv.x * dir.y - dv.y * dir.x);
    float cauda = exp(-lado * 320.0) * smoothstep(-0.38, 0.0, ao) * step(ao, 0.004) * (1.0 + ao * 2.4);
    cad += (cauda + exp(-length(dv) * 90.0) * 1.2) * smoothstep(0.0, 0.08, c) * smoothstep(0.85, 0.55, c);
  }
  vec3 cor = mix(uC0, uC2, h(vec3(floor(p * 22.0), 1.0))) * ceu + mix(uC1, uC0, 0.4) * cad;
  sairEfeito(cor, ceu * 0.9 + cad);
}`,
  // Aurora: cortinas de luz no alto do cartão, com raios verticais ondulando e trocando de cor
  'ef-aurora': `
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y; vec2 p = vec2(u.x * asp, u.y);
  float a = 0.0; vec3 cor = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float base = 0.6 + fk * 0.11 + 0.06 * sin(p.x * 1.8 + uT * 0.45 + fk * 2.0) + 0.03 * sin(p.x * 4.3 - uT * 0.7 + fk);
    float dy = p.y - base;
    float faixa = dy > 0.0 ? exp(-dy * (3.0 + fk)) : exp(dy * 22.0);
    float riscos = 0.45 + 0.55 * fbm(vec3(p.x * 14.0 + fk * 3.0, uT * 0.35, fk));
    float forca = (faixa * riscos + exp(-abs(dy) * 45.0) * 0.45) * (0.6 + 0.4 * sin(uT * 0.6 + fk * 2.1 + p.x * 0.8)) * 1.05;
    vec3 c = fk < 0.5 ? uC0 : (fk < 1.5 ? uC2 : uC1);
    cor += c * forca; a += forca;
  }
  float estrelas = pontos(p, 24.0, 3.0, vec2(0.0), 700.0) * 0.7 * smoothstep(0.5, 1.0, u.y);
  sairEfeito(cor + vec3(1.0) * estrelas, a + estrelas);
}`,
  // Nevasca: três camadas de neve com rajadas de vento e névoa branca embaixo
  'ef-neve': `
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y; vec2 p = vec2(u.x * asp, u.y);
  float vento = sin(uT * 0.7) * 0.08 + sin(uT * 1.9) * 0.03;
  float neve = pontos(p + vec2(sin(p.y * 4.0 + uT) * 0.02, 0.0), 8.0, 1.0, vec2(vento - 0.03, -0.12), 70.0)
             + pontos(p, 13.0, 4.0, vec2(vento * 1.4 - 0.05, -0.18), 160.0) * 0.85
             + pontos(p, 22.0, 9.0, vec2(vento * 2.0 - 0.07, -0.26), 360.0) * 0.7;
  float chao = smoothstep(0.3, 0.0, u.y) * smoothstep(0.35, 0.7, fbm(vec3(p * 3.0 + vec2(uT * 0.1, 0.0), uT * 0.1))) * 0.35;
  vec3 cor = mix(uC0, uC1, 0.5) * neve + uC1 * chao;
  sairEfeito(cor, neve + chao);
}`,
  // ---------- temas de servidor (fundo vivo do chat e da chamada; o meio fica mais calmo) ----------
  // Neblina: bancos de névoa em três profundidades passando devagar e brilhos violeta escondidos
  't-neblina': `
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y; vec2 p = vec2(u.x * asp, u.y);
  float a = 0.0; vec3 cor = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float n = fbm(vec3(p * (1.2 + fk * 0.7) + vec2(uT * (0.02 + fk * 0.015), 0.0), uT * 0.03 + fk * 4.0));
    float banco = smoothstep(0.36, 0.8, n) * (0.32 + fk * 0.08);
    cor += mix(uC0, uC2, fk * 0.4) * banco; a += banco;
  }
  float brilho = pontos(p, 9.0, 3.0, vec2(0.01, 0.01), 60.0) * 0.35;
  float meio = 0.55 + 0.45 * smoothstep(0.15, 0.6, abs(u.x - 0.5) + abs(u.y - 0.5) * 0.6);
  sairEfeito((cor + uC1 * brilho) * meio, (a * 0.8 + brilho) * meio);
}`,
  // Neon Arcade: chão de grade em perspectiva correndo, linhas de TV, neon piscando e pixels subindo
  't-arcade': `
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y;
  float horiz = 0.32;
  float grade = 0.0;
  if (u.y < horiz) {
    float z = 0.12 / max(horiz - u.y, 0.004);
    float x = (u.x - 0.5) * asp * z;
    float lx = abs(fract(x * 2.0) - 0.5), lz = abs(fract(z * 1.2 + uT * 0.8) - 0.5);
    grade = (exp(-lx * 22.0 / z) + exp(-lz * 18.0)) * smoothstep(0.0, 0.2, horiz - u.y) * 0.9;
  }
  float linha = exp(-abs(u.y - horiz) * 120.0) * 0.7;
  float tv = 0.04 * (0.5 + 0.5 * sin(u.y * uRes.y * 1.6));
  float pisca = 0.75 + 0.25 * step(0.9, h(vec3(floor(uT * 8.0), 1.0, 1.0)));
  float pix = pontos(vec2(u.x * asp, u.y), 14.0, 5.0, vec2(0.0, 0.05), 400.0) * 0.6;
  vec3 cor = mix(uC0, uC2, u.x) * grade * pisca + uC1 * linha * pisca + uC0 * tv + uC2 * pix;
  sairEfeito(cor, grade * pisca + linha + tv + pix);
}`,
  // Sakura: pétalas caindo e girando em duas profundidades, com luz de lanterna nos cantos
  't-sakura': `
float petalas(vec2 p, float N, float sem, float vel){
  vec2 g = p * N + vec2(sin(uT * 0.5 + p.y * 2.0) * 0.6, uT * vel * N), id = floor(g), f = fract(g) - 0.5;
  float r1 = h(vec3(id, sem)), r2 = h(vec3(id, sem + 1.7)), r3 = h(vec3(id, sem + 4.1));
  if (r3 < 0.55) return 0.0;
  vec2 d = f - (vec2(r1, r2) - 0.5) * 0.5;
  float ang = uT * (1.0 + r1 * 2.0) + r2 * 6.28;
  vec2 q = vec2(d.x * cos(ang) - d.y * sin(ang), d.x * sin(ang) + d.y * cos(ang));
  float giro = 0.35 + 0.65 * abs(sin(uT * 1.7 + r3 * 9.0));
  return exp(-(q.x * q.x * 90.0 / giro + q.y * q.y * 260.0));
}
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y; vec2 p = vec2(u.x * asp, u.y);
  float pt = petalas(p, 3.2, 1.0, 0.07) * 1.3 + petalas(p, 5.5, 6.0, 0.05) * 0.8;
  float luz = exp(-length((u - vec2(0.06, 0.12)) * vec2(asp, 1.0)) * 4.0) * 0.35 + exp(-length((u - vec2(0.95, 0.85)) * vec2(asp, 1.0)) * 4.5) * 0.25;
  vec3 cor = mix(uC0, uC1, 0.4) * pt + uC2 * luz;
  sairEfeito(cor, pt * 0.9 + luz);
}`,
  // Fundo do Mar: raios de luz descendo da superfície, reflexos ondulando e bolhas subindo
  't-mar': `
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y; vec2 p = vec2(u.x * asp, u.y);
  float x = u.x * asp + (1.0 - u.y) * 0.35;
  float raios = pow(0.5 + 0.5 * sin(x * 9.0 + sin(uT * 0.3) * 2.0 + fbm(vec3(x * 2.0, uT * 0.15, 1.0)) * 4.0), 6.0) * smoothstep(0.1, 1.0, u.y) * 0.35;
  float c1 = fbm(vec3(p * 5.0, uT * 0.35)), c2 = fbm(vec3(p * 5.0 + 3.0, uT * 0.35 + 2.0));
  float caustica = pow(1.0 - abs(c1 - c2) * 2.5, 8.0) * 0.18 * smoothstep(0.6, 0.0, u.y);
  vec2 g = p * 10.0 - vec2(sin(uT + p.y * 6.0) * 0.15, uT * 1.2), id = floor(g), f = fract(g) - 0.5;
  float r1 = h(vec3(id, 2.0)), r2 = h(vec3(id, 3.0));
  float raio = 0.08 + 0.12 * r2;
  float bolha = step(0.82, r1) * exp(-pow((length(f - (vec2(r1, r2) - 0.5) * 0.4) - raio) * 60.0, 2.0)) * 0.8;
  vec3 cor = mix(uC0, uC1, 0.5) * raios + uC1 * caustica + mix(uC1, vec3(1.0), 0.5) * bolha;
  sairEfeito(cor, raios + caustica + bolha);
}`,
  // Aurora Boreal: cortinas de aurora no alto e céu de estrelas
  't-aurora': `
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y; vec2 p = vec2(u.x * asp, u.y);
  float a = 0.0; vec3 cor = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float base = 0.66 + fk * 0.08 + 0.07 * sin(p.x * 1.1 + uT * 0.25 + fk * 2.0) + 0.03 * sin(p.x * 3.1 - uT * 0.4 + fk);
    float dy = p.y - base;
    float faixa = dy > 0.0 ? exp(-dy * (2.5 + fk)) : exp(dy * 16.0);
    float riscos = 0.45 + 0.55 * fbm(vec3(p.x * 10.0 + fk * 3.0, uT * 0.25, fk));
    float forca = (faixa * riscos + exp(-abs(dy) * 40.0) * 0.3) * (0.6 + 0.4 * sin(uT * 0.4 + fk * 2.1 + p.x * 0.6)) * 0.55;
    vec3 c = fk < 0.5 ? uC0 : (fk < 1.5 ? uC2 : uC1);
    cor += c * forca; a += forca;
  }
  float estrelas = pontos(p, 30.0, 3.0, vec2(0.0), 800.0) * 0.6 * smoothstep(0.35, 1.0, u.y);
  sairEfeito(cor + vec3(1.0) * estrelas, a + estrelas);
}`,
  // Pôr do Sol 84: sol listrado no horizonte, grade retrô correndo embaixo e estrelas em cima
  't-84': `
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y;
  float horiz = 0.3;
  vec2 sp = vec2((u.x - 0.5) * asp, u.y - horiz);
  float sol = 0.0;
  if (sp.y > 0.0) {
    float listra = step(0.45, fract(sp.y * 34.0 - uT * 0.4)) + smoothstep(0.12, 0.2, sp.y);
    sol = smoothstep(0.205, 0.195, length(sp)) * clamp(listra, 0.0, 1.0) * 0.8;
  }
  float halo = exp(-length(sp) * 4.0) * 0.4;
  float grade = 0.0;
  if (u.y < horiz) {
    float z = 0.1 / max(horiz - u.y, 0.004);
    float x = (u.x - 0.5) * asp * z;
    float lx = abs(fract(x * 2.0) - 0.5), lz = abs(fract(z * 1.0 + uT * 0.5) - 0.5);
    grade = (exp(-lx * 18.0 / z) + exp(-lz * 16.0)) * smoothstep(0.0, 0.18, horiz - u.y) * 0.85;
  }
  float estrelas = pontos(vec2(u.x * asp, u.y), 26.0, 4.0, vec2(0.0), 700.0) * 0.6 * smoothstep(0.55, 1.0, u.y);
  vec3 corSol = mix(uC0, uC2, smoothstep(0.0, 0.2, sp.y));
  vec3 cor = corSol * sol + uC0 * halo + uC1 * grade + vec3(1.0) * estrelas;
  sairEfeito(cor, sol + halo + grade + estrelas);
}`,
  // ---------- placas de identificação (faixa baixa e larga: 1 = altura da faixa) ----------
  // Chama Viva: fogo subindo pela direita, com brasas voando
  'n-chama': `
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y; vec2 p = vec2(u.x * asp, u.y);
  float dir = smoothstep(0.3, 1.0, u.x);
  float n = fbm(vec3(p.x * 3.4, p.y * 1.5 - uT * 1.9, uT * 0.3));
  float linguas = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(p.x * 6.5 + n * 5.0 + uT * 0.6), 1.5);
  float alt = (0.25 + dir * 0.95) * linguas;
  float chama = smoothstep(alt, alt - 0.32, u.y + (n - 0.5) * 0.5) * dir;
  float nucleo = smoothstep(0.5, 1.0, chama) * smoothstep(0.55, 0.0, u.y);
  float brasas = pontos(p, 4.0, 7.0, vec2(-0.08, 0.45), 70.0) * smoothstep(0.25, 0.9, u.x) * 1.4;
  vec3 cor = mix(uC0, uC1, nucleo) * chama + uC2 * nucleo * 0.7 + uC1 * brasas;
  sairEfeito(cor, chama * 0.95 + brasas);
}`,
  // Maré Neon: três ondas de luz correndo, com plâncton brilhando
  'n-mare': `
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y; vec2 p = vec2(u.x * asp, u.y);
  float a = 0.0; vec3 cor = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float y = 0.22 + fk * 0.24 + 0.1 * sin(p.x * (1.4 + fk * 0.5) - uT * (1.1 + fk * 0.35) + fk * 2.0) + 0.04 * sin(p.x * 4.5 + uT * 1.8);
    float d = u.y - y;
    float linha = exp(-abs(d) * 28.0) + (d < 0.0 ? exp(d * 5.0) * 0.14 : 0.0);
    float f = linha * (0.3 + 0.7 * smoothstep(0.15, 1.0, u.x)) * 0.85;
    cor += mix(uC0, uC1, fk * 0.5) * f; a += f;
  }
  float plancton = pontos(p, 5.0, 3.0, vec2(0.06, 0.02), 90.0) * smoothstep(0.1, 0.9, u.x) * 1.3;
  sairEfeito(cor + uC2 * plancton, a + plancton);
}`,
  // Vaga-lumes: luzinhas passeando e piscando, névoa baixa
  'n-vagalume': `
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y; vec2 p = vec2(u.x * asp, u.y);
  float luz = 0.0;
  for (int k = 0; k < 14; k++) {
    float fk = float(k);
    float r1 = h(vec3(fk, 1.0, 3.0)), r2 = h(vec3(fk, 2.0, 7.0)), r3 = h(vec3(fk, 5.0, 1.0));
    vec2 c = vec2((0.25 + 0.75 * r1) * asp + sin(uT * (0.25 + r2 * 0.35) + fk) * 0.4, 0.5 + sin(uT * (0.45 + r3 * 0.5) + fk * 1.7) * 0.32);
    float pisca = smoothstep(0.15, 1.0, sin(uT * (0.9 + r3) + fk * 3.0) * 0.5 + 0.5);
    float d = length(p - c);
    luz += (exp(-d * 38.0) * 1.5 + exp(-d * 8.0) * 0.22) * pisca;
  }
  float nevoa = fbm(vec3(p * 1.4 + vec2(uT * 0.06, 0.0), uT * 0.05)) * smoothstep(0.65, 0.0, u.y) * 0.3;
  sairEfeito(uC0 * luz + uC1 * luz * luz * 0.3 + uC2 * nevoa, luz + nevoa);
}`,
  // Pétalas: galho de luz rosa à direita e pétalas grandes caindo e girando
  'n-sakura': `
float petala(vec2 p, float N, float sem, float vel){
  vec2 g = p * N + vec2(sin(uT * 0.6 + p.y * 2.0) * 0.4 - uT * 0.25 * N, uT * vel * N), id = floor(g), f = fract(g) - 0.5;
  float r1 = h(vec3(id, sem)), r2 = h(vec3(id, sem + 1.7)), r3 = h(vec3(id, sem + 4.1));
  if (r3 < 0.45) return 0.0;
  vec2 d = f - (vec2(r1, r2) - 0.5) * 0.45;
  float ang = uT * (0.8 + r1 * 1.6) + r2 * 6.28;
  vec2 q = vec2(d.x * cos(ang) - d.y * sin(ang), d.x * sin(ang) + d.y * cos(ang));
  float giro = 0.35 + 0.65 * abs(sin(uT * 1.5 + r3 * 9.0));
  return exp(-(q.x * q.x * 26.0 / giro + q.y * q.y * 70.0));
}
// florzinha de 5 pétalas (d em alturas da faixa, r = tamanho)
float flor(vec2 d, float r){
  float a = atan(d.y, d.x), l = length(d) / r;
  float borda = 0.62 + 0.38 * abs(cos(a * 2.5));
  return smoothstep(borda, borda - 0.18, l) * (0.65 + 0.35 * smoothstep(0.0, 0.5, l));
}
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y; vec2 p = vec2(u.x * asp, u.y);
  float lado = smoothstep(0.15, 0.95, u.x);
  float pt = (petala(p, 1.6, 1.0, 0.18) + petala(p, 2.6, 6.0, 0.14) * 0.7) * (0.35 + 0.65 * lado);
  float luz = exp(-length((u - vec2(0.92, 0.6)) * vec2(asp, 1.0)) * 1.6) * 0.55;
  // cacho de flores balançando de leve na ponta direita
  float fl = 0.0;
  for (int k = 0; k < 6; k++) {
    float fk = float(k);
    vec2 c = vec2(asp - 0.18 - fk * 0.26 - h(vec3(fk, 3.0, 1.0)) * 0.1, 0.25 + h(vec3(fk, 7.0, 2.0)) * 0.55 + sin(uT * 0.8 + fk) * 0.02);
    fl = max(fl, flor(p - c, 0.16 + 0.08 * h(vec3(fk, 9.0, 4.0))));
  }
  vec3 cor = mix(uC0, uC1, 0.35) * pt + uC2 * luz + mix(uC0, uC1, 0.55) * fl;
  sairEfeito(cor, pt * 0.95 + luz + fl * 0.9);
}`,
  // Holograma: faixas de arco-íris correndo na diagonal, risco de luz e cintilas
  'n-holo': `
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y; vec2 p = vec2(u.x * asp, u.y);
  float diag = p.x * 0.55 + p.y * 0.9 - uT * 0.4;
  vec3 iris = 0.5 + 0.5 * cos(6.283 * (diag * 0.45 + vec3(0.0, 0.33, 0.67)));
  float faixa = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(diag * 3.5), 3.0);
  float lado = smoothstep(0.1, 1.0, u.x);
  float risco = exp(-abs(fract((u.x + u.y * 0.12) * 0.7 - uT * 0.22) - 0.5) * 26.0) * 0.8;
  float glint = pontos(p, 4.0, 2.0, vec2(0.0), 120.0) * 1.3;
  vec3 cor = mix(uC0, iris, 0.8) * faixa * lado + vec3(1.0) * risco * 0.5 + uC2 * glint;
  sairEfeito(cor, faixa * lado * 0.85 + risco * 0.4 + glint);
}`,
  // Brilho (por cima das placas com arte): luz varrendo e estrelinhas de 4 pontas piscando
  'n-brilho': `
void main(){
  vec2 u = cenaUV(); float asp = uRes.x / uRes.y; vec2 p = vec2(u.x * asp, u.y);
  float varre = exp(-abs(fract((u.x + u.y * 0.15) * 0.8 - uT * 0.3) - 0.5) * 22.0) * 0.5;
  vec2 g = p * 2.6, id = floor(g), f = fract(g) - 0.5;
  float r1 = h(vec3(id, 4.0)), r2 = h(vec3(id, 8.0));
  float vida = sin(uT * (1.4 + r2) + r1 * 20.0);
  float cint = step(0.4, r1) * min(estrela4(f - (vec2(r1, r2) - 0.5) * 0.5, 20.0), 1.5) * smoothstep(0.3, 1.0, vida) * smoothstep(0.2, 0.8, u.x);
  vec3 cor = mix(uC0, uC1, u.x) * varre + mix(uC2, vec3(1.0), 0.5) * cint;
  sairEfeito(cor, varre + cint);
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
      for (const n of ['uLado', 'uT', 'uK', 'uC0', 'uC1', 'uC2', 'uTex', 'uArte', 'uRes', 'uK1', 'uK2', 'uK3', 'uAlvo', 'uAlvo2']) u[n] = g.getUniformLocation(p, n);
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
export function desenharShader(tipo: TipoShader, ctx: CanvasRenderingContext2D, t: number, k: number, cores: string[], arte?: ArteShader, kit?: KitShader) {
  const g = iniciar();
  const pr = g && programa(g, tipo);
  if (!g || !pr || !tela) return false;
  const tx = arte ? textura(g, arte.url) : null;
  if (arte && !tx) return true; // a arte ainda está carregando
  const alvo = ctx.canvas;
  // Desenha no tamanho do canvas (até MAX no lado maior); quadrado para as molduras, retângulo para as cenas
  const k0 = Math.min(1, MAX / Math.max(alvo.width, alvo.height, 1));
  const w = Math.max(1, Math.round(alvo.width * k0)), hh = Math.max(1, Math.round(alvo.height * k0));
  const s = w;
  g.viewport(0, 0, w, hh);
  g.useProgram(pr.p);
  g.enableVertexAttribArray(pr.pos);
  g.vertexAttribPointer(pr.pos, 2, g.FLOAT, false, 0, 0);
  g.uniform1f(pr.u.uLado, s);
  g.uniform2f(pr.u.uRes, w, hh);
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
  if (kit) {
    g.uniform4f(pr.u.uK1, kit.energia ?? 0, kit.brilho ?? 0, kit.aura ?? 0, kit.raios ?? 0);
    g.uniform4f(pr.u.uK2, kit.orbitas ?? 0, kit.onda ?? 0, kit.glitch ?? 0, kit.vel ?? 1);
    g.uniform4f(pr.u.uK3, kit.part ? TIPO_PART[kit.part] : 0, kit.partForca ?? 0, kit.cintila ?? 0, 0);
    g.uniform3f(pr.u.uAlvo, ...rgb(kit.alvo));
    g.uniform3f(pr.u.uAlvo2, ...rgb(kit.alvo2 ?? kit.alvo));
  }
  g.clearColor(0, 0, 0, 0);
  g.clear(g.COLOR_BUFFER_BIT);
  g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, alvo.width, alvo.height);
  // O WebGL desenha no canto de baixo do seu canvas (origem embaixo): copia só esse pedaço
  ctx.drawImage(tela, 0, MAX - hh, w, hh, 0, 0, alvo.width, alvo.height);
  return true;
}

/** Mesmo encaixe da AuraMoldura: canvas 3× a foto, centrado nela (o pai é o quadrado da foto).
 *  Fica ATRÁS da arte da moldura (z-0): o efeito sai de trás dela. */
export function AuraShader({ tipo, cores, escala = 1.45, arte, kit }: { tipo: TipoShader; cores?: string[]; escala?: number; arte?: ArteShader; kit?: KitShader }) {
  const chaveKit = kit ? JSON.stringify(kit) : '';
  const ref = useRef<HTMLCanvasElement>(null);
  const chaveCores = (cores ?? CORES_SHADER[tipo]).join(',');
  useEffect(() => {
    const cv = ref.current, ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const lista = chaveCores.split(','), k = escala / 1.45;
    const arteOk = arte && SHADER_NA_ARTE.has(tipo) ? arte : undefined;
    const kitOk: KitShader | undefined = chaveKit ? JSON.parse(chaveKit) : undefined;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Fotos pequenas/médias (cartas da loja): resolução 1x e 30 quadros por segundo, para não pesar
    let leve = false;
    const medir = () => {
      const lado = cv.getBoundingClientRect().width;
      leve = lado < 260;
      cv.width = cv.height = Math.max(1, Math.min(MAX, Math.round(lado * (leve ? 1 : dpr))));
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(cv);
    const inicio = performance.now();
    if (menosMovimento()) {
      // parado: tenta de novo até a arte carregar (e para; antes seguia redesenhando 3×/s para sempre)
      let tentativas = 0;
      const id = window.setInterval(() => {
        desenharShader(tipo, ctx, 2, k, lista, arteOk, kitOk);
        if (!arteOk || texturas.get(arteOk.url) || ++tentativas > 100) window.clearInterval(id);
      }, 300);
      return () => { window.clearInterval(id); ro.disconnect(); };
    }
    let sair: (() => void) | null = null;
    let quadro = 0;
    const passo = (agora: number) => {
      if (leve && quadro++ % 2) return;
      desenharShader(tipo, ctx, (agora - inicio) / 1000, k, lista, arteOk, kitOk);
    };
    // Só anima o que está na tela
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !sair) sair = assinar(passo);
      else if (!e.isIntersecting && sair) { sair(); sair = null; }
    });
    io.observe(cv);
    return () => { sair?.(); io.disconnect(); ro.disconnect(); };
  }, [tipo, chaveCores, escala, arte?.url, arte?.x, arte?.y, arte?.escala, chaveKit]);
  // Efeito que segue a arte vai na frente dela, somando luz (modo "tela"); os outros saem de trás
  const frente = SHADER_NA_ARTE.has(tipo);
  return <canvas ref={ref} aria-hidden className={`pointer-events-none absolute ${frente ? 'z-[2]' : 'z-0'}`}
    style={{ left: '-100%', top: '-100%', width: '300%', height: '300%', mixBlendMode: frente ? 'screen' : undefined }} />;
}

/** Cena em shader que preenche o pai (que precisa ser "relative"): fundo animado dos baús. */
export function CenaShader({ tipo, cores: coresProp, className, parado }: { tipo: TipoCena; cores?: string[]; className?: string; parado?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const chave = (coresProp ?? CORES_SHADER[tipo]).join(',');
  useEffect(() => {
    const cv = ref.current, ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const cores = chave.split(',');
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const medir = () => {
      const r = cv.getBoundingClientRect();
      cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr));
    };
    // parado: um quadro só (e de novo quando muda de tamanho, que apaga o canvas)
    const estatico = parado || menosMovimento();
    medir();
    const ro = new ResizeObserver(() => { medir(); if (estatico) desenharShader(tipo, ctx, 3, 1, cores); });
    ro.observe(cv);
    const inicio = performance.now();
    if (estatico) { desenharShader(tipo, ctx, 3, 1, cores); return () => ro.disconnect(); }
    let sair: (() => void) | null = null;
    const passo = (agora: number) => { desenharShader(tipo, ctx, (agora - inicio) / 1000, 1, cores); };
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !sair) sair = assinar(passo);
      else if (!e.isIntersecting && sair) { sair(); sair = null; }
    });
    io.observe(cv);
    return () => { sair?.(); io.disconnect(); ro.disconnect(); };
  }, [tipo, chave, parado]);
  return <canvas ref={ref} aria-hidden className={`pointer-events-none absolute inset-0 h-full w-full ${className ?? ''}`} />;
}
