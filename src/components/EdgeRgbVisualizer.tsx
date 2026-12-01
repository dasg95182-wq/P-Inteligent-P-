import { useEffect, useRef, type RefObject } from "react";

export interface EdgeVisualizerState {
  level: number;
  bands: [number, number, number, number];
  source: "idle" | "mic" | "ai";
}

interface EdgeRgbVisualizerProps {
  isOn: boolean;
  isLowPowerActive: boolean;
  energyRef: RefObject<EdgeVisualizerState>;
}

const RGB_NODES = [
  {
    id: "cyan",
    top: "2%",
    height: "24%",
    color: "rgba(34, 211, 238, 0.92)",
    bandIdx: 3,
    phase: 0.0,
  },
  {
    id: "blue",
    top: "17%",
    height: "24%",
    color: "rgba(59, 130, 246, 0.92)",
    bandIdx: 2,
    phase: 1.1,
  },
  {
    id: "violet",
    top: "33%",
    height: "26%",
    color: "rgba(168, 85, 247, 0.92)",
    bandIdx: 1,
    phase: 2.2,
  },
  {
    id: "rose",
    top: "50%",
    height: "26%",
    color: "rgba(244, 63, 94, 0.9)",
    bandIdx: 0,
    phase: 3.1,
  },
  {
    id: "amber",
    top: "67%",
    height: "24%",
    color: "rgba(245, 158, 11, 0.88)",
    bandIdx: 1,
    phase: 4.3,
  },
  {
    id: "emerald",
    top: "80%",
    height: "22%",
    color: "rgba(16, 185, 129, 0.9)",
    bandIdx: 2,
    phase: 5.2,
  },
] as const;

export function EdgeRgbVisualizer({
  isOn,
  isLowPowerActive,
  energyRef,
}: EdgeRgbVisualizerProps) {
  const leftNodesRef = useRef<Array<HTMLDivElement | null>>([]);
  const rightNodesRef = useRef<Array<HTMLDivElement | null>>([]);
  const leftWashRef = useRef<HTMLDivElement | null>(null);
  const rightWashRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const prefersReducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    let rafId = 0;
    let lastTick = 0;
    let smoothLevel = 0;
    const smoothBands: [number, number, number, number] = [0, 0, 0, 0];

    const renderFrame = (now: number) => {
      rafId = window.requestAnimationFrame(renderFrame);

      const minStepMs = isLowPowerActive ? 42 : 16;
      if (now - lastTick < minStepMs) return;
      lastTick = now;

      const target = isOn
        ? energyRef.current || { level: 0, bands: [0, 0, 0, 0], source: "idle" }
        : { level: 0, bands: [0, 0, 0, 0], source: "idle" as const };

      const targetLevel = Math.min(1, Math.max(0, target.level));
      const levelLerp = targetLevel > smoothLevel ? 0.36 : 0.14;
      smoothLevel += (targetLevel - smoothLevel) * levelLerp;

      for (let i = 0; i < 4; i++) {
        const bTarget = Math.min(1, Math.max(0, target.bands[i] ?? 0));
        const bLerp = bTarget > smoothBands[i] ? 0.42 : 0.16;
        smoothBands[i] += (bTarget - smoothBands[i]) * bLerp;
      }

      const activeEnergy = prefersReducedMotion
        ? smoothLevel * 0.45
        : smoothLevel;

      const washOpacity = !isOn ? 0 : Math.min(0.85, 0.12 + activeEnergy * 0.68);
      if (leftWashRef.current) {
        leftWashRef.current.style.opacity = String(washOpacity.toFixed(3));
        leftWashRef.current.style.transform = `scaleX(${(1 + activeEnergy * 0.65).toFixed(3)})`;
      }
      if (rightWashRef.current) {
        rightWashRef.current.style.opacity = String(washOpacity.toFixed(3));
        rightWashRef.current.style.transform = `scaleX(${(1 + activeEnergy * 0.65).toFixed(3)})`;
      }

      const t = now * 0.004;
      for (let i = 0; i < RGB_NODES.length; i++) {
        const spec = RGB_NODES[i];
        const bandVal = smoothBands[spec.bandIdx];
        const wave = prefersReducedMotion
          ? 0
          : Math.sin(t + spec.phase) * 0.14 * activeEnergy;
        const energy = Math.min(1, Math.max(0, bandVal * 0.72 + activeEnergy * 0.48 + wave));

        const baseOpacity = isOn ? 0.14 + energy * 0.76 : 0;
        const scaleX = 0.85 + energy * 1.45;
        const scaleY = 0.92 + bandVal * 0.45 + activeEnergy * 0.18;

        const leftEl = leftNodesRef.current[i];
        if (leftEl) {
          leftEl.style.opacity = baseOpacity.toFixed(3);
          leftEl.style.transform = `translate3d(-32%, 0, 0) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
        }

        const rightBandVal = smoothBands[(spec.bandIdx + 1) % 4];
        const rightEnergy = Math.min(
          1,
          Math.max(0, rightBandVal * 0.7 + activeEnergy * 0.5 - wave * 0.85)
        );
        const rightOpacity = isOn ? 0.14 + rightEnergy * 0.76 : 0;
        const rightScaleX = 0.85 + rightEnergy * 1.45;
        const rightScaleY = 0.92 + rightBandVal * 0.45 + activeEnergy * 0.18;

        const rightEl = rightNodesRef.current[i];
        if (rightEl) {
          rightEl.style.opacity = rightOpacity.toFixed(3);
          rightEl.style.transform = `translate3d(32%, 0, 0) scale(${rightScaleX.toFixed(3)}, ${rightScaleY.toFixed(3)})`;
        }
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [energyRef, isLowPowerActive, isOn]);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
    >
      {/* Left edge blurred RGB ambient wash */}
      <div
        ref={leftWashRef}
        className="absolute inset-y-0 left-0 w-24 sm:w-40 origin-left blur-[42px] sm:blur-[64px] will-change-transform"
        style={{
          opacity: 0,
          background:
            "linear-gradient(180deg, rgba(34,211,238,0.55) 0%, rgba(59,130,246,0.5) 22%, rgba(168,85,247,0.55) 46%, rgba(244,63,94,0.5) 70%, rgba(245,158,11,0.48) 86%, rgba(16,185,129,0.52) 100%)",
        }}
      />

      {/* Right edge blurred RGB ambient wash */}
      <div
        ref={rightWashRef}
        className="absolute inset-y-0 right-0 w-24 sm:w-40 origin-right blur-[42px] sm:blur-[64px] will-change-transform"
        style={{
          opacity: 0,
          background:
            "linear-gradient(180deg, rgba(16,185,129,0.52) 0%, rgba(34,211,238,0.55) 20%, rgba(168,85,247,0.55) 45%, rgba(244,63,94,0.5) 68%, rgba(245,158,11,0.5) 85%, rgba(59,130,246,0.55) 100%)",
        }}
      />

      {/* Left edge frequency-reactive blurred RGB light bands */}
      <div className="absolute inset-y-0 left-0 w-24 sm:w-36">
        {RGB_NODES.map((node, idx) => (
          <div
            key={`left-${node.id}`}
            ref={(el) => {
              leftNodesRef.current[idx] = el;
            }}
            className="absolute left-0 w-20 sm:w-28 rounded-full blur-[34px] sm:blur-[48px] origin-left will-change-transform"
            style={{
              top: node.top,
              height: node.height,
              opacity: 0,
              background: `radial-gradient(circle at 20% 50%, ${node.color}, transparent 74%)`,
            }}
          />
        ))}
      </div>

      {/* Right edge frequency-reactive blurred RGB light bands */}
      <div className="absolute inset-y-0 right-0 w-24 sm:w-36">
        {RGB_NODES.map((node, idx) => {
          const rightNode = RGB_NODES[RGB_NODES.length - 1 - idx];
          return (
            <div
              key={`right-${rightNode.id}`}
              ref={(el) => {
                rightNodesRef.current[idx] = el;
              }}
              className="absolute right-0 w-20 sm:w-28 rounded-full blur-[34px] sm:blur-[48px] origin-right will-change-transform"
              style={{
                top: node.top,
                height: node.height,
                opacity: 0,
                background: `radial-gradient(circle at 80% 50%, ${rightNode.color}, transparent 74%)`,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
