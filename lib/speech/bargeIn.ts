/**
 * Barge-in: while Nyayam is speaking, keep an ear open. When the person starts talking, call
 * `onVoice` once so Nyayam can stop and listen. Echo cancellation is on; the first half-second of
 * playback sets the level of the room plus Nyayam's own voice, and only clear speech above it,
 * held for 0.3 s, counts. Returns a function that stops listening. Does nothing where the
 * browser cannot.
 */
const CALIBRATE_MS = 500;
const HOLD_MS = 300;
const MIN_RMS = 0.03;
const TICK_MS = 50;

export async function startBargeIn(onVoice: () => void): Promise<() => void> {
  if (
    typeof navigator === "undefined" ||
    typeof navigator.mediaDevices?.getUserMedia !== "function" ||
    typeof AudioContext === "undefined"
  ) {
    return () => undefined;
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch {
    return () => undefined;
  }
  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const frame = new Float32Array(analyser.fftSize);
  const started = Date.now();
  let floor = 0;
  let loudSince = 0;
  let fired = false;

  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(frame);
    let sum = 0;
    for (const v of frame) sum += v * v;
    const rms = Math.sqrt(sum / frame.length);
    const now = Date.now();
    if (now - started < CALIBRATE_MS) {
      floor = Math.max(floor, rms);
      return;
    }
    if (rms > Math.max(MIN_RMS, floor * 3)) {
      if (loudSince === 0) loudSince = now;
      if (!fired && now - loudSince >= HOLD_MS) {
        fired = true;
        onVoice();
      }
    } else {
      loudSince = 0;
    }
  }, TICK_MS);

  return () => {
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => undefined);
  };
}
