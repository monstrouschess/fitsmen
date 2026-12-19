import type React from 'react';
/** Loads the camera screen only when it is opened. If the native camera/pose modules are not in this build
 *  (for example in Expo Go) it returns null, so the rest of the app keeps working with manual counting. */
export function loadCameraCounter(): React.ComponentType<any> | null {
  try { return require('../screens/CameraCounter').default; } catch { return null; }
}
