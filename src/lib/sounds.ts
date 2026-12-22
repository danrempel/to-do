import { themeSounds } from './theme';

export type MenuSound = 'check' | 'uncheck';

// Web Audio rather than <audio>: it starts without the delay Android adds to media elements,
// and the decoded clips are tiny. The clips belong to the theme (THEMES in theme.ts).
let ctx: AudioContext | null = null;
const clips = new Map<string, Promise<AudioBuffer | null>>();

function context(): AudioContext | null {
  if (!ctx && typeof AudioContext === 'function') ctx = new AudioContext();
  return ctx;
}

function clip(url: string): Promise<AudioBuffer | null> {
  let c = clips.get(url);
  if (!c) {
    const ac = context();
    c = ac
      ? fetch(url)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
          .then((b) => ac.decodeAudioData(b))
          .catch(() => {
            clips.delete(url); // try again next time, e.g. once back online
            return null;
          })
      : Promise.resolve(null);
    clips.set(url, c);
  }
  return c;
}

/** Fetch and decode the current theme's clips ahead of the first tap, so it isn't silent or late. */
export function warmSounds() {
  const sounds = themeSounds();
  if (!sounds) return;
  void clip(sounds.check);
  void clip(sounds.uncheck);
}

/** Play one of the current theme's sounds, if it has them and they're on. Never throws. */
export function playSound(name: MenuSound) {
  const url = themeSounds()?.[name];
  if (!url) return;
  try {
    const ac = context();
    if (!ac) return;
    // browsers start the context suspended until a tap; this runs inside one
    if (ac.state === 'suspended') void ac.resume();
    void clip(url).then((buf) => {
      if (!buf) return;
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.connect(ac.destination);
      src.start();
    });
  } catch {
    // no audio on this device: the sound is only decoration
  }
}
