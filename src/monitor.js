import { FilesetResolver, FaceLandmarker, ObjectDetector } from '/node_modules/@mediapipe/tasks-vision/vision_bundle.mjs';
const video = document.querySelector('video'), status = document.getElementById('status');
const since = {}, last = {}, aways = [];

async function main() {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, frameRate: 15 }, audio: true });
  if (/virtual|obs|droidcam|manycam|snap camera/i.test(stream.getVideoTracks()[0].label)) throw new Error('Virtual camera detected.');
  video.srcObject = stream; await video.play();
  const files = await FilesetResolver.forVisionTasks('/node_modules/@mediapipe/tasks-vision/wasm');
  const faces = await FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: '/models/face.task' }, runningMode: 'VIDEO', numFaces: 2 });
  const objects = await ObjectDetector.createFromOptions(files, { baseOptions: { modelAssetPath: '/models/phone.tflite' }, runningMode: 'VIDEO', categoryAllowlist: ['cell phone'], scoreThreshold: 0.4 });
  const ctx = new AudioContext(), analyser = ctx.createAnalyser(), samples = new Float32Array(2048);
  ctx.createMediaStreamSource(stream).connect(analyser); await ctx.resume();

  // Two staggered 10 s recorders: a flagged clip holds at least 5 s from before the flag.
  const recorders = [];
  const record = i => {
    const r = new MediaRecorder(stream, { mimeType: 'video/webm', videoBitsPerSecond: 500000 }), parts = [];
    r.ondataavailable = e => parts.push(e.data);
    r.onstop = async () => {
      if (r.keep) seb.send('clip', new Uint8Array(await new Blob(parts).arrayBuffer()));
      record(i);
    };
    r.born = Date.now(); recorders[i] = r; r.start(); setTimeout(() => r.stop(), 10000);
  };
  record(0); setTimeout(() => record(1), 5000);

  const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 480;
  canvas.getContext('2d').drawImage(video, 0, 0);
  const photo = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.8));
  seb.send('photo', new Uint8Array(await photo.arrayBuffer()));
  seb.send('ready');

  const flag = (level, reason) => {
    const now = Date.now();
    if (now - (last[level + reason] || 0) < 30000) return;
    last[level + reason] = now;
    seb.send(level, reason);
    status.textContent = (level === 'red' ? '🔴 ' : '🟠 ') + reason;
    if (level === 'red') [...recorders].sort((a, b) => a.born - b.born)[0].keep = true;
    setTimeout(() => status.textContent = '🟢 Focused', 5000);
  };
  const lasted = (key, on, ms) => { if (!on) return delete since[key] && false; return Date.now() - (since[key] ??= Date.now()) >= ms; };
  status.textContent = '🟢 Focused';

  setInterval(() => {
    const t = performance.now();
    const found = faces.detectForVideo(video, t).faceLandmarks;
    const phone = objects.detectForVideo(video, t).detections[0]?.categories[0].score ?? 0;
    const f = found[0], turn = f ? (f[1].x - f[33].x) / (f[263].x - f[33].x) : 0.5;
    analyser.getFloatTimeDomainData(samples);
    const loud = Math.hypot(...samples) / Math.sqrt(samples.length) > 0.05;

    if (lasted('away', f && (turn < 0.25 || turn > 0.75), 5000)) {
      delete since.away;
      const now = Date.now(); aways.push(now);
      flag(aways.filter(x => now - x < 180000).length >= 3 ? 'red' : 'amber', 'looking away');
    }
    if (lasted('phone', phone > 0.6, 2000)) flag('red', 'phone visible');
    else if (phone) flag('amber', 'possible phone');
    if (lasted('missing', !f, 10000)) flag('red', 'face missing');
    if (lasted('two', found.length > 1, 1000)) flag('red', 'second face');
    if (lasted('loud', loud, 5000)) flag('amber', 'sustained sound');
  }, 500);
}
main().catch(e => seb.send('fail', e.message));
