// Maps exercise ids to bundled demonstration videos and poster images. React Native only (uses require for assets).
// An exercise with no entry here simply shows the "not available yet" placeholder instead of a video.
export const VIDEOS: Record<string, number> = {
  'pushup': require('../../assets/videos/pushup.mp4'),
  'squat': require('../../assets/videos/squat.mp4'),
  'situp': require('../../assets/videos/situp.mp4'),
  'plank': require('../../assets/videos/plank.mp4'),
  'lunge': require('../../assets/videos/lunge.mp4'),
  'bridge': require('../../assets/videos/bridge.mp4'),
  'jacks': require('../../assets/videos/jacks.mp4'),
  'dbpress': require('../../assets/videos/dbpress.mp4'),
  'pullup': require('../../assets/videos/pullup.mp4'),
  'stretch': require('../../assets/videos/stretch.mp4'),
  'breathe': require('../../assets/videos/breathe.mp4'),
};
export const POSTERS: Record<string, number> = {
  'pushup': require('../../assets/posters/pushup.png'),
  'squat': require('../../assets/posters/squat.png'),
  'situp': require('../../assets/posters/situp.png'),
  'plank': require('../../assets/posters/plank.png'),
  'lunge': require('../../assets/posters/lunge.png'),
  'bridge': require('../../assets/posters/bridge.png'),
  'jacks': require('../../assets/posters/jacks.png'),
  'dbpress': require('../../assets/posters/dbpress.png'),
  'pullup': require('../../assets/posters/pullup.png'),
  'stretch': require('../../assets/posters/stretch.png'),
  'breathe': require('../../assets/posters/breathe.png'),
};
