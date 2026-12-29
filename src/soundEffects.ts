let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioContext) {
    sharedAudioContext = new AudioCtx();
  }
  return sharedAudioContext;
}

/**
 * Call synchronously inside a user click gesture (e.g. Submit Ballot click)
 * so browsers allow playback after an async Firestore write finishes.
 */
export function unlockVoteSound(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore audio errors on restricted environments
  }
}

/**
 * Plays a LOUD, crystal-clear, ceremonial ~2.1-second confirmation chime + harmonic bell
 * using a DynamicsCompressorNode so it projects strongly on laptops and phones without clipping.
 */
export function playVoteSuccessSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    // Compressor lets us boost overall volume cleanly without harsh distortion
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, now);
    compressor.knee.setValueAtTime(12, now);
    compressor.ratio.setValueAtTime(6, now);
    compressor.attack.setValueAtTime(0.005, now);
    compressor.release.setValueAtTime(0.18, now);
    compressor.connect(ctx.destination);

    // Gentle high-presence EQ boost around 1.8kHz where laptop/phone speakers are loudest
    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.setValueAtTime(1850, now);
    presence.Q.setValueAtTime(1.2, now);
    presence.gain.setValueAtTime(5.5, now);
    presence.connect(compressor);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.9, now);
    masterGain.gain.setValueAtTime(0.9, now + 1.55);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.15);
    masterGain.connect(presence);

    const triggerNote = (
      freq: number,
      startOffset: number,
      duration: number,
      peakGain: number,
      type: OscillatorType = 'sine',
      detuneCents = 0
    ) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      if (detuneCents !== 0) {
        osc.detune.setValueAtTime(detuneCents, now + startOffset);
      }

      env.gain.setValueAtTime(0.0001, now + startOffset);
      env.gain.linearRampToValueAtTime(peakGain, now + startOffset + 0.015);
      env.gain.exponentialRampToValueAtTime(peakGain * 0.55, now + startOffset + duration * 0.25);
      env.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

      osc.connect(env);
      env.connect(masterGain);

      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.05);
    };

    // Phase 1 (0.0s – 0.42s): Bold unmistakable rising confirmation arpeggio (D Major 9)
    triggerNote(587.33, 0.0, 0.65, 0.62, 'triangle');   // D5 (punchy triangle)
    triggerNote(587.33, 0.0, 0.65, 0.55, 'sine');
    triggerNote(739.99, 0.10, 0.72, 0.64, 'triangle');  // F#5
    triggerNote(880.0, 0.20, 0.90, 0.72, 'triangle');   // A5
    triggerNote(1174.66, 0.32, 1.80, 0.85, 'sine');     // D6 (main resonant bell)
    triggerNote(1174.66, 0.32, 1.25, 0.45, 'triangle'); // D6 crisp harmonic body

    // Phase 2 (0.32s – 2.1s): Rich loud sustained chord tail
    triggerNote(293.66, 0.32, 1.75, 0.42, 'triangle');  // D4 bass fullness
    triggerNote(587.33, 0.34, 1.70, 0.40, 'sine', -4);  // D5 wide chorus left
    triggerNote(587.33, 0.34, 1.70, 0.40, 'sine', 4);   // D5 wide chorus right
    triggerNote(739.99, 0.38, 1.65, 0.36, 'sine');      // F#5 bright major third
    triggerNote(880.0, 0.42, 1.62, 0.42, 'sine');       // A5 strong fifth
    triggerNote(1479.98, 0.48, 1.56, 0.30, 'sine');     // F#6 bell shimmer
    triggerNote(1174.66, 0.90, 1.20, 0.34, 'triangle'); // D6 second echo pulse
    triggerNote(2349.32, 0.32, 0.85, 0.18, 'sine');     // D7 sparkle attack
  } catch {
    // Gracefully fail if browser blocks audio
  }
}

/**
 * Audible crisp tone when admin unlocks the booth for the next voter.
 */
export function playUnlockSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(987.77, now + 0.08);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.45, now + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  } catch {
    // Ignore audio errors
  }
}

/**
 * Audible low error tone when an incorrect 4-digit PIN is entered.
 */
export function playErrorSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, now);
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.linearRampToValueAtTime(145, now + 0.22);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.32, now + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    osc.connect(filter);
    filter.connect(env);
    env.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  } catch {
    // Ignore audio errors
  }
}
