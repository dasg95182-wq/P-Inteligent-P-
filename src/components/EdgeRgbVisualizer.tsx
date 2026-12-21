import type { RefObject } from "react";
import type { PeeStatus } from "../types/pee";

export interface EdgeVisualizerState {
  level: number;
  bands: [number, number, number, number];
  source: "idle" | "mic" | "ai";
}

interface EdgeRgbVisualizerProps {
  isOn: boolean;
  status?: PeeStatus;
  isLowPowerActive: boolean;
  energyRef?: RefObject<EdgeVisualizerState>;
}

export function EdgeRgbVisualizer({
  isOn,
  status = "idle",
  isLowPowerActive,
}: EdgeRgbVisualizerProps) {
  const isActive = isOn && (status === "listening" || status === "speaking");
  const isTransitional = isOn && (status === "thinking" || status === "waking");

  const heightScale = isActive ? 1 : isTransitional ? 0.76 : 0.56;
  const layerOpacity = isActive
    ? isLowPowerActive
      ? 0.72
      : 0.92
    : isTransitional
      ? isLowPowerActive
        ? 0.44
        : 0.58
      : isLowPowerActive
        ? 0.24
        : 0.36;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
    >
      {/* Smooth vertical mask keeps the upper screen dark while the glow rises softly from the bottom */}
      <div
        className="absolute inset-x-0 bottom-0 h-[62vh] max-h-[680px] min-h-[300px] origin-bottom will-change-transform"
        style={{
          opacity: layerOpacity,
          transform: `translate3d(0, 0, 0) scaleY(${heightScale})`,
          transition:
            "transform 900ms cubic-bezier(0.22, 1, 0.36, 1), opacity 900ms ease",
          maskImage:
            "linear-gradient(to top, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.82) 26%, rgba(0, 0, 0, 0.36) 56%, rgba(0, 0, 0, 0) 94%)",
          WebkitMaskImage:
            "linear-gradient(to top, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.82) 26%, rgba(0, 0, 0, 0.36) 56%, rgba(0, 0, 0, 0) 94%)",
        }}
      >
        <div className="absolute inset-0 origin-bottom pi-bottom-glow-breathe will-change-transform">
          {/* Base soft horizon wash along the bottom edge */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(to top, rgba(16, 185, 129, 0.22) 0%, rgba(20, 184, 166, 0.14) 22%, rgba(14, 165, 233, 0.08) 48%, transparent 82%)",
            }}
          />

          {/* Calm green bottom-left glow matching the P.I logo */}
          <div
            className="absolute -bottom-[14%] -left-[12%] w-[78%] h-[108%] blur-[54px] sm:blur-[72px]"
            style={{
              background:
                "radial-gradient(ellipse 68% 72% at 30% 96%, rgba(16, 185, 129, 0.62) 0%, rgba(34, 197, 94, 0.28) 42%, transparent 78%)",
            }}
          />

          {/* Calm blue bottom-right glow matching the P.I logo */}
          <div
            className="absolute -bottom-[14%] -right-[12%] w-[78%] h-[108%] blur-[54px] sm:blur-[72px]"
            style={{
              background:
                "radial-gradient(ellipse 68% 72% at 70% 96%, rgba(14, 165, 233, 0.6) 0%, rgba(37, 99, 235, 0.28) 44%, transparent 78%)",
            }}
          />

          {/* Subtle teal bridge glowing softly from bottom center */}
          <div
            className="absolute -bottom-[10%] left-[14%] w-[72%] h-[92%] origin-bottom blur-[48px] sm:blur-[64px] pi-bottom-glow-core will-change-transform"
            style={{
              background:
                "radial-gradient(ellipse 58% 62% at 50% 96%, rgba(20, 184, 166, 0.38) 0%, rgba(13, 148, 136, 0.14) 48%, transparent 76%)",
            }}
          />
        </div>
      </div>
    </div>
  );
}
