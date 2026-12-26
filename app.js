const $ = (id) => document.getElementById(id);
const el = {
  videoFile: $('videoFile'), faceFile: $('faceFile'), backgroundFile: $('backgroundFile'),
  video: $('video'), canvas: $('canvas'), empty: $('empty'),
  videoName: $('videoName'), faceName: $('faceName'), backgroundName: $('backgroundName'), facePreviewWrap: $('facePreviewWrap'), facePreview: $('facePreview'),
  loadFace: $('loadFace'), loadBackground: $('loadBackground'), play: $('play'), export: $('export'),
  status: $('status'), statusDot: $('statusDot'), consent: $('consent'),
  faceMode: $('faceMode'), scale: $('scale'), scaleOut: $('scaleOut'), vertical: $('vertical'), verticalOut: $('verticalOut'),
  backgroundMode: $('backgroundMode'), look: $('look')
};
const canvasCtx = el.canvas.getContext('2d', {alpha:false});
const maskCanvas = document.createElement('canvas');
const maskCtx = maskCanvas.getContext('2d', {willReadFrequently:true});
const cutoutCanvas = document.createElement('canvas');
const cutoutCtx = cutoutCanvas.getContext('2d');
const state = { videoUrl:null, faceUrl:null, backgroundUrl:null, faceImage:null, backgroundImage:null, landmarker:null, segmenter:null, landmarks:null, maskReady:false, lastFaceAt:0, lastMaskAt:0, raf:0, audioContext:null, audioDestination:null, audioSource:null, exporting:false };
const TASKS_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0';
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const PERSON_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite';
let visionFilesetPromise;
function status(message, mode='') { el.status.textContent = message; el.statusDot.className = mode; }
function loadVision() {
  if (!visionFilesetPromise) visionFilesetPromise = import(TASKS_CDN + '/vision_bundle.mjs').then(async mod => ({mod, fileset:await mod.FilesetResolver.forVisionTasks(TASKS_CDN + '/wasm')}));
  return visionFilesetPromise;
}
function fitCanvas() {
  const v = el.video; if (!v.videoWidth || !v.videoHeight) return;
  const factor = Math.min(1, 640 / v.videoWidth);
  const w = Math.max(2, Math.round(v.videoWidth * factor));
  const h = Math.max(2, Math.round(v.videoHeight * factor));
  if (el.canvas.width !== w || el.canvas.height !== h) { el.canvas.width=w; el.canvas.height=h; cutoutCanvas.width=w; cutoutCanvas.height=h; }
  draw();
}
function imageFromFile(file) {
  return new Promise((resolve,reject) => { const url=URL.createObjectURL(file), img=new Image(); img.onload=()=>resolve({url,img}); img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('Image could not be opened.'));}; img.src=url; });
}
function currentFrameReady() { return el.video.readyState >= 2 && el.video.videoWidth > 0 && el.video.videoHeight > 0; }
function faceBox(points) {
  if (!points?.length) return null;
  const w=el.canvas.width,h=el.canvas.height;
  const xs=points.map(p=>p.x*w), ys=points.map(p=>p.y*h);
  const left=Math.max(0,Math.min(...xs)), right=Math.min(w,Math.max(...xs));
  const top=Math.max(0,Math.min(...ys)), bottom=Math.min(h,Math.max(...ys));
  if(right-left<20 || bottom-top<20) return null;
  const avg=ids=>ids.reduce((a,i)=>({x:a.x+points[i].x*w/ids.length,y:a.y+points[i].y*h/ids.length}),{x:0,y:0});
  const le=avg([33,133]), re=avg([362,263]);
  return {x:left,y:top,w:right-left,h:bottom-top,cx:(left+right)/2,cy:(top+bottom)/2,angle:Math.atan2(re.y-le.y,re.x-le.x)};
}
function fillCover(target,image,w,h) {
  const s=Math.max(w/image.width,h/image.height),dw=image.width*s,dh=image.height*s;
  target.drawImage(image,(w-dw)/2,(h-dh)/2,dw,dh);
}
function drawPresetBackground() {
  const w=el.canvas.width,h=el.canvas.height,mode=el.backgroundMode.value;
  canvasCtx.save();
  if(mode==='custom' && state.backgroundImage) fillCover(canvasCtx,state.backgroundImage,w,h);
  else {
    const palettes={studio:['#dce1e8','#7e8b9b'],midnight:['#183656','#090f20'],sunset:['#f2ab75','#3b3155'],forest:['#54816c','#142e2c']};
    const colors=palettes[mode]||palettes.studio,grad=canvasCtx.createLinearGradient(0,0,w,h);
    grad.addColorStop(0,colors[0]);grad.addColorStop(1,colors[1]);canvasCtx.fillStyle=grad;canvasCtx.fillRect(0,0,w,h);
  }
  canvasCtx.restore();
}
function drawLook(target) {
  const mode=el.look.value;
  target.filter=mode==='warm'?'sepia(.14) saturate(1.12)':mode==='cool'?'saturate(.9) hue-rotate(9deg)':mode==='soft'?'blur(1.2px)':mode==='mono'?'grayscale(1)':'none';
}
function drawFace() {
  if(!state.faceImage || !state.landmarks) return;
  const b=faceBox(state.landmarks); if(!b) return;
  const scale=Number(el.scale.value)/100, yOffset=Number(el.vertical.value)/100*b.h;
  const faceW=b.w*1.08*scale, faceH=b.h*1.1*scale;
  canvasCtx.save();canvasCtx.translate(b.cx,b.cy+yOffset);canvasCtx.rotate(b.angle);canvasCtx.globalAlpha=.98;
  if(el.faceMode.value==='head') {
    const w=b.w*1.6*scale,h=b.h*1.75*scale;
    canvasCtx.drawImage(state.faceImage,-w/2,-h*.62,w,h);
  } else {
    canvasCtx.beginPath();canvasCtx.ellipse(0,0,faceW*.52,faceH*.54,0,0,Math.PI*2);canvasCtx.clip();
    const s=Math.max(faceW/state.faceImage.width,faceH/state.faceImage.height),dw=state.faceImage.width*s*1.08,dh=state.faceImage.height*s*1.08;
    canvasCtx.drawImage(state.faceImage,-dw/2,-dh/2,dw,dh);
  }
  canvasCtx.restore();
}
function draw() {
  const w=el.canvas.width,h=el.canvas.height;
  if(!currentFrameReady()){canvasCtx.fillStyle='#090f1b';canvasCtx.fillRect(0,0,w,h);return;}
  const replacement=el.backgroundMode.value!=='original';
  if(replacement && state.maskReady) {
    drawPresetBackground();
    cutoutCtx.clearRect(0,0,w,h);cutoutCtx.drawImage(el.video,0,0,w,h);cutoutCtx.globalCompositeOperation='destination-in';cutoutCtx.drawImage(maskCanvas,0,0,w,h);cutoutCtx.globalCompositeOperation='source-over';
    canvasCtx.drawImage(cutoutCanvas,0,0,w,h);
  } else {
    if(replacement) { drawPresetBackground(); canvasCtx.save();canvasCtx.globalAlpha=.25;canvasCtx.drawImage(el.video,0,0,w,h);canvasCtx.restore(); }
    else { canvasCtx.save();drawLook(canvasCtx);canvasCtx.drawImage(el.video,0,0,w,h);canvasCtx.restore(); }
  }
  // Preview is intentionally independent from the export-permission checkbox.
  drawFace();
  canvasCtx.save();canvasCtx.fillStyle='#0009';canvasCtx.fillRect(w-94,h-24,86,16);canvasCtx.fillStyle='#fff';canvasCtx.font='bold 9px system-ui';canvasCtx.textAlign='center';canvasCtx.fillText('EDITED MEDIA',w-51,h-12);canvasCtx.restore();
}
function detectOneFrame() {
  if(!state.landmarker || !currentFrameReady()) return false;
  try {
    const result=state.landmarker.detectForVideo(el.video,performance.now());
    state.landmarks=result.faceLandmarks?.[0]||null;
    draw();
    if(state.landmarks) status('Face detected. Your selected image is now aligned to the tracked face.');
    else status('No face detected yet. Try a brighter, front-facing frame.','');
    return !!state.landmarks;
  } catch(err) { console.warn(err); status('Face tracking frame failed: '+err.message,'error');return false; }
}
function segmentOneFrame() {
  if(!state.segmenter || !currentFrameReady()) return;
  try {
    state.segmenter.segmentForVideo(el.video,performance.now(),result=>{
      const mask=result.categoryMask;if(!mask)return;
      const values=mask.getAsUint8Array(),labels=state.segmenter.getLabels()||[];
      let person=labels.findIndex(x=>String(x).toLowerCase().includes('person'));if(person<0) person=1;
      maskCanvas.width=mask.width;maskCanvas.height=mask.height;
      const imageData=maskCtx.createImageData(mask.width,mask.height);
      for(let i=0;i<values.length;i++){const p=i*4;imageData.data[p]=255;imageData.data[p+1]=255;imageData.data[p+2]=255;imageData.data[p+3]=values[i]===person?255:0;}
      maskCtx.putImageData(imageData,0,0);state.maskReady=true;
    });
  } catch(err){console.warn(err);status('Background cut-out could not process this frame.','error');}
}
function tick() {
  const now=performance.now();
  if(currentFrameReady() && state.landmarker && now-state.lastFaceAt>160){state.lastFaceAt=now;detectOneFrame();}
  if(currentFrameReady() && state.segmenter && el.backgroundMode.value!=='original' && now-state.lastMaskAt>220){state.lastMaskAt=now;segmentOneFrame();}
  draw();
  if(!el.video.paused && !el.video.ended) state.raf=requestAnimationFrame(tick);
  else state.raf=0;
}
function startTick(){if(state.raf)cancelAnimationFrame(state.raf);tick();}
el.videoFile.addEventListener('change',()=>{
  const f=el.videoFile.files?.[0];if(!f)return;
  if(state.videoUrl)URL.revokeObjectURL(state.videoUrl);state.videoUrl=URL.createObjectURL(f);el.video.src=state.videoUrl;el.videoName.textContent=f.name;el.empty.hidden=true;el.loadFace.disabled=false;el.play.disabled=false;el.export.disabled=false;el.loadBackground.disabled=false;
  state.landmarks=null;state.maskReady=false;status('Video selected. Load the face engine; you can do this while paused.','busy');
});
el.video.addEventListener('loadeddata',()=>{fitCanvas();if(state.landmarker)detectOneFrame();else status('Video frame ready. Load face engine, then the paused frame can be detected.');});
el.video.addEventListener('seeked',()=>{if(state.landmarker)detectOneFrame();draw();});
el.video.addEventListener('play',()=>{el.play.textContent='Ⅱ Pause';startTick();});
el.video.addEventListener('pause',()=>{el.play.textContent='▶ Play preview';if(state.raf)cancelAnimationFrame(state.raf);state.raf=0;if(state.landmarker)detectOneFrame();draw();});
el.video.addEventListener('ended',()=>{el.play.textContent='▶ Play preview';draw();});
el.faceFile.addEventListener('change',async()=>{
  const f=el.faceFile.files?.[0];if(!f)return;
  try{const loaded=await imageFromFile(f);if(state.faceUrl)URL.revokeObjectURL(state.faceUrl);state.faceUrl=loaded.url;state.faceImage=loaded.img;el.faceName.textContent=f.name;el.facePreview.src=loaded.url;el.facePreviewWrap.hidden=false;draw();
    if(state.landmarker && currentFrameReady()) detectOneFrame();
    else status('Face image imported and previewed. Select a video, then tap Load face engine to place it.');
  }catch(err){status(err.message,'error');}
});
el.backgroundFile.addEventListener('change',async()=>{
  const f=el.backgroundFile.files?.[0];if(!f)return;
  try{const loaded=await imageFromFile(f);if(state.backgroundUrl)URL.revokeObjectURL(state.backgroundUrl);state.backgroundUrl=loaded.url;state.backgroundImage=loaded.img;el.backgroundName.textContent=f.name;el.backgroundMode.value='custom';await loadBackgroundEngine();draw();}
  catch(err){status(err.message,'error');}
});
async function loadFaceEngine(){
  if(state.landmarker)return true;if(!currentFrameReady()){status('Choose a video first.','error');return false;}
  el.loadFace.disabled=true;status('Loading MediaPipe and downloading the face model. First use needs internet…','busy');
  try{const {mod,fileset}=await loadVision();state.landmarker=await mod.FaceLandmarker.createFromOptions(fileset,{baseOptions:{modelAssetPath:FACE_MODEL,delegate:'GPU'},runningMode:'VIDEO',numFaces:1,outputFaceBlendshapes:false,outputFacialTransformationMatrixes:false});
  }catch(gpuError){try{const {mod,fileset}=await loadVision();state.landmarker=await mod.FaceLandmarker.createFromOptions(fileset,{baseOptions:{modelAssetPath:FACE_MODEL,delegate:'CPU'},runningMode:'VIDEO',numFaces:1});}catch(err){status('Face engine failed to load: '+err.message,'error');return false;}}
  finally{el.loadFace.disabled=false;}
  status('Face engine ready. Detecting the current frame…','busy');detectOneFrame();return true;
}
async function loadBackgroundEngine(){
  if(state.segmenter)return true;if(!currentFrameReady()){status('Choose a video first.','error');return false;}
  status('Downloading person-segmentation model. First use needs internet…','busy');
  try{const {mod,fileset}=await loadVision();state.segmenter=await mod.ImageSegmenter.createFromOptions(fileset,{baseOptions:{modelAssetPath:PERSON_MODEL,delegate:'GPU'},runningMode:'VIDEO',outputCategoryMask:true,outputConfidenceMasks:false});}
  catch(gpuError){try{const {mod,fileset}=await loadVision();state.segmenter=await mod.ImageSegmenter.createFromOptions(fileset,{baseOptions:{modelAssetPath:PERSON_MODEL,delegate:'CPU'},runningMode:'VIDEO',outputCategoryMask:true,outputConfidenceMasks:false});}catch(err){status('Background engine failed to load: '+err.message,'error');return false;}}
  status('Background engine ready. Processing the current frame…','busy');segmentOneFrame();draw();return true;
}
el.loadFace.addEventListener('click',loadFaceEngine);el.loadBackground.addEventListener('click',loadBackgroundEngine);
el.play.addEventListener('click',async()=>{if(!el.video.src)return;try{if(el.video.paused){await el.video.play();}else el.video.pause();}catch(err){status('Video playback failed: '+err.message,'error');}});
for(const input of [el.scale,el.vertical])input.addEventListener('input',()=>{el.scaleOut.textContent=el.scale.value+'%';el.verticalOut.textContent=el.vertical.value;draw();});
for(const input of [el.faceMode,el.backgroundMode,el.look])input.addEventListener('change',async()=>{state.maskReady=false;if(el.backgroundMode.value!=='original' && !state.segmenter)await loadBackgroundEngine();else draw();});
async function audioGraph(){
  if(state.audioDestination)return state.audioDestination;
  const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw new Error('Audio capture is not supported by this browser.');
  state.audioContext=new AC();state.audioSource=state.audioContext.createMediaElementSource(el.video);state.audioDestination=state.audioContext.createMediaStreamDestination();state.audioSource.connect(state.audioContext.destination);state.audioSource.connect(state.audioDestination);return state.audioDestination;
}
function recorderType(){if(!window.MediaRecorder)return '';return ['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))||'';}
el.export.addEventListener('click',async()=>{
  if(!el.consent.checked){status('Confirm that you have permission to edit the footage and image before exporting.','error');return;}
  if(!state.landmarker){const ok=await loadFaceEngine();if(!ok)return;}
  if(!window.MediaRecorder||!el.canvas.captureStream){status('This browser cannot export canvas video. Update Chrome and retry.','error');return;}
  el.export.disabled=true;el.play.disabled=true;state.exporting=true;
  try{
    status('Preparing video and original audio…','busy');const audio=await audioGraph();await state.audioContext.resume();
    if(el.video.currentTime!==0){await new Promise(resolve=>{let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);resolve();};const timer=setTimeout(finish,1800);el.video.addEventListener('seeked',finish,{once:true});el.video.currentTime=0;});}
    state.landmarks=null;state.maskReady=false;detectOneFrame();
    const stream=el.canvas.captureStream(12), audioTrack=audio.stream.getAudioTracks()[0];if(audioTrack)stream.addTrack(audioTrack);
    const type=recorderType(),opts={videoBitsPerSecond:750000,audioBitsPerSecond:96000};if(type)opts.mimeType=type;
    const recorder=new MediaRecorder(stream,opts),chunks=[];const finished=new Promise((resolve,reject)=>{recorder.addEventListener('dataavailable',e=>{if(e.data?.size)chunks.push(e.data);});recorder.addEventListener('error',e=>reject(e.error||new Error('Recorder error')),{once:true});recorder.addEventListener('stop',resolve,{once:true});});
    recorder.start(800);await el.video.play();el.play.textContent='Exporting…';status('Rendering. Keep this app open until the file downloads.','busy');
    await new Promise(resolve=>el.video.addEventListener('ended',resolve,{once:true}));if(recorder.state!=='inactive')recorder.stop();await finished;el.video.pause();
    const mime=recorder.mimeType||type||'video/webm',ext=mime.includes('mp4')?'mp4':'webm',blob=new Blob(chunks,{type:mime});if(!blob.size)throw new Error('The export is empty. Try a shorter clip.');
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='reality-swap-edited.'+ext;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    status('Export complete: '+ext.toUpperCase()+' · '+(blob.size/1048576).toFixed(1)+' MB.','');
  }catch(err){status('Export failed: '+err.message+'. Try a shorter clip.','error');}
  finally{state.exporting=false;el.export.disabled=false;el.play.disabled=false;el.play.textContent='▶ Play preview';}
});
if('serviceWorker' in navigator && location.protocol.startsWith('http'))window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(err=>console.warn('Service worker:',err)));
