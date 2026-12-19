import type React from 'react';
/** Loads the camera screen only when it is opened. If the native camera/pose modules are not in this build
 *  (for example in Expo Go) it returns null, so the rest of the app keeps working with manual counting. */
export function loadCameraCounter(): React.ComponentType<any> | null {
  try { return require('../screens/CameraCounter').default; } catch { return null; }
}

/** Same idea for the barcode scanner: null when the native camera is not in this build (then digits can be typed). */
export function loadBarcodeScanner(): React.ComponentType<any> | null {
  try { return require('../screens/BarcodeScanner').default; } catch { return null; }
}
