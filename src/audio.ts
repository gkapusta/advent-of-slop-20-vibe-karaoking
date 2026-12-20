// Sound that runs in the page: a dropped file with the voice turned down, and the microphone with echo.
import type { Deck } from './deck';

let ctx: AudioContext | undefined;
function audio(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function rms(a: AnalyserNode, buf: Float32Array<ArrayBuffer>): number {
  a.getFloatTimeDomainData(buf);
  let sum = 0;
  for (const v of buf) sum += v * v;
  return Math.sqrt(sum / buf.length);
}

export interface FileDeck extends Deck {
  kind: 'file';
  /** 1 is the recording as it is. 0 takes out what is the same in the left and the right channel, where the lead voice usually sits. */
  guide(level: number): void;
  /** Loudness now, 0 to 1 or so. */
  level(): number;
  /** How much of the sound differs between left and right, measured while it plays. Near 0 for a mono recording. */
  width(): number;
  picture(): boolean;
}

export function fileDeck(box: HTMLElement, file: Blob, on: { end(): void; error(): void }): FileDeck {
  const ac = audio();
  const el = document.createElement('video');
  el.playsInline = true;
  el.src = URL.createObjectURL(file);
  el.addEventListener('ended', on.end);
  el.addEventListener('error', on.error);
  el.addEventListener('loadedmetadata', () => el.classList.toggle('sound-only', el.videoWidth === 0));
  el.classList.add('sound-only');
  box.replaceChildren(el);

  const src = ac.createMediaElementSource(el);
  // A mono file becomes two equal channels, so it is treated like any other centred sound.
  const stereo = new GainNode(ac, { channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
  const split = ac.createChannelSplitter(2);
  const left = new GainNode(ac, { gain: 1 });
  const right = new GainNode(ac, { gain: -1 });
  const side = new GainNode(ac, { gain: 1 });
  const mid = new GainNode(ac, { channelCount: 1, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
  // Bass and kick are centred too. They come back from below the range of a voice.
  const bass = new BiquadFilterNode(ac, { type: 'lowpass', frequency: 170, Q: 0.7 });
  const bassUp = new GainNode(ac, { gain: 1.2 });
  const cut = new GainNode(ac, { gain: 1 });
  const dry = new GainNode(ac, { gain: 0 });
  const out = new GainNode(ac, { gain: 1 });
  src.connect(stereo);
  stereo.connect(split);
  split.connect(left, 0);
  split.connect(right, 1);
  left.connect(side);
  right.connect(side);
  stereo.connect(mid);
  mid.connect(bass).connect(bassUp).connect(cut);
  side.connect(cut);
  cut.connect(out);
  stereo.connect(dry).connect(out);
  out.connect(ac.destination);

  const meter = new AnalyserNode(ac, { fftSize: 1024 });
  const sideMeter = new AnalyserNode(ac, { fftSize: 1024 });
  const midMeter = new AnalyserNode(ac, { fftSize: 1024 });
  out.connect(meter);
  side.connect(sideMeter);
  mid.connect(midMeter);
  const buf = new Float32Array(1024);
  let sideSum = 0;
  let midSum = 0;

  void el.play().catch(() => undefined);
  return {
    kind: 'file',
    time: () => el.currentTime,
    duration: () => (Number.isFinite(el.duration) ? el.duration : 0),
    playing: () => !el.paused && !el.ended,
    play: () => void el.play(),
    pause: () => el.pause(),
    stop() {
      el.pause();
      out.disconnect();
      src.disconnect();
      URL.revokeObjectURL(el.src);
      el.removeAttribute('src');
      box.replaceChildren();
    },
    guide(level) {
      dry.gain.setTargetAtTime(level, ac.currentTime, 0.03);
      cut.gain.setTargetAtTime(1 - level, ac.currentTime, 0.03);
    },
    level: () => rms(meter, buf),
    width() {
      if (!el.paused) {
        sideSum += rms(sideMeter, buf);
        midSum += rms(midMeter, buf);
      }
      return midSum > 0.5 ? sideSum / midSum : 1;
    },
    picture: () => el.videoWidth > 0,
  };
}

export interface Mic {
  /** Loudness now. */
  level(): number;
  stop(): void;
}

/** The microphone, through to the speakers with the echo of a karaoke room. */
export async function openMic(): Promise<Mic> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const ac = audio();
  const src = ac.createMediaStreamSource(stream);
  const meter = new AnalyserNode(ac, { fftSize: 1024 });
  const low = new BiquadFilterNode(ac, { type: 'highpass', frequency: 120 });
  const voice = new GainNode(ac, { gain: 0.9 });
  const delay = new DelayNode(ac, { delayTime: 0.19, maxDelayTime: 1 });
  const back = new GainNode(ac, { gain: 0.38 });
  const soft = new BiquadFilterNode(ac, { type: 'lowpass', frequency: 3600 });
  const wet = new GainNode(ac, { gain: 0.5 });
  src.connect(meter);
  src.connect(low).connect(voice).connect(ac.destination);
  voice.connect(delay).connect(soft).connect(back).connect(delay);
  soft.connect(wet).connect(ac.destination);
  const buf = new Float32Array(1024);
  return {
    level: () => rms(meter, buf),
    stop() {
      for (const t of stream.getTracks()) t.stop();
      src.disconnect();
      voice.disconnect();
      wet.disconnect();
      back.disconnect();
    },
  };
}
