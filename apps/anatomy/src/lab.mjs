import {measure} from './biomechanics/angles.mjs';
import {frame} from './simulation/stim.mjs';
import {exportStoryboard} from './integrations/fisiotube.mjs';
const $=id=>document.getElementById(id), video=$('video'),canvas=$('overlay'),ctx=canvas.getContext('2d');
let detector,stream,raf,generation=0,last=-1;
function stop(){generation++;cancelAnimationFrame(raf);stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;detector?.close();detector=null;ctx.clearRect(0,0,canvas.width,canvas.height);$('angles').textContent='';$('status').textContent='Câmera desligada.';}
$('stop').onclick=stop;
$('start').onclick=async()=>{stop();const token=generation;$('status').textContent='Carregando modelo de pose...';try{
const {FilesetResolver,PoseLandmarker}=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/+esm');
const files=await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm');
const d=await PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'},runningMode:'VIDEO',numPoses:1});
if(token!==generation){d.close();return;}detector=d;
const s=await navigator.mediaDevices.getUserMedia({video:{width:640,height:480},audio:false});
if(token!==generation){s.getTracks().forEach(t=>t.stop());return;}stream=s;video.srcObject=s;await video.play();if(token!==generation)return;last=-1;$('status').textContent='Rastreamento local ativo.';
function tick(t){if(token!==generation)return;try{if(video.readyState>=2&&video.currentTime!==last){last=video.currentTime;canvas.width=video.videoWidth;canvas.height=video.videoHeight;const p=detector.detectForVideo(video,t).landmarks[0];ctx.clearRect(0,0,canvas.width,canvas.height);if(p){ctx.strokeStyle='#80ded0';ctx.lineWidth=3;for(const [a,b] of [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]]){if(p[a].visibility<.7||p[b].visibility<.7)continue;ctx.beginPath();ctx.moveTo(p[a].x*canvas.width,p[a].y*canvas.height);ctx.lineTo(p[b].x*canvas.width,p[b].y*canvas.height);ctx.stroke();}$('angles').textContent=Object.entries(measure(p,canvas.width,canvas.height)).map(([k,v])=>k+': '+(v===null?'indisponível':v.toFixed(1)+'°')).join('\n');}else $('angles').textContent='Nenhuma pose detectada.';}raf=requestAnimationFrame(tick);}catch(e){stop();$('status').textContent='Falha no rastreamento: '+e.message;}}raf=requestAnimationFrame(tick);
}catch(e){if(token===generation){stop();$('status').textContent='Falha: '+e.message;}}};
function update(){try{$('stim').textContent=JSON.stringify(frame({mode:$('mode').value,time:+$('time').value,frequency:+$('frequency').value,pulseWidthUs:+$('pulse').value}),null,2);}catch(e){$('stim').textContent=e.message;}}
for(const id of ['mode','time','frequency','pulse'])$(id).addEventListener('input',update);update();
$('export').onclick=()=>{const data=exportStoryboard({title:'Demonstração educacional',scenes:[{duration:10,narration:'Exemplo de movimento e estimulação.',visual:'Demonstração a capturar'}]});const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='storyboard.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
window.addEventListener('pagehide',stop);
