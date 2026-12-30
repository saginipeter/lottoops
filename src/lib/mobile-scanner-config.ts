export const MOBILE_BARCODE_SCANNER_FPS = 8;

export function getMobileBarcodeScanRegion(viewfinderWidth: number, viewfinderHeight: number) {
  return {
    width: Math.min(Math.floor(viewfinderWidth * 0.9), 640),
    height: Math.min(Math.max(Math.floor(viewfinderHeight * 0.24), 96), 160),
  };
}