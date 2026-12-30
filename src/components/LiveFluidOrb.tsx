import { useEffect, useRef, type RefObject } from "react";
import type { EdgeVisualizerState } from "./EdgeRgbVisualizer";

export type LiveOrbState = "idle" | "listening" | "thinking" | "speaking" | "stopped";

interface LiveFluidOrbProps {
  orbState: LiveOrbState;
  energyRef: RefObject<EdgeVisualizerState>;
  aiAnalyserRef?: RefObject<AnalyserNode | null>;
  className?: string;
}

const VERTEX_SHADER_SOURCE = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

// Strictly Cyan, Sky Blue, Royal Blue, and ice-white fluid sphere shader (ZERO purple, ZERO external glow)
const FRAGMENT_SHADER_SOURCE = `
precision highp float;

varying vec2 v_uv;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_phase;
uniform float u_thinkAngle;
uniform float u_wavePhase;
uniform float u_audioLevel;
uniform vec4 u_bands;
uniform float u_wIdle;
uniform float u_wListen;
uniform float u_wThink;
uniform float u_wSpeak;

vec2 hash22(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);

  float a = dot(hash22(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
  float b = dot(hash22(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(hash22(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(hash22(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));

  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 0.5 + 0.5;
}

float fbm(vec2 p) {
  float val = 0.0;
  float amp = 0.52;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    val += amp * valueNoise(p);
    p = rot * p * 2.03 + vec2(1.7, -1.2);
    amp *= 0.48;
  }
  return val;
}

vec2 rotate2d(vec2 p, float a) {
  float s = sin(a);
  float c = cos(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

// Smooth metaball-like density lobe
float metaLobe(vec2 p, vec2 center, float radius) {
  vec2 d = p - center;
  float dist2 = dot(d, d);
  return exp(-dist2 / max(0.02, radius * radius));
}

void main() {
  vec2 p = v_uv * 2.0 - 1.0;
  float aspect = u_resolution.x / max(1.0, u_resolution.y);
  if (aspect > 1.0) {
    p.x *= aspect;
  } else {
    p.y /= aspect;
  }

  float energy = clamp(u_audioLevel, 0.0, 1.0);
  float bLow = clamp(u_bands.x, 0.0, 1.0);
  float bMid = clamp(u_bands.y, 0.0, 1.0);
  float bHigh = clamp(u_bands.z, 0.0, 1.0);
  float bAir = clamp(u_bands.w, 0.0, 1.0);

  // Subtle breathing + real-time voice-reactive orb radius (perfect circle, zero external glow)
  float idleBreath = 0.014 * sin(u_time * 1.15);
  float thinkBreath = 0.010 * sin(u_time * 2.2) - 0.012;
  float listenScale = energy * 0.068 + bLow * 0.018;
  float speakScale = energy * 0.088 + bLow * 0.024 + bMid * 0.012;

  float baseRadius = 0.855;
  float radius = baseRadius
    + u_wIdle * idleBreath
    + u_wThink * thinkBreath
    + u_wListen * (0.008 * sin(u_time * 1.7) + listenScale)
    + u_wSpeak * (0.008 * sin(u_time * 2.6) + speakScale);

  // Anti-aliased perfectly round circular mask with zero external halo/glow
  float dist = length(p);
  float aa = max(2.2 / max(1.0, min(u_resolution.x, u_resolution.y)), 0.004);
  float circleMask = 1.0 - smoothstep(radius - aa, radius + aa, dist);
  if (circleMask <= 0.001) {
    gl_FragColor = vec4(1.0, 1.0, 1.0, 0.0);
    return;
  }

  // Normalized sphere coords (-1..1 inside orb) + spherical curvature depth
  vec2 sp = p / max(0.001, radius);
  float r2 = clamp(dot(sp, sp), 0.0, 1.0);
  float z = sqrt(max(0.0, 1.0 - r2));

  // Project coordinates softly onto a curved liquid sphere surface
  vec2 sphereUv = sp / (0.62 + 0.58 * z);

  // Smooth rotational swirl during Thinking state (+ gentle drift in all states)
  float swirlStrength = u_wThink * (0.95 - 0.45 * r2) + u_wListen * 0.14 * energy + u_wSpeak * 0.16 * energy;
  vec2 flowP = rotate2d(sphereUv, u_thinkAngle + swirlStrength * 0.55);

  // Fluid organic wave distortion strength driven by state + live audio
  float warpAmp = 0.24
    + u_wListen * (0.14 + 0.42 * energy + 0.14 * bMid)
    + u_wThink * 0.34
    + u_wSpeak * (0.20 + 0.58 * energy + 0.18 * bHigh);

  // Domain-warped fluid velocity fields
  float t = u_phase;
  float wp = u_wavePhase;

  vec2 q = vec2(
    fbm(flowP * 1.35 + vec2(t * 0.32, -t * 0.21)),
    fbm(flowP * 1.35 + vec2(-t * 0.24 + 4.3, t * 0.29 + 1.7))
  );

  // Audio-reactive billowing wave displacement
  float waveDisp = 0.0;
  float waveAmpY = u_wIdle * 0.035
    + u_wThink * 0.045
    + u_wListen * (0.055 + 0.18 * energy + 0.07 * bLow)
    + u_wSpeak * (0.075 + 0.25 * energy + 0.09 * bLow);
  waveDisp += sin(sphereUv.x * 2.9 + wp * 1.15) * waveAmpY;
  waveDisp += cos(sphereUv.x * 4.4 - wp * 1.65 + q.x * 2.2) * (waveAmpY * 0.55);

  vec2 warped = flowP + (q - 0.5) * warpAmp * 1.65 + vec2(0.0, waveDisp);

  vec2 r = vec2(
    fbm(warped * 1.55 + vec2(wp * 0.28 + 2.1, -t * 0.26 + 5.2)),
    fbm(warped * 1.55 + vec2(-t * 0.22 + 7.4, wp * 0.31 - 1.9))
  );

  float fluidField = fbm(warped * 1.25 + (r - 0.5) * (0.95 + warpAmp * 0.9));

  // Smooth metaball-like orbiting liquid lobes reacting to frequency bands
  float orbitSpeed = 0.65 + u_wThink * 0.95 + u_wSpeak * (0.45 + energy * 0.7) + u_wListen * (0.25 + energy * 0.45);
  float orbT = u_phase * orbitSpeed;

  vec2 c1 = vec2(sin(orbT * 0.85) * 0.46, cos(orbT * 0.67) * 0.40 + waveDisp * 0.5);
  vec2 c2 = vec2(cos(orbT * 0.92 + 1.8) * 0.48, sin(orbT * 0.74 + 1.1) * 0.42 - waveDisp * 0.4);
  vec2 c3 = vec2(sin(orbT * 0.78 + 3.4) * 0.42, cos(orbT * 0.89 + 2.5) * 0.45);
  vec2 c4 = vec2(cos(orbT * 0.63 + 4.9) * 0.36, sin(orbT * 1.05 + 3.8) * 0.34);
  vec2 c5 = vec2(sin(orbT * 1.12 + 0.6) * 0.30, -cos(orbT * 0.58 + 2.1) * 0.32);

  // Subtle thinking vortex ring symmetry inside the circle (soft fluid, never a harsh line)
  if (u_wThink > 0.01) {
    float rad = 0.44;
    c1 = mix(c1, rotate2d(vec2(rad, 0.0), u_thinkAngle * 1.8), u_wThink * 0.65);
    c2 = mix(c2, rotate2d(vec2(rad, 0.0), u_thinkAngle * 1.8 + 2.094), u_wThink * 0.65);
    c3 = mix(c3, rotate2d(vec2(rad, 0.0), u_thinkAngle * 1.8 + 4.188), u_wThink * 0.65);
  }

  float m1 = metaLobe(warped, c1, 0.62 + bLow * 0.18 + energy * 0.08);
  float m2 = metaLobe(warped, c2, 0.58 + bMid * 0.18 + energy * 0.08);
  float m3 = metaLobe(warped, c3, 0.55 + bHigh * 0.16 + energy * 0.06);
  float m4 = metaLobe(warped, c4, 0.48 + bAir * 0.15 + energy * 0.05);
  float m5 = metaLobe(warped, c5, 0.50 + energy * 0.14);

  // Smooth liquid color palette — strictly Cyan, Sky Blue, Royal Blue + Aqua-White highlights
  // Note: R is always <= G <= B, making purple/magenta mathematically impossible
  vec3 royalDeep  = vec3(0.055, 0.210, 0.720); // deep royal blue
  vec3 royalBlue  = vec3(0.095, 0.365, 0.905); // royal blue
  vec3 skyBlue    = vec3(0.145, 0.640, 0.975); // sky blue
  vec3 skyLight   = vec3(0.455, 0.840, 0.995); // bright sky blue
  vec3 cyanRich   = vec3(0.015, 0.770, 0.885); // cyan
  vec3 cyanBright = vec3(0.290, 0.910, 0.975); // electric aqua cyan
  vec3 cloudWhite = vec3(0.905, 0.985, 1.000); // soft aqua-white cloud highlight

  // Base vertical-diagonal gradient anchored inside sphere
  float baseGrad = clamp(0.5 + sp.y * 0.42 - sp.x * 0.24 + (fluidField - 0.5) * 0.52, 0.0, 1.0);
  vec3 col = mix(royalDeep, royalBlue, smoothstep(0.0, 0.42, baseGrad));
  col = mix(col, skyBlue, smoothstep(0.28, 0.74, baseGrad));
  col = mix(col, skyLight, smoothstep(0.62, 1.0, baseGrad));

  // Blend smooth metaball fluid layers across the base
  float metaCyan = smoothstep(0.22, 0.92, m1 * 0.82 + m4 * 0.55);
  col = mix(col, cyanRich, metaCyan * (0.58 + 0.16 * energy));

  float metaRoyal = smoothstep(0.24, 0.96, m2 * 0.88 + m5 * 0.42);
  col = mix(col, royalDeep, metaRoyal * 0.46);

  float metaSky = smoothstep(0.20, 0.88, m3 * 0.86 + m1 * 0.25);
  col = mix(col, cyanBright, metaSky * (0.48 + 0.22 * (u_wSpeak * energy + u_wListen * energy)));

  // Soft billowing ChatGPT-style internal cloud wave ribbons
  float band1 = smoothstep(0.42, 0.82, fluidField + 0.24 * sin(sphereUv.y * 3.1 - wp * 1.1 + q.x * 2.4));
  float band2 = smoothstep(0.46, 0.86, 1.0 - fluidField + 0.22 * cos(sphereUv.x * 2.8 + wp * 0.9 + r.y * 2.0));
  col = mix(col, skyLight, band1 * (0.34 + u_wSpeak * 0.18 * energy + u_wListen * 0.12 * energy));
  col = mix(col, cyanBright, band2 * (0.28 + u_wThink * 0.20 + u_wSpeak * 0.16 * energy));

  // Luminous upper liquid cloud burst (inspired by ChatGPT Live orb's bright sky-white cloud top)
  vec2 cloudCenter = vec2(-0.18 + sin(t * 0.45) * 0.18, 0.34 + cos(t * 0.38) * 0.12 + waveDisp * 0.35);
  float cloudLobe = smoothstep(0.18, 0.95, metaLobe(sphereUv + (q - 0.5) * 0.28, cloudCenter, 0.72));
  float topSheenBoost = 0.42 + u_wSpeak * 0.24 * energy + u_wListen * 0.16 * energy + u_wThink * 0.10;
  col = mix(col, cloudWhite, cloudLobe * topSheenBoost);

  // Subtle internal glossy sphere shading (keeps circle crisp and dimensional on white canvas)
  float innerShade = smoothstep(0.35, 1.0, r2);
  col = mix(col, col * vec3(0.76, 0.87, 0.98), innerShade * 0.55);

  // Crisp subtle soft specular highlight on upper-left quadrant
  vec3 normal = normalize(vec3(sp.x, sp.y, max(0.08, z)));
  vec3 lightDir = normalize(vec3(-0.36, 0.62, 0.70));
  float spec = pow(max(dot(normal, lightDir), 0.0), 10.0);
  col += vec3(0.14, 0.20, 0.22) * spec * (0.65 + 0.35 * z);

  // Subtle bright cyan Fresnel inner rim (inside the circle only — never spills outside!)
  float fresnel = pow(1.0 - z, 3.0);
  col = mix(col, mix(cyanBright, cloudWhite, 0.45), fresnel * 0.28);

  // Clamp strictly inside safe cyan-blue-white gamut (R <= G <= B guaranteed)
  col = clamp(col, 0.0, 1.0);
  col.r = min(col.r, col.g);
  col.g = min(col.g, col.b);

  // Output premultiplied-safe RGBA over clean white background (alpha=0 outside circle)
  gl_FragColor = vec4(col, circleMask);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function LiveFluidOrb({
  orbState,
  energyRef,
  aiAnalyserRef,
  className = "",
}: LiveFluidOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const orbStateRef = useRef<LiveOrbState>(orbState);
  const aiBinsRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  useEffect(() => {
    orbStateRef.current = orbState;
  }, [orbState]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let gl: WebGLRenderingContext | null = null;
    try {
      gl = (canvas.getContext("webgl", {
        alpha: true,
        antialias: true,
        premultipliedAlpha: false,
        powerPreference: "high-performance",
      }) ||
        canvas.getContext("experimental-webgl", {
          alpha: true,
          antialias: true,
          premultipliedAlpha: false,
        })) as WebGLRenderingContext | null;
    } catch {
      gl = null;
    }

    let rafId = 0;
    let disposed = false;

    // Shared smoothly interpolated animation state
    let elapsed = 0;
    let phase = 0;
    let thinkAngle = 0;
    let wavePhase = 0;
    let smoothLevel = 0;
    const smoothBands: [number, number, number, number] = [0, 0, 0, 0];
    let wIdle = 1;
    let wListen = 0;
    let wThink = 0;
    let wSpeak = 0;
    let lastTime = performance.now();

    const sampleAudio = (dt: number) => {
      const state = orbStateRef.current;
      const energy = energyRef.current;
      let rawLevel = 0;
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;

      if (state === "speaking") {
        const analyser = aiAnalyserRef?.current ?? null;
        if (analyser && analyser.frequencyBinCount >= 4) {
          if (
            !aiBinsRef.current ||
            aiBinsRef.current.length !== analyser.frequencyBinCount
          ) {
            aiBinsRef.current = new Uint8Array(analyser.frequencyBinCount);
          }
          const bins = aiBinsRef.current;
          analyser.getByteFrequencyData(bins);
          const step = Math.max(1, Math.floor(bins.length / 4));
          const readBand = (g: number) => {
            const s = g * step;
            const e = Math.min(bins.length, s + step);
            let sum = 0;
            for (let i = s; i < e; i++) sum += bins[i];
            return Math.min(1, sum / Math.max(1, (e - s) * 175));
          };
          b0 = readBand(0);
          b1 = readBand(1);
          b2 = readBand(2);
          b3 = readBand(3);
          rawLevel = Math.min(1, (b0 * 0.36 + b1 * 0.32 + b2 * 0.2 + b3 * 0.12) * 1.15);
        }
        // Blend with shared energyRef (handles browser SpeechSynthesis fallback cadence too)
        if (energy && energy.source === "ai" && energy.level > rawLevel * 0.9) {
          rawLevel = Math.max(rawLevel, energy.level);
          b0 = Math.max(b0, energy.bands[0] ?? 0);
          b1 = Math.max(b1, energy.bands[1] ?? 0);
          b2 = Math.max(b2, energy.bands[2] ?? 0);
          b3 = Math.max(b3, energy.bands[3] ?? 0);
        }
      } else if (state === "listening") {
        if (energy && (energy.source === "mic" || energy.level > 0.01)) {
          rawLevel = Math.min(1, energy.level * 1.35);
          b0 = Math.min(1, (energy.bands[0] ?? 0) * 1.25);
          b1 = Math.min(1, (energy.bands[1] ?? 0) * 1.25);
          b2 = Math.min(1, (energy.bands[2] ?? 0) * 1.25);
          b3 = Math.min(1, (energy.bands[3] ?? 0) * 1.25);
        }
      } else {
        rawLevel = 0;
      }

      // Fast attack, graceful organic decay
      const attack = rawLevel > smoothLevel ? 16 : 6.0;
      const k = Math.min(1, dt * attack);
      smoothLevel += (rawLevel - smoothLevel) * k;

      const bk = Math.min(1, dt * 10.5);
      smoothBands[0] += (b0 - smoothBands[0]) * bk;
      smoothBands[1] += (b1 - smoothBands[1]) * bk;
      smoothBands[2] += (b2 - smoothBands[2]) * bk;
      smoothBands[3] += (b3 - smoothBands[3]) * bk;

      // Smoothly transition state weights (stopped glides back to idle)
      const tIdle = state === "idle" || state === "stopped" ? 1 : 0;
      const tListen = state === "listening" ? 1 : 0;
      const tThink = state === "thinking" ? 1 : 0;
      const tSpeak = state === "speaking" ? 1 : 0;
      const transitionRate = state === "stopped" ? 2.4 : 4.2;
      const sk = Math.min(1, dt * transitionRate);
      wIdle += (tIdle - wIdle) * sk;
      wListen += (tListen - wListen) * sk;
      wThink += (tThink - wThink) * sk;
      wSpeak += (tSpeak - wSpeak) * sk;

      const wSum = Math.max(0.0001, wIdle + wListen + wThink + wSpeak);
      const nwIdle = wIdle / wSum;
      const nwListen = wListen / wSum;
      const nwThink = wThink / wSum;
      const nwSpeak = wSpeak / wSum;

      if (!prefersReducedMotion) {
        elapsed += dt;
        const speed =
          nwIdle * 0.42 +
          nwListen * (0.68 + smoothLevel * 1.35) +
          nwThink * 1.05 +
          nwSpeak * (0.95 + smoothLevel * 1.85);
        phase += dt * speed;
        wavePhase += dt * (0.65 + nwListen * smoothLevel * 2.4 + nwSpeak * (0.85 + smoothLevel * 3.1));
        thinkAngle += dt * (nwThink * 1.35 + nwIdle * 0.04 + nwListen * 0.08 + nwSpeak * 0.14);
      } else {
        elapsed += dt * 0.25;
        phase += dt * 0.12;
      }

      return { nwIdle, nwListen, nwThink, nwSpeak };
    };

    // High-performance WebGL fluid shader path
    if (gl) {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
      const program = vs && fs ? gl.createProgram() : null;

      if (program && vs && fs) {
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);

        if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
          gl.useProgram(program);

          const quadBuffer = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
            gl.STATIC_DRAW
          );

          const posLoc = gl.getAttribLocation(program, "a_position");
          gl.enableVertexAttribArray(posLoc);
          gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

          const uResolution = gl.getUniformLocation(program, "u_resolution");
          const uTime = gl.getUniformLocation(program, "u_time");
          const uPhase = gl.getUniformLocation(program, "u_phase");
          const uThinkAngle = gl.getUniformLocation(program, "u_thinkAngle");
          const uWavePhase = gl.getUniformLocation(program, "u_wavePhase");
          const uAudioLevel = gl.getUniformLocation(program, "u_audioLevel");
          const uBands = gl.getUniformLocation(program, "u_bands");
          const uWIdle = gl.getUniformLocation(program, "u_wIdle");
          const uWListen = gl.getUniformLocation(program, "u_wListen");
          const uWThink = gl.getUniformLocation(program, "u_wThink");
          const uWSpeak = gl.getUniformLocation(program, "u_wSpeak");

          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

          const handleContextLost = (ev: Event) => {
            ev.preventDefault();
          };
          canvas.addEventListener("webglcontextlost", handleContextLost);

          const renderWebGL = (now: number) => {
            if (disposed || !gl) return;
            const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
            lastTime = now;

            const dpr = Math.min(2, window.devicePixelRatio || 1);
            const rect = canvas.getBoundingClientRect();
            const targetW = Math.max(1, Math.round(rect.width * dpr));
            const targetH = Math.max(1, Math.round(rect.height * dpr));
            if (canvas.width !== targetW || canvas.height !== targetH) {
              canvas.width = targetW;
              canvas.height = targetH;
              gl.viewport(0, 0, targetW, targetH);
            }

            const { nwIdle, nwListen, nwThink, nwSpeak } = sampleAudio(dt);

            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.useProgram(program);

            gl.uniform2f(uResolution, targetW, targetH);
            gl.uniform1f(uTime, elapsed);
            gl.uniform1f(uPhase, phase);
            gl.uniform1f(uThinkAngle, thinkAngle);
            gl.uniform1f(uWavePhase, wavePhase);
            gl.uniform1f(uAudioLevel, smoothLevel);
            gl.uniform4f(
              uBands,
              smoothBands[0],
              smoothBands[1],
              smoothBands[2],
              smoothBands[3]
            );
            gl.uniform1f(uWIdle, nwIdle);
            gl.uniform1f(uWListen, nwListen);
            gl.uniform1f(uWThink, nwThink);
            gl.uniform1f(uWSpeak, nwSpeak);

            gl.drawArrays(gl.TRIANGLES, 0, 6);
            rafId = window.requestAnimationFrame(renderWebGL);
          };

          rafId = window.requestAnimationFrame(renderWebGL);
          return () => {
            disposed = true;
            window.cancelAnimationFrame(rafId);
            canvas.removeEventListener("webglcontextlost", handleContextLost);
            if (quadBuffer) gl.deleteBuffer(quadBuffer);
            gl.deleteProgram(program);
          };
        }
        gl.deleteProgram(program);
      } else {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
      }
    }

    // Smooth Canvas 2D fallback (Cyan, Sky Blue, Royal Blue — zero purple, zero external glow)
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const render2D = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(1, Math.round(rect.width * dpr));
      const targetH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const width = rect.width;
      const height = rect.height;
      const cx = width / 2;
      const cy = height / 2;

      const { nwIdle, nwListen, nwThink, nwSpeak } = sampleAudio(dt);
      const scale =
        1 +
        nwIdle * 0.014 * Math.sin(elapsed * 1.15) +
        nwListen * smoothLevel * 0.068 +
        nwThink * (-0.012 + 0.01 * Math.sin(elapsed * 2.2)) +
        nwSpeak * smoothLevel * 0.088;
      const radius = Math.min(width, height) * 0.425 * scale;

      ctx.clearRect(0, 0, width, height);

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      // Rotate softly in Thinking state
      ctx.translate(cx, cy);
      ctx.rotate(thinkAngle);
      ctx.translate(-cx, -cy);

      const base = ctx.createLinearGradient(
        cx - radius * 0.45,
        cy - radius,
        cx + radius * 0.55,
        cy + radius
      );
      base.addColorStop(0, "#68cdfd");
      base.addColorStop(0.38, "#25a2f6");
      base.addColorStop(0.72, "#1e63eb");
      base.addColorStop(1, "#0d35b8");
      ctx.fillStyle = base;
      ctx.fillRect(cx - radius * 1.4, cy - radius * 1.4, radius * 2.8, radius * 2.8);

      const lobes = [
        {
          x: Math.sin(phase * 0.85) * radius * 0.42,
          y: Math.cos(phase * 0.67) * radius * 0.36,
          r: radius * (0.85 + smoothBands[0] * 0.2),
          inner: "rgba(6, 200, 229, 0.88)",
        },
        {
          x: Math.cos(phase * 0.92 + 1.8) * radius * 0.46,
          y: Math.sin(phase * 0.74 + 1.1) * radius * 0.38,
          r: radius * (0.82 + smoothBands[1] * 0.22),
          inner: "rgba(13, 53, 184, 0.74)",
        },
        {
          x: Math.sin(phase * 0.78 + 3.4) * radius * 0.38,
          y: Math.cos(phase * 0.89 + 2.5) * radius * 0.4,
          r: radius * (0.78 + smoothBands[2] * 0.18),
          inner: "rgba(74, 232, 249, 0.82)",
        },
        {
          x: -radius * 0.18 + Math.sin(phase * 0.45) * radius * 0.16,
          y: -radius * 0.32 + Math.cos(phase * 0.38) * radius * 0.12,
          r: radius * 0.72,
          inner: `rgba(231, 251, 255, ${0.52 + smoothLevel * 0.25})`,
        },
      ];

      ctx.globalCompositeOperation = "screen";
      for (const l of lobes) {
        const g = ctx.createRadialGradient(
          cx + l.x,
          cy + l.y,
          radius * 0.04,
          cx + l.x,
          cy + l.y,
          l.r
        );
        g.addColorStop(0, l.inner);
        g.addColorStop(1, "rgba(0, 140, 255, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx + l.x, cy + l.y, l.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = "source-over";
      for (let w = 0; w < 3; w++) {
        const amp = radius * (0.06 + smoothLevel * 0.14);
        const yBase =
          cy + radius * (0.14 + w * 0.2) - smoothLevel * radius * 0.12;
        ctx.beginPath();
        ctx.moveTo(cx - radius * 1.3, cy + radius * 1.3);
        for (let x = -radius * 1.25; x <= radius * 1.25; x += 10) {
          const nx = x / radius;
          const y =
            yBase +
            Math.sin(nx * 2.8 + wavePhase * (1.1 + w * 0.35) + w * 1.9) * amp;
          ctx.lineTo(cx + x, y);
        }
        ctx.lineTo(cx + radius * 1.3, cy + radius * 1.3);
        ctx.closePath();
        ctx.fillStyle = `rgba(195, 244, 255, ${0.16 + (2 - w) * 0.07 + smoothLevel * 0.08})`;
        ctx.fill();
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(render2D);
    };

    rafId = window.requestAnimationFrame(render2D);
    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [aiAnalyserRef, energyRef]);

  return (
    <canvas
      ref={canvasRef}
      className={`block w-full h-full pointer-events-none ${className}`}
    />
  );
}
