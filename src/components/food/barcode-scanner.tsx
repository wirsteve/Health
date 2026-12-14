"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Camera barcode scanner. Uses the zxing WebAssembly ponyfill (iOS Safari has no
 * native BarcodeDetector), with the .wasm served same-origin from /vendor so the
 * CSP never has to allow a CDN. Typing the digits always works as a fallback.
 */
export function BarcodeScanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState("");

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      try {
        const mod = await import("barcode-detector/ponyfill");
        mod.setZXingModuleOverrides({ locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? "/vendor/zxing_reader.wasm" : prefix + path) });
        const detector = new mod.BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stop || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const tick = async () => {
          if (stop || !video.current) return;
          try {
            const codes = await detector.detect(video.current);
            const hit = codes.find((c) => /^\d{8,14}$/.test(c.rawValue));
            if (hit) {
              if ("vibrate" in navigator) navigator.vibrate?.(80);
              onCode(hit.rawValue);
              return;
            }
          } catch {
            /* frame not ready yet */
          }
          timer = setTimeout(tick, 250);
        };
        void tick();
      } catch (e) {
        setError((e as Error).name === "NotAllowedError" ? "Camera permission was denied. Type the barcode digits instead." : "The camera isn't available here. Type the barcode digits instead.");
      }
    })();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);

  return (
    <div className="space-y-3">
      {!error && (
        <div className="relative overflow-hidden rounded-lg bg-black">
          <video ref={video} className="aspect-[4/3] w-full object-cover" playsInline muted aria-label="Camera preview" />
          <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-zone-hard" />
        </div>
      )}
      {error && <p className="text-[15px]">{error}</p>}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (/^\d{8,14}$/.test(manual)) onCode(manual);
        }}
      >
        <input className="field num flex-1" inputMode="numeric" placeholder="Or type the digits" value={manual} onChange={(e) => setManual(e.target.value.replace(/\D/g, ""))} aria-label="Barcode digits" />
        <button className="btn-quiet" disabled={!/^\d{8,14}$/.test(manual)}>
          Look up
        </button>
      </form>
      <button type="button" className="text-[15px] text-slate" onClick={onClose}>
        Close scanner
      </button>
    </div>
  );
}
