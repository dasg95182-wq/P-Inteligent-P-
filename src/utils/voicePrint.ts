import type { VoiceLockStrictness, VoiceProfile } from "../types/pee";

export interface VoiceFingerprint {
  pitchHz: number;
  centroidHz: number;
  zcr: number;
  spectralBands: number[]; // 16-dim normalized vocal formant shape
  voicedFrames: number;
}

export interface VoiceCompareResult {
  score: number;
  threshold: number;
  isMatch: boolean;
  voicedFrames: number;
  pitchHz: number;
}

const BAND_COUNT = 16;
const MIN_FREQ = 85;
const MAX_FREQ = 4200;
const FFT_SIZE = 512;

export function getVoiceLockThreshold(strictness: VoiceLockStrictness = "balanced"): number {
  switch (strictness) {
    case "fast":
      return 0.64;
    case "strict":
      return 0.83;
    case "balanced":
    default:
      return 0.74;
  }
}

function getBandEdges(): number[] {
  const edges: number[] = [];
  const logMin = Math.log(MIN_FREQ);
  const logMax = Math.log(MAX_FREQ);
  for (let i = 0; i <= BAND_COUNT; i++) {
    edges.push(Math.exp(logMin + ((logMax - logMin) * i) / BAND_COUNT));
  }
  return edges;
}

const BAND_EDGES = getBandEdges();

// Precomputed twiddle tables for 512-point real-to-complex radix-2 FFT
const FFT_COS = new Float32Array(FFT_SIZE / 2);
const FFT_SIN = new Float32Array(FFT_SIZE / 2);
const HANN_WIN = new Float32Array(FFT_SIZE);
for (let i = 0; i < FFT_SIZE / 2; i++) {
  const angle = (-2 * Math.PI * i) / FFT_SIZE;
  FFT_COS[i] = Math.cos(angle);
  FFT_SIN[i] = Math.sin(angle);
}
for (let i = 0; i < FFT_SIZE; i++) {
  HANN_WIN[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
}

function computeMagnitudeSpectrum512(samples: Float32Array, offset: number): Float32Array {
  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);

  for (let i = 0; i < FFT_SIZE; i++) {
    re[i] = (samples[offset + i] ?? 0) * HANN_WIN[i];
  }

  // Bit-reversal permutation
  let j = 0;
  for (let i = 0; i < FFT_SIZE; i++) {
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
    }
    let m = FFT_SIZE >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  // Iterative Cooley-Tukey FFT
  for (let size = 2; size <= FFT_SIZE; size <<= 1) {
    const half = size >> 1;
    const step = FFT_SIZE / size;
    for (let i = 0; i < FFT_SIZE; i += size) {
      for (let k = 0; k < half; k++) {
        const idx = k * step;
        const wr = FFT_COS[idx];
        const wi = FFT_SIN[idx];
        const evenIdx = i + k;
        const oddIdx = evenIdx + half;
        const tr = wr * re[oddIdx] - wi * im[oddIdx];
        const ti = wr * im[oddIdx] + wi * re[oddIdx];
        re[oddIdx] = re[evenIdx] - tr;
        im[oddIdx] = im[evenIdx] - ti;
        re[evenIdx] += tr;
        im[evenIdx] += ti;
      }
    }
  }

  const mag = new Float32Array(FFT_SIZE / 2);
  for (let k = 0; k < FFT_SIZE / 2; k++) {
    mag[k] = Math.hypot(re[k], im[k]);
  }
  return mag;
}

function computeRmsAndZcr(samples: Float32Array, offset: number, length: number): {
  rms: number;
  zcr: number;
} {
  let sumSq = 0;
  let crossings = 0;
  let prev = samples[offset] ?? 0;
  for (let i = 0; i < length; i++) {
    const v = samples[offset + i] ?? 0;
    sumSq += v * v;
    if ((v >= 0 && prev < 0) || (v < 0 && prev >= 0)) {
      crossings += 1;
    }
    prev = v;
  }
  return {
    rms: Math.sqrt(sumSq / Math.max(1, length)),
    zcr: crossings / Math.max(1, length - 1),
  };
}

function estimatePitchHz(samples: Float32Array, offset: number, length: number, sampleRate: number): number {
  const minLag = Math.max(4, Math.floor(sampleRate / 340));
  const maxLag = Math.min(length - 8, Math.ceil(sampleRate / 65));
  if (maxLag <= minLag) return 0;

  let energy0 = 0;
  for (let i = 0; i < length - maxLag; i++) {
    const v = samples[offset + i] ?? 0;
    energy0 += v * v;
  }
  if (energy0 <= 1e-6) return 0;

  let bestLag = -1;
  let bestCorr = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let dot = 0;
    let energyLag = 0;
    const limit = length - lag;
    for (let i = 0; i < limit; i++) {
      const a = samples[offset + i] ?? 0;
      const b = samples[offset + i + lag] ?? 0;
      dot += a * b;
      energyLag += b * b;
    }
    const denom = Math.sqrt(energy0 * energyLag);
    if (denom <= 1e-8) continue;
    const corr = dot / denom;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  if (bestLag <= 0 || bestCorr < 0.42) return 0;
  return sampleRate / bestLag;
}

function normalizeSpectralBands(rawBands: number[]): number[] {
  const mean = rawBands.reduce((acc, v) => acc + v, 0) / Math.max(1, rawBands.length);
  const centered = rawBands.map((v) => v - mean);
  const norm = Math.sqrt(centered.reduce((acc, v) => acc + v * v, 0));
  if (norm <= 1e-6) return centered.map(() => 0);
  return centered.map((v) => Number((v / norm).toFixed(5)));
}

export function extractVoiceFingerprintFromPcm(
  pcm: Float32Array,
  sampleRate: number
): VoiceFingerprint | null {
  if (pcm.length < FFT_SIZE) return null;

  const hop = 256;
  const bandSums = new Array<number>(BAND_COUNT).fill(0);
  const pitches: number[] = [];
  let centroidWeighted = 0;
  let centroidEnergy = 0;
  let zcrSum = 0;
  let voicedFrames = 0;

  // Measure adaptive threshold from signal RMS distribution
  let peakRms = 0;
  for (let pos = 0; pos + FFT_SIZE <= pcm.length; pos += hop) {
    const { rms } = computeRmsAndZcr(pcm, pos, FFT_SIZE);
    if (rms > peakRms) peakRms = rms;
  }
  const rmsThreshold = Math.max(0.01, peakRms * 0.16);
  const binHz = sampleRate / FFT_SIZE;

  for (let pos = 0; pos + FFT_SIZE <= pcm.length; pos += hop) {
    const { rms, zcr } = computeRmsAndZcr(pcm, pos, FFT_SIZE);
    if (rms < rmsThreshold) continue;

    const mag = computeMagnitudeSpectrum512(pcm, pos);
    const frameBands = new Array<number>(BAND_COUNT).fill(0);
    const frameCounts = new Array<number>(BAND_COUNT).fill(0);

    let frameCentroidNum = 0;
    let frameCentroidDen = 0;

    for (let k = 1; k < mag.length; k++) {
      const freq = k * binHz;
      if (freq < MIN_FREQ || freq > MAX_FREQ) continue;
      const m = mag[k];
      frameCentroidNum += freq * m;
      frameCentroidDen += m;

      for (let b = 0; b < BAND_COUNT; b++) {
        if (freq >= BAND_EDGES[b] && freq < BAND_EDGES[b + 1]) {
          frameBands[b] += m;
          frameCounts[b] += 1;
          break;
        }
      }
    }

    if (frameCentroidDen <= 1e-5) continue;

    voicedFrames += 1;
    zcrSum += zcr;
    centroidWeighted += frameCentroidNum;
    centroidEnergy += frameCentroidDen;

    for (let b = 0; b < BAND_COUNT; b++) {
      const avgMag = frameCounts[b] > 0 ? frameBands[b] / frameCounts[b] : 0;
      bandSums[b] += Math.log1p(avgMag * 8);
    }

    const pitchWindow = Math.min(1024, pcm.length - pos);
    const f0 = estimatePitchHz(pcm, pos, pitchWindow, sampleRate);
    if (f0 >= 65 && f0 <= 340) {
      pitches.push(f0);
    }
  }

  if (voicedFrames < 3) return null;

  pitches.sort((a, b) => a - b);
  const medianPitch =
    pitches.length > 0 ? pitches[Math.floor(pitches.length / 2)] : 0;

  const avgBands = bandSums.map((s) => s / voicedFrames);
  const spectralBands = normalizeSpectralBands(avgBands);

  return {
    pitchHz: Number(medianPitch.toFixed(2)),
    centroidHz: Number((centroidWeighted / Math.max(1e-6, centroidEnergy)).toFixed(1)),
    zcr: Number((zcrSum / voicedFrames).toFixed(4)),
    spectralBands,
    voicedFrames,
  };
}

export async function extractVoiceFingerprintFromBlob(
  blob: Blob
): Promise<VoiceFingerprint | null> {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;

  const ctx = new Ctx();
  try {
    const arr = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arr);
    const channelData = audioBuffer.getChannelData(0);
    return extractVoiceFingerprintFromPcm(channelData, audioBuffer.sampleRate);
  } catch {
    return null;
  } finally {
    void ctx.close().catch(() => {
      // ignore
    });
  }
}

export function mergeVoiceFingerprints(
  existing: VoiceProfile | null | undefined,
  sample: VoiceFingerprint
): VoiceProfile {
  if (!existing || !Array.isArray(existing.spectralBands) || existing.spectralBands.length !== BAND_COUNT) {
    return {
      pitchHz: sample.pitchHz,
      centroidHz: sample.centroidHz,
      zcr: sample.zcr,
      spectralBands: sample.spectralBands,
      sampleCount: 1,
      enrolledAt: new Date().toISOString(),
    };
  }

  const prevCount = Math.max(1, Math.min(8, existing.sampleCount || 1));
  const total = prevCount + 1;
  const combinedBands = existing.spectralBands.map(
    (v, idx) => (v * prevCount + (sample.spectralBands[idx] ?? 0)) / total
  );

  const pitchHz =
    existing.pitchHz > 0 && sample.pitchHz > 0
      ? (existing.pitchHz * prevCount + sample.pitchHz) / total
      : sample.pitchHz || existing.pitchHz;

  return {
    pitchHz: Number(pitchHz.toFixed(2)),
    centroidHz: Number(((existing.centroidHz * prevCount + sample.centroidHz) / total).toFixed(1)),
    zcr: Number(((existing.zcr * prevCount + sample.zcr) / total).toFixed(4)),
    spectralBands: normalizeSpectralBands(combinedBands),
    sampleCount: total,
    enrolledAt: new Date().toISOString(),
  };
}

export function compareVoiceprints(
  sample: VoiceFingerprint,
  profile: VoiceProfile,
  strictness: VoiceLockStrictness = "balanced"
): VoiceCompareResult {
  const threshold = getVoiceLockThreshold(strictness);
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < BAND_COUNT; i++) {
    const a = sample.spectralBands[i] ?? 0;
    const b = profile.spectralBands[i] ?? 0;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }

  const cosineRaw =
    normA > 1e-6 && normB > 1e-6 ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
  // Map [-0.2 .. 1.0] smoothly into [0 .. 1]
  const spectralScore = Math.max(0, Math.min(1, (cosineRaw + 0.1) / 1.1));

  let pitchScore = 0.72;
  if (sample.pitchHz > 0 && profile.pitchHz > 0) {
    const ratio = Math.log2(sample.pitchHz / profile.pitchHz);
    pitchScore = Math.exp(-(ratio * ratio) / (2 * 0.28 * 0.28));
  }

  let centroidScore = 0.75;
  if (sample.centroidHz > 0 && profile.centroidHz > 0) {
    const ratio = Math.log2(sample.centroidHz / profile.centroidHz);
    centroidScore = Math.exp(-(ratio * ratio) / (2 * 0.48 * 0.48));
  }

  const zcrScore = Math.max(0, 1 - Math.abs(sample.zcr - profile.zcr) * 5.5);

  const score = Math.max(
    0,
    Math.min(
      1,
      0.62 * spectralScore + 0.23 * pitchScore + 0.1 * centroidScore + 0.05 * zcrScore
    )
  );

  return {
    score: Number(score.toFixed(3)),
    threshold,
    isMatch: score >= threshold,
    voicedFrames: sample.voicedFrames,
    pitchHz: sample.pitchHz,
  };
}

export async function recordVoiceSampleForEnrollment(
  durationMs = 3000,
  onProgress?: (pct: number, level: number) => void
): Promise<VoiceFingerprint> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone access is not available in this browser.");
  }
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) {
    throw new Error("Web Audio API is not supported in this browser.");
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
    },
  });

  const ctx = new Ctx();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);

  const chunks: Float32Array[] = [];
  const tempBuf = new Float32Array(analyser.fftSize);
  const startTime = performance.now();

  return await new Promise<VoiceFingerprint>((resolve, reject) => {
    const timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(tempBuf);
      chunks.push(new Float32Array(tempBuf));

      let sumSq = 0;
      for (let i = 0; i < tempBuf.length; i++) {
        sumSq += tempBuf[i] * tempBuf[i];
      }
      const rms = Math.sqrt(sumSq / tempBuf.length);
      const elapsed = performance.now() - startTime;
      const pct = Math.min(100, Math.round((elapsed / durationMs) * 100));
      onProgress?.(pct, Math.min(1, rms * 10));

      if (elapsed >= durationMs) {
        window.clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        const sr = ctx.sampleRate;
        void ctx.close().catch(() => {
          // ignore
        });

        const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
        const merged = new Float32Array(totalLen);
        let offset = 0;
        for (const c of chunks) {
          merged.set(c, offset);
          offset += c.length;
        }
        const fp = extractVoiceFingerprintFromPcm(merged, sr);
        if (!fp || fp.voicedFrames < 5) {
          reject(new Error("Awaz saaf nahi sunai di. Thoda zor se aur kareeb bolkar try karein."));
          return;
        }
        resolve(fp);
      }
    }, 32);
  });
}

export interface LiveAcousticMonitor {
  evaluateRecent: (
    profile: VoiceProfile,
    strictness?: VoiceLockStrictness
  ) => VoiceCompareResult | null;
  stop: () => void;
}

export async function startLiveAcousticMonitor(): Promise<LiveAcousticMonitor | null> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return null;
  }
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
      },
    });
    const ctx = new Ctx();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);

    const ringBuffers: Float32Array[] = [];
    const maxChunks = 110; // ~3.5s rolling window
    const temp = new Float32Array(analyser.fftSize);
    let stopped = false;

    const timer = window.setInterval(() => {
      if (stopped) return;
      analyser.getFloatTimeDomainData(temp);
      ringBuffers.push(new Float32Array(temp));
      if (ringBuffers.length > maxChunks) {
        ringBuffers.shift();
      }
    }, 32);

    return {
      evaluateRecent(profile: VoiceProfile, strictness: VoiceLockStrictness = "balanced") {
        if (ringBuffers.length < 4) return null;
        // Use last ~2.6s (80 chunks)
        const slice = ringBuffers.slice(-80);
        const totalLen = slice.reduce((acc, c) => acc + c.length, 0);
        const merged = new Float32Array(totalLen);
        let offset = 0;
        for (const c of slice) {
          merged.set(c, offset);
          offset += c.length;
        }
        const fp = extractVoiceFingerprintFromPcm(merged, ctx.sampleRate);
        if (!fp) return null;
        return compareVoiceprints(fp, profile, strictness);
      },
      stop() {
        if (stopped) return;
        stopped = true;
        window.clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close().catch(() => {
          // ignore
        });
      },
    };
  } catch {
    return null;
  }
}
