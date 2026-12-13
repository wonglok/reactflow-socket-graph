/**
 * Three-note "ding ding ding" for a finished graph run. Synthesised with the
 * Web Audio API so there is no asset to download.
 *
 * Call `primeCompletionSound()` synchronously from a click handler (Start /
 * Run) so the browser unlocks audio, then `playCompletionSound()` when the run
 * reaches the end node.
 */

let context: AudioContext | null = null;
let doneVoice: AudioBuffer | null = null;
let doneVoiceLoading: Promise<void> | null = null;

/** Decode the edge-tts "all done" clip while the graph runs. */
export function prepareDoneAnnouncement(): void {
  if (doneVoice || doneVoiceLoading) return;
  const audio = getAudioContext();
  if (!audio) return;

  doneVoiceLoading = fetch("/audio/all-done.mp3")
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.arrayBuffer();
    })
    .then((buffer) => audio.decodeAudioData(buffer))
    .then((decoded) => {
      doneVoice = decoded;
    })
    .catch(() => {
      // The chime still plays if the voice clip cannot be decoded.
    })
    .finally(() => {
      doneVoiceLoading = null;
    });
}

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

/** Speak "All done. Your graph is complete." via the edge-tts clip. */
export function playDoneAnnouncement(): void {
  const audio = getAudioContext();
  if (audio && doneVoice) {
    const source = audio.createBufferSource();
    source.buffer = doneVoice;
    source.connect(audio.destination);
    source.start();
    return;
  }

  // Fallback while the clip is still loading or Web Audio is unavailable.
  try {
    const element = new Audio("/audio/all-done.mp3");
    void element.play().catch(() => undefined);
  } catch {
    // Autoplay blocked; the chime already announced completion.
  }
}

/** Play a bright three-note bell (A5, C#6, E6). */
export function playCompletionSound(): void {
  const audio = getAudioContext();
  if (!audio) return;

  if (audio.state === "suspended") {
    void audio.resume();
  }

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
