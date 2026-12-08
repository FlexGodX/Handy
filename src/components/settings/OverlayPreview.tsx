import React from "react";
import type { OverlayStyle } from "@/bindings";

// Waveform bar heights (px) for the miniature overlays.
const BARS = [3, 6, 9, 5, 10, 7, 4, 8, 5];

const Bars: React.FC<{ className: string }> = ({ className }) => (
  <span className="flex items-center gap-[2px]">
    {BARS.map((h, i) => (
      <i
        key={i}
        className={`block w-[2px] rounded-full ${className}`}
        style={{ height: h }}
      />
    ))}
  </span>
);

/** A miniature of each recording overlay, drawn over the tile's wallpaper. */
export const OverlayPreview: React.FC<{ style: OverlayStyle }> = ({
  style,
}) => {
  switch (style) {
    case "minimal":
      return (
        <span className="absolute inset-x-0 bottom-2.5 flex justify-center">
          <span className="flex items-center gap-1.5 rounded-full bg-black/85 px-3 py-1.5">
            <span className="block size-1.5 rounded-full bg-white" />
            <Bars className="bg-white" />
          </span>
        </span>
      );
    case "live":
      return (
        <span className="absolute inset-x-3 bottom-2 flex flex-col gap-1 rounded-lg bg-white/90 p-1.5 shadow-sm">
          <span className="block h-1 w-4/5 rounded-full bg-black/25" />
          <span className="block h-1 w-3/5 rounded-full bg-black/25" />
          <span className="flex items-center gap-1.5 pt-0.5">
            <span className="block size-1.5 rounded-full bg-black/70" />
            <Bars className="bg-black/70" />
          </span>
        </span>
      );
    case "notch":
      return (
        <>
          <span className="absolute inset-x-0 top-0 h-2.5 bg-black/10" />
          <span className="absolute left-1/2 top-0 -translate-x-1/2 flex flex-col items-center rounded-b-xl bg-black px-3 pt-3 pb-1.5">
            <span className="flex items-center gap-1.5">
              <span className="block size-1.5 rounded-full bg-white" />
              <Bars className="bg-white" />
            </span>
          </span>
        </>
      );
    default:
      return null;
  }
};
