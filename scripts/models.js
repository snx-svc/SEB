const fs = require('fs'), base = 'https://storage.googleapis.com/mediapipe-models/';
fs.mkdirSync('models', { recursive: true });
(async () => {
  for (const [name, p] of [['face.task', 'face_landmarker/face_landmarker/float16/latest/face_landmarker.task'],
    ['phone.tflite', 'object_detector/efficientdet_lite0/float16/latest/efficientdet_lite0.tflite']]) {
    const r = await fetch(base + p);
    if (!r.ok) throw new Error(name + ' ' + r.status);
    fs.writeFileSync('models/' + name, Buffer.from(await r.arrayBuffer()));
  }
})();
