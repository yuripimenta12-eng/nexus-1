// Sons de interface da chamada — sintetizados via WebAudio (sem assets).
// Curtos e discretos, no estilo Discord: entrar/sair da call e início/fim
// de transmissão de tela.

let ctx: AudioContext | null = null;

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

// Toca uma nota com envelope suave (sem estalos)
function tone(
  freq: number,
  startIn: number,   // segundos a partir de agora
  dur: number,
  type: OscillatorType = 'sine',
  peak = 0.14,
) {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + startIn;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

// Saída com um eco curto e leve (dá "ar" aos sons de entrar/sair da call)
let echoBus: GainNode | null = null;
function echo(): AudioNode | null {
  const c = ac();
  if (!c) return null;
  if (!echoBus) {
    echoBus = c.createGain();
    echoBus.gain.value = 0.9;
    const delay = c.createDelay(1);
    delay.delayTime.value = 0.13;
    const feedback = c.createGain();
    feedback.gain.value = 0.22;
    const wet = c.createGain();
    wet.gain.value = 0.25;
    echoBus.connect(c.destination);
    echoBus.connect(delay);
    delay.connect(feedback).connect(delay);
    delay.connect(wet).connect(c.destination);
  }
  return echoBus;
}

// Nota com desafinação leve e filtro passa-baixa, saindo pelo eco
function softTone(freq: number, startIn: number, dur: number, type: OscillatorType, peak: number, detune: number, lowpass: number) {
  const c = ac();
  const out = echo();
  if (!c || !out) return;
  const t0 = c.currentTime + startIn;
  const osc = c.createOscillator();
  const filter = c.createBiquadFilter();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  osc.detune.value = detune;
  filter.type = 'lowpass';
  filter.frequency.value = lowpass;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(filter).connect(gain).connect(out);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

// "Sopro": ruído filtrado com a frequência deslizando de f1 para f2
function swoosh(startIn: number, dur: number, f1: number, f2: number, peak: number) {
  const c = ac();
  const out = echo();
  if (!c || !out) return;
  const t0 = c.currentTime + startIn;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 6;
  band.frequency.setValueAtTime(f1, t0);
  band.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + dur * 0.4);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(band).connect(gain).connect(out);
  src.start(t0);
  src.stop(t0 + dur);
}

/** Alguém entrou na chamada (inclusive você) — "Neon": acorde gamer suave subindo (Mi, Sol#, Si) */
export function playCallJoin() {
  [659.25, 830.61, 987.77].forEach((f, i) => softTone(f, i * 0.05, 0.38, 'triangle', 0.08, 6, 3200));
}

/** Alguém saiu da chamada — "Portal": nota curta e um sopro que some descendo */
export function playCallLeave() {
  const c = ac();
  const out = echo();
  if (!c || !out) return;
  const t0 = c.currentTime;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(880, t0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(0.08, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
  osc.connect(gain).connect(out);
  osc.start(t0);
  osc.stop(t0 + 0.25);
  swoosh(0.06, 0.34, 3200, 350, 0.28);
}

/** Uma transmissão de tela COMEÇOU — arpejo brilhante de 3 notas */
export function playLiveStart() {
  tone(523.25, 0, 0.13, 'triangle', 0.12);   // C5
  tone(659.25, 0.09, 0.13, 'triangle', 0.12); // E5
  tone(783.99, 0.18, 0.26, 'triangle', 0.13); // G5
}

/** Uma transmissão de tela TERMINOU — descida suave */
export function playLiveEnd() {
  tone(783.99, 0, 0.13, 'triangle', 0.11);   // G5
  tone(523.25, 0.1, 0.28, 'triangle', 0.11); // C5
}

// Sons de entrada gravados (arquivo em public/sons) em vez de sintetizados
const SONS_ARQUIVO: Record<string, string> = { 's-arthur': '/sons/s-arthur.mp3', 's-lider-robo': '/sons/s-lider-robo.mp3', 's-pegue-o-gato': '/sons/s-pegue-o-gato.mp3', 's-sirene': '/sons/s-sirene.mp3', 's-sinta-a-dor': '/sons/s-sinta-a-dor.mp3', 's-cantoria-carro': '/sons/s-cantoria-carro.mp3' };

/** Sons de entrada da loja Nex: tocam para a sala quando a pessoa entra na call. */
export function playSomEntrada(id: string | null | undefined): boolean {
  if (id && SONS_ARQUIVO[id]) {
    const a = new Audio(SONS_ARQUIVO[id]);
    a.volume = 0.7;
    a.play().catch(() => {});
    return true;
  }
  switch (id) {
    case 's-moeda': // moedinha de fliperama
      tone(987.77, 0, 0.08, 'square', 0.07); tone(1318.5, 0.08, 0.3, 'square', 0.07); return true;
    case 's-sino':
      [1567.98, 2093].forEach((f, i) => softTone(f, i * 0.12, 0.9, 'sine', 0.1, 0, 6000)); return true;
    case 's-laser': {
      const c = ac(); if (!c) return false;
      const t0 = c.currentTime, o = c.createOscillator(), g = c.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(1800, t0); o.frequency.exponentialRampToValueAtTime(180, t0 + 0.35);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.08, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.38);
      o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + 0.42); return true;
    }
    case 's-arcade': // "power-up" subindo
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, i * 0.06, 0.09, 'square', 0.06)); return true;
    case 's-tambor':
      for (let i = 0; i < 10; i++) swoosh(i * 0.06, 0.07, 180, 120, 0.25);
      tone(98, 0.62, 0.4, 'triangle', 0.18); swoosh(0.62, 0.5, 6000, 3000, 0.18); return true;
    case 's-raio':
      swoosh(0, 0.12, 8000, 2000, 0.35); swoosh(0.1, 0.9, 400, 60, 0.4); tone(55, 0.12, 0.8, 'sawtooth', 0.06); return true;
    case 's-buzina': // fom-fom
      tone(392, 0, 0.18, 'sawtooth', 0.09); tone(392, 0.24, 0.32, 'sawtooth', 0.09); tone(311, 0.24, 0.32, 'sawtooth', 0.05); return true;
    case 's-dragao': // rugido grave subindo e descendo
      swoosh(0, 1.1, 300, 90, 0.5); tone(70, 0, 1.0, 'sawtooth', 0.09); tone(105, 0.1, 0.8, 'square', 0.04); return true;
    case 's-fanfarra':
      [[523.25, 0], [523.25, 0.12], [523.25, 0.24], [659.25, 0.36], [783.99, 0.56]].forEach(([f, t], i) =>
        softTone(f, t, i === 4 ? 0.7 : 0.14, 'sawtooth', 0.07, 4, 2600)); return true;
    default:
      return false;
  }
}

// "Chacoalhada": zumbido grave + ruído batendo rápido, como uma janela tremendo
function chacoalhar(startIn: number, dur: number, peak: number) {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + startIn;
  const saida = c.createGain();
  saida.gain.setValueAtTime(0.0001, t0);
  saida.gain.exponentialRampToValueAtTime(peak, t0 + 0.03);
  saida.gain.setValueAtTime(peak, t0 + dur * 0.6);
  saida.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  saida.connect(c.destination);

  // Tremida: o volume liga e desliga ~26 vezes por segundo
  const tremida = c.createGain();
  tremida.gain.value = 0.5;
  const lfo = c.createOscillator();
  lfo.type = 'square';
  lfo.frequency.setValueAtTime(26, t0);
  lfo.frequency.linearRampToValueAtTime(18, t0 + dur); // vai perdendo força
  const lfoGanho = c.createGain();
  lfoGanho.gain.value = 0.5;
  lfo.connect(lfoGanho).connect(tremida.gain);
  tremida.connect(saida);

  // Zumbido grave (duas notas desafinadas)
  const grave = c.createBiquadFilter();
  grave.type = 'lowpass';
  grave.frequency.value = 900;
  grave.connect(tremida);
  for (const f of [92, 139]) {
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f, t0);
    o.frequency.linearRampToValueAtTime(f * 0.92, t0 + dur);
    o.connect(grave);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  // Chocalho: ruído na faixa média
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.6;
  const ruido = c.createBufferSource();
  ruido.buffer = buf;
  const banda = c.createBiquadFilter();
  banda.type = 'bandpass';
  banda.frequency.value = 2400;
  banda.Q.value = 1.2;
  ruido.connect(banda).connect(tremida);

  lfo.start(t0); lfo.stop(t0 + dur + 0.05);
  ruido.start(t0); ruido.stop(t0 + dur);
}

// "Alarme": nota quadrada pulando entre dois tons bem rápido (estridente de propósito)
function alarme(startIn: number, dur: number, f1: number, f2: number, porSegundo: number, peak: number) {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + startIn;
  const o = c.createOscillator();
  o.type = 'square';
  const passo = 1 / porSegundo;
  for (let t = 0, i = 0; t < dur; t += passo, i++) o.frequency.setValueAtTime(i % 2 ? f2 : f1, t0 + t);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
  g.gain.setValueAtTime(peak, t0 + dur - 0.06);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

/** Alguém PISCOU para você na call: alto e chato de propósito, é para chamar atenção.
 *  Dois "BRRRIM" de alarme com a tela chacoalhando por baixo (~1 s). */
export function playPiscada() {
  alarme(0, 0.32, 1046.5, 1568.0, 22, 0.22);     // C6 ↔ G6
  alarme(0.4, 0.42, 1174.7, 1760.0, 22, 0.24);   // D6 ↔ A6, um pouco mais alto
  chacoalhar(0, 0.9, 0.5);
  tone(2637.0, 0.82, 0.16, 'square', 0.12);      // E7: "tlim" final
}

/** Alguém MENCIONOU você (@nome) — dois toques altos e rápidos */
export function playMention() {
  tone(880.0, 0, 0.09, 'sine', 0.16);    // A5
  tone(1174.7, 0.1, 0.16, 'sine', 0.16); // D6
}

// ── Roleta do Nex ───────────────────────────────────────────────
let ultimoTique = 0;
/** "Tic" seco de cada fatia que passa pelo ponteiro (no máximo ~22 por segundo) */
export function playRoletaTique() {
  const agora = performance.now();
  if (agora - ultimoTique < 45) return;
  ultimoTique = agora;
  tone(1900, 0, 0.035, 'triangle', 0.05);
}

/** A roleta parou: arpejo de vitória (com um brilho a mais no prêmio raro) */
export function playRoletaVitoria(raro = false) {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.08, 0.24, 'triangle', 0.11));
  if (raro) [1318.5, 1568.0, 2093.0].forEach((f, i) => tone(f, 0.36 + i * 0.09, 0.32, 'sine', 0.11));
}
