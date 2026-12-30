"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Camera, CameraOff, Keyboard } from "lucide-react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Button } from "@/components/ui/button";
import { isValidPackBarcode, normalizeBarcodeInput } from "@/lib/barcode";
import { getMobileBarcodeScanRegion, MOBILE_BARCODE_SCANNER_FPS } from "@/lib/mobile-scanner-config";
import { normalizeCompleteScannedBarcode } from "@/lib/scanner-validation";

interface PhoneBarcodeScannerProps {
  onScan: (value: string) => void;
  disabled?: boolean;
}

export function PhoneBarcodeScanner({ onScan, disabled = false }: PhoneBarcodeScannerProps) {
  const readerId = `lottoops-phone-barcode-reader-${useId().replace(/:/g, "")}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const operationRef = useRef(false);
  const cancelStartRef = useRef(false);
  const mountedRef = useRef(true);
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [manualValue, setManualValue] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const scanner = scannerRef.current;
      scannerRef.current = null;
      if (scanner) {
        void scanner.stop().catch(() => undefined).finally(() => scanner.clear());
      }
    };
  }, []);

  const stopCamera = useCallback(async () => {
    cancelStartRef.current = true;
    const scanner = scannerRef.current;
    scannerRef.current = null;
    if (mountedRef.current) {
      setActive(false);
      setStarting(false);
    }
    try {
      if (scanner) {
        await scanner.stop().catch(() => undefined);
        try { scanner.clear(); } catch { /* Scanner may still be releasing the camera. */ }
      }
    } finally {
      operationRef.current = false;
    }
  }, []);

  async function startCamera() {
    if (disabled || operationRef.current || scannerRef.current) return;
    operationRef.current = true;
    cancelStartRef.current = false;
    setMessage("");
    setManualMode(false);
    setStarting(true);
    setActive(true);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    try {
      // Avoid a fixed aspect-ratio constraint on portrait phones. Some mobile
      // browsers reject that constraint before opening the camera.
      // Lottery tickets use a long 1D barcode. A fixed 260x100 box is too
      // small on many portrait phones, so size the scan region from the live
      // viewfinder instead of clipping most of the barcode.
      const scanConfig = {
        fps: MOBILE_BARCODE_SCANNER_FPS,
        qrbox: getMobileBarcodeScanRegion,
        disableFlip: true,
      };
      const scannerConfig = {
        verbose: false,
        formatsToSupport: [
          Html5QrcodeSupportedFormats.CODABAR,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.CODE_93,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.ITF,
        ],
      };
      const cameraErrors: string[] = [];

      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera access requires HTTPS and a browser that supports camera access");
      }

      // Ask for permission directly before enumerating cameras. This makes
      // camera labels and device IDs reliable on mobile browsers.
      const permissionStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      permissionStream.getTracks().forEach((track) => track.stop());

      const cameras = await Html5Qrcode.getCameras();
      const rearCamera = cameras.find((camera) => /back|rear|environment|world/i.test(camera.label));
      const cameraResolution = { width: { ideal: 1280 }, height: { ideal: 720 } };
      const cameraSources: Array<string | MediaTrackConstraints> = [
        { facingMode: { exact: "environment" }, ...cameraResolution },
        ...(rearCamera ? [{ deviceId: { exact: rearCamera.id }, ...cameraResolution }] : []),
        ...cameras.filter((camera) => camera.id !== rearCamera?.id).map((camera) => ({ deviceId: { exact: camera.id }, ...cameraResolution })),
        { facingMode: { ideal: "environment" }, ...cameraResolution },
      ];

      let startedScanner: Html5Qrcode | null = null;
      for (const cameraSource of cameraSources) {
        const scanner = new Html5Qrcode(readerId, scannerConfig);
        const onDecode = async (decodedText: string) => {
          if (scannerRef.current !== scanner) return;
          const normalized = normalizeBarcodeInput(decodedText);
          if (!isValidPackBarcode(normalized)) {
            if (mountedRef.current) setMessage("Barcode detected, but it is not a complete 14-digit ticket code. Move closer and keep the full barcode inside the guide.");
            return;
          }
          await stopCamera();
          onScan(normalized);
        };

        scannerRef.current = scanner;
        try {
          await scanner.start(cameraSource, scanConfig, onDecode, () => undefined);
          startedScanner = scanner;
          break;
        } catch (error) {
          cameraErrors.push(error instanceof Error ? error.message : String(error));
          scannerRef.current = null;
          try {
            if (scanner.isScanning) await scanner.stop();
          } catch { /* Continue with the next camera source. */ }
          try { scanner.clear(); } catch { /* Scanner may not have initialized. */ }
        }
      }

      if (!startedScanner) throw new Error(cameraErrors[0] ?? "No usable camera found");
      operationRef.current = false;
      if (cancelStartRef.current) {
        await stopCamera();
        return;
      }
      if (mountedRef.current) setStarting(false);
    } catch (error) {
      const failedScanner = scannerRef.current;
      scannerRef.current = null;
      try {
        if (failedScanner?.isScanning) await failedScanner.stop();
      } catch { /* Camera may already have been released. */ }
      try { failedScanner?.clear(); } catch { /* Scanner may not have initialized. */ }
      if (mountedRef.current && !cancelStartRef.current) {
        setActive(false);
        setStarting(false);
        setManualMode(true);
        const reason = error instanceof Error ? error.message : "Permission was denied or no camera was found.";
        setMessage(`Camera unavailable (${reason}). Allow camera access in the browser, then try again.`);
      }
    } finally {
      operationRef.current = false;
    }
  }

  async function openManualEntry() {
    if (active || starting) await stopCamera();
    setManualMode(true);
    setMessage("");
  }

  function submitManualEntry() {
    if (!manualValue.trim()) return;
    const normalized = normalizeCompleteScannedBarcode(manualValue);
    setManualValue("");
    if (!normalized) {
      setMessage("Enter the complete 14-digit ticket barcode. No scan was recorded.");
      return;
    }
    onScan(normalized);
    setManualMode(false);
  }

  return (
    <div className="mt-3 rounded-lg border border-border bg-surface-soft p-3 sm:hidden">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-text">Phone camera</p>
          <p className="text-xs text-text-secondary">Point the rear camera at the ticket barcode.</p>
        </div>
        <Button
          type="button"
          variant={active ? "outline" : "secondary"}
          onClick={() => { void (active ? stopCamera() : startCamera()); }}
          disabled={disabled || starting}
          className="min-h-[44px] sm:min-h-0"
        >
          {active ? <CameraOff size={15} /> : <Camera size={15} />}
          {starting ? "Starting Camera..." : active ? "Stop Camera" : "Scan with Camera"}
        </Button>
      </div>
      <div className={active ? "relative mt-3 min-h-[220px] overflow-hidden rounded-md bg-black" : "hidden"}>
        <div id={readerId} className="min-h-[220px]" />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="relative h-24 w-[90%] max-w-[640px] border border-white/50">
            <span className="absolute -left-0.5 -top-0.5 h-6 w-6 border-l-4 border-t-4 border-emerald-400" />
            <span className="absolute -right-0.5 -top-0.5 h-6 w-6 border-r-4 border-t-4 border-emerald-400" />
            <span className="absolute -bottom-0.5 -left-0.5 h-6 w-6 border-b-4 border-l-4 border-emerald-400" />
            <span className="absolute -bottom-0.5 -right-0.5 h-6 w-6 border-b-4 border-r-4 border-emerald-400" />
            <span className="absolute left-3 right-3 top-1/2 h-0.5 -translate-y-1/2 animate-pulse bg-emerald-400/80" />
          </div>
        </div>
        <p className="absolute bottom-2 left-0 right-0 text-center text-xs font-semibold text-white drop-shadow">
          Scanning barcode...
        </p>
        <Button type="button" variant="secondary" size="sm" className="absolute bottom-8 left-1/2 z-10 -translate-x-1/2" onClick={() => { void openManualEntry(); }}>
          <Keyboard size={14} />Enter Code Manually
        </Button>
      </div>
      {!active && <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => { void openManualEntry(); }} disabled={disabled}>
        <Keyboard size={14} />Enter Code Manually
      </Button>}
      {manualMode && <div className="mt-3 flex gap-2">
        <input
          autoFocus
          inputMode="numeric"
          value={manualValue}
          onChange={(event) => setManualValue(event.target.value.replace(/\D/g, ""))}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); submitManualEntry(); } }}
          placeholder="Enter barcode number"
          className="min-h-11 min-w-0 flex-1 rounded-md border-2 border-border bg-white px-3 font-mono text-base outline-none focus:border-accent"
        />
        <Button type="button" onClick={submitManualEntry} disabled={!manualValue.trim()}>Submit</Button>
      </div>}
      {message && <p className="mt-2 text-xs font-medium text-amber-700">{message}</p>}
    </div>
  );
}
