// Downloads Google's MediaPipe "pose landmarker (lite)" model (Apache-2.0, about 5 MB) into assets/models/.
// Run with: npm run model   (needs internet access). The model runs on the phone; nothing is sent anywhere at run time.
const https = require('https'), fs = require('fs'), path = require('path');
const URL_ = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task';
const dest = path.join(__dirname, '..', 'assets', 'models', 'pose_landmarker_lite.task');
fs.mkdirSync(path.dirname(dest), { recursive: true });
function get(url, hops = 0) {
  https.get(url, (res) => {
    if ([301, 302, 307].includes(res.statusCode) && res.headers.location && hops < 5) return get(res.headers.location, hops + 1);
    if (res.statusCode !== 200) { console.error('Download failed, HTTP ' + res.statusCode); process.exit(1); }
    const out = fs.createWriteStream(dest); res.pipe(out);
    out.on('finish', () => { const kb = Math.round(fs.statSync(dest).size / 1024); if (kb < 1000) { console.error('File looks too small (' + kb + ' KB). Delete it and try again.'); process.exit(1); } console.log('Saved ' + dest + ' (' + kb + ' KB)'); });
  }).on('error', (e) => { console.error('Download failed: ' + e.message); process.exit(1); });
}
get(URL_);
