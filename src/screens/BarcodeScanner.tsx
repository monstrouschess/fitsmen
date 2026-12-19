import React, { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, useCameraDevice, useCameraPermission, useCodeScanner } from 'react-native-vision-camera';
import { Button, IconButton } from '../components/ui';
import { colors, radius, space, type } from '../theme';

/** Full-screen barcode scanner. The camera only runs while this is open and the app is in front; nothing is recorded. */
export default function BarcodeScanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const device = useCameraDevice('back');
  const { hasPermission, requestPermission } = useCameraPermission();
  const [asked, setAsked] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const done = useRef(false);
  useEffect(() => { if (!hasPermission) requestPermission().finally(() => setAsked(true)); else setAsked(true); }, []);
  useEffect(() => { const s = AppState.addEventListener('change', (st) => setForeground(st === 'active')); return () => s.remove(); }, []);
  // UPC-E is left out on purpose: its 8 digits need expanding before lookup, and a wrong lookup is worse than none.
  const scanner = useCodeScanner({ codeTypes: ['ean-13', 'ean-8', 'upc-a'], onCodeScanned: (codes) => {
    const v = codes.find((c) => c.value)?.value; if (!v || done.current) return; done.current = true; onCode(v);
  } });
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        {hasPermission && device ? <Camera style={StyleSheet.absoluteFill} device={device} isActive={foreground && !done.current} codeScanner={scanner} /> : null}
        <SafeAreaView style={{ flex: 1 }}>
          <View style={s.top}><IconButton icon="close" label="Close scanner" onPress={onClose} /></View>
          <View style={s.center}>
            {hasPermission && device ? <View style={s.frame} accessibilityLabel="Barcode frame" /> : (
              <View style={s.panel}>
                <Text style={type.title}>{!asked ? 'Asking for the camera…' : !device ? 'No camera found' : 'Camera permission is off'}</Text>
                <Text style={[type.caption, { marginTop: 6 }]}>{!device ? 'This phone has no back camera available. Type the barcode digits instead.' : 'FITSMEN needs the camera to read barcodes. Nothing is recorded or uploaded. You can also type the digits.'}</Text>
                {asked && device && <Button label="Open settings" size="sm" onPress={() => Linking.openSettings()} style={{ marginTop: 10 }} />}
              </View>
            )}
          </View>
          {hasPermission && device ? <View style={s.bottom}><View style={s.panel}><Text style={type.label}>Point the camera at the barcode on the packaging.</Text><Text style={[type.caption, { marginTop: 2 }]}>It scans by itself. Nothing is saved.</Text></View></View> : null}
        </SafeAreaView>
      </View>
    </Modal>
  );
}
const s = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'flex-end', padding: space.md },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg },
  frame: { width: 270, height: 160, borderRadius: radius.md, borderWidth: 3, borderColor: '#FFFFFF' },
  bottom: { padding: space.md },
  panel: { backgroundColor: 'rgba(255,255,255,0.95)', borderRadius: radius.lg, padding: space.md, borderWidth: 1, borderColor: colors.borderStrong, alignSelf: 'stretch' },
});
