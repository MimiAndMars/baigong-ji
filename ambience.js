// Local music, independent of the table render cycle and the server's clock.
import {getTurnSpeed,setTurnSpeed} from './turns.js'

const tracks = [['dukou','渡口闲弈'], ['songfeng','松风对弈']]
const speeds = [['slow','慢速'],['standard','标准'],['fast','快速'],['off','关闭']]
const read=key=>{try{return localStorage.getItem('gem.'+key)}catch{return null}}
function save(key,value){try{localStorage.setItem('gem.'+key,value)}catch{}}
let volume=Number(read('volume')??32)
if (!Number.isFinite(volume)||volume<0||volume>100) volume=32
let track=read('track')==='songfeng'?'songfeng':'dukou'
let enabled=read('music')!=='off'
let ctx,gain,source,pending,started=false,err=''

function volumeTo(v) {
  if(!gain)return
  gain.gain.setTargetAtTime(v/100,ctx.currentTime,.055)
}
function stop(){
  if(source){
    volumeTo(0)
    source.stop(ctx.currentTime+.2)
    source=null
  }
}
function status(message){
  err=message
  const note=document.querySelector('#sound-status')
  if(note)note.textContent=message
}
async function sync(){
  if(!started||!enabled||document.hidden||source||pending)return
  if(!window.AudioContext)return status('当前浏览器不支持配乐播放。')
  const id=track
  pending=id
  try{
    ctx ||= new AudioContext()
    if (ctx.state!=='running') await ctx.resume()
    const file=await fetch('audio-'+id+'.mp3')
    if(!file.ok)throw Error('music')
    const buffer=await ctx.decodeAudioData(await file.arrayBuffer())
    if(!enabled||track!==id)return
    gain=ctx.createGain()
    gain.gain.value=0
    gain.connect(ctx.destination)
    source=ctx.createBufferSource()
    source.buffer=buffer
    source.loop=true
    source.connect(gain)
    source.start()
    volumeTo(volume)
    status('')
  }catch{
    source=null
    status('配乐未载入，请再次选择曲目。')
  }finally{
    pending=null
    if(track!==id) sync()
  }
}

export function startMusic(){
  started=true
  if(enabled) {
    if(ctx?.state==='suspended'||ctx?.state==='interrupted')ctx.resume().catch(()=>{})
    if(!err)sync()
  }
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)ctx?.suspend().catch(()=>{})
  else if(started&&enabled){ctx?.resume().catch(()=>{});sync()}
})

export function preferencePanel(s){
  const choice=(key,value,title,selected)=>`<button data-option="${key}" value="${value}" aria-pressed="${selected}">${title}</button>`
  return `<div class="preferences">
    <div role="group" aria-labelledby="tempo-label"><span id="tempo-label">回合动画</span><div>${speeds.map(([id,name])=>choice('tempo',id,name,id===getTurnSpeed())).join('')}</div></div>
    <div role="group" aria-labelledby="track-label"><span id="track-label">背景音乐</span><div>${tracks.map(([id,name])=>choice('track',id,name,enabled&&track===id)).join('')}${choice('track','off','关闭',!enabled)}</div></div>
    <label><span>配乐音量</span><input type="range" min="0" max="100" value="${volume}" id="music-volume" aria-label="配乐音量"><output>${volume}%</output></label>
    <div role="group" aria-labelledby="sfx-label"><span id="sfx-label">点击音效</span><div>${choice('sfx','on','开启',s.sound)}${choice('sfx','off','关闭',!s.sound)}</div></div>
    <small id="sound-status" role="status">${err}</small></div>`
}
export function setPreference(s,button){
  const key=button.dataset.option,v=button.value
  if(key==='tempo')setTurnSpeed(v)
  if(key==='track'){
    enabled=v!=='off'
    save('music',enabled?'on':'off')
    if(!enabled||v!==track)stop()
    if(enabled){track=v;save('track',track)}
    status('')
    startMusic()
  }
  if(key==='sfx'){
    s.sound=v==='on'
    save('sfx',v)
  }
  for(const b of button.parentElement.children)b.setAttribute('aria-pressed',String(b===button))
}
document.addEventListener('input',e=>{
  if(e.target.id!=='music-volume')return
  volume=e.target.valueAsNumber
  e.target.nextElementSibling.textContent=volume+'%'
  save('volume',volume)
  volumeTo(volume)
})
