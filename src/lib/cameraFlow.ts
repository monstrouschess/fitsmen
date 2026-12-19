// Camera session states. The camera is only switched on in the 'active' state, so pausing, going to manual, leaving the
// screen or sending the app to the background always turns it off.
export type CamState = 'explain' | 'asking' | 'denied' | 'active' | 'paused' | 'manual' | 'closed';
export type CamEvent =
  | { t: 'continue'; hasPermission: boolean } | { t: 'permission'; granted: boolean; canAskAgain: boolean }
  | { t: 'pause' } | { t: 'resume' } | { t: 'manual' } | { t: 'exit' } | { t: 'background' };
export type Cam = { state: CamState; canAskAgain: boolean };
export const camStart: Cam = { state: 'explain', canAskAgain: true };
export const cameraOn = (c: Cam) => c.state === 'active';
export function camReduce(c: Cam, e: CamEvent): Cam {
  if (c.state === 'closed' || c.state === 'manual') return c;           // terminal: a closed session cannot reopen the camera
  switch (e.t) {
    case 'continue': return c.state === 'explain' || c.state === 'denied' ? { ...c, state: e.hasPermission ? 'active' : 'asking' } : c;
    case 'permission': return c.state === 'asking' ? { state: e.granted ? 'active' : 'denied', canAskAgain: e.canAskAgain } : c;
    case 'pause': case 'background': return c.state === 'active' ? { ...c, state: 'paused' } : c;
    case 'resume': return c.state === 'paused' ? { ...c, state: 'active' } : c;
    case 'manual': return { ...c, state: 'manual' };
    case 'exit': return { ...c, state: 'closed' };
  }
}
