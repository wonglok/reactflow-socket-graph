/**
 * Three-note "ding ding ding" for a finished graph run. The clip lives at
 * /audio/all-done.mp3; if it has not decoded yet, the same three bells are
 * synthesized with Web Audio as a fallback.
 *
 * Call `primeCompletionSound()` synchronously from a click handler (Start /
 * Run) so the browser unlocks audio, then `playDoneSound()` when the run
 * reaches the end node.
 */

let context: AudioContext | null = null;
let doneDing: AudioBuffer | null = null;
let doneDingLoading: Promise<void> | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;

  const Constructor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Constructor) return null;

  if (!context) {
    try {
      context = new Constructor();
    } catch {
      return null;
    }
  }
  return context;
}

/** Unlock/resume audio while a user gesture is still in scope. */
export function primeCompletionSound(): void {
  const audio = getAudioContext();
  if (audio?.state === "suspended") {
    void audio.resume();
  }
}

/** Decode the ding clip while the graph runs. */
export function prepareDoneSound(): void {
  if (doneDing || doneDingLoading) return;
  const audio = getAudioContext();
  if (!audio) return;

  doneDingLoading = fetch("/audio/all-done.mp3")
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.arrayBuffer();
    })
    .then((buffer) => audio.decodeAudioData(buffer))
    .then((decoded) => {
      doneDing = decoded;
    })
    .catch(() => {
      // playDoneSound() falls back to synthesized bells.
    })
    .finally(() => {
      doneDingLoading = null;
    });
}

function playSynthesizedDings(audio: AudioContext): void {
  const notes = [880, 1108.73, 1318.51];
  const startAt = audio.currentTime + 0.03;

  notes.forEach((frequency, index) => {
    const at = startAt + index * 0.18;

    // A sine fundamental plus a quieter octave gives the chime a bell timbre.
    const partials = [
      { ratio: 1, volume: 0.22, decay: 0.85 },
      { ratio: 2.01, volume: 0.06, decay: 0.4 },
    ];

    for (const partial of partials) {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();

      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency * partial.ratio, at);

      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(partial.volume, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        at + partial.decay
      );

      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(at);
      oscillator.stop(at + partial.decay + 0.05);
    }
  });
}

/** Play the ding ding ding clip (or synthesize it if not ready). */
export function playDoneSound(): void {
  const audio = getAudioContext();
  if (!audio) return;

  if (audio.state === "suspended") {
    void audio.resume();
  }

  if (doneDing) {
    const source = audio.createBufferSource();
    source.buffer = doneDing;
    source.connect(audio.destination);
    source.start();
    return;
  }

  playSynthesizedDings(audio);
}
