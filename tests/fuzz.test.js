const {JSDOM}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync(''+require('path').join(__dirname,'../www/')+'index.html','utf8');const sl=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{let tot={drops:0,blasts:0,games:0,errs:[]};
for(const mode of ['easy','normal','hard']){
  const dom=new JSDOM(html,{url:'http://localhost/',runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){
    w.localStorage.setItem('ufs_mode',mode);
    w.localStorage.setItem('ufs_cfg_dev',JSON.stringify({thresholds:[100,200,400,800,1600,3200,6400]}));   // charge fast so blasts happen
    w.setTimeout=((st)=>(f,ms,...a)=>st(f,Math.min(ms||0,5),...a))(w.setTimeout);   // speed up animations
    w.addEventListener('error',e=>tot.errs.push(mode+': '+e.message));}});
  const w=dom.window,d=w.document,key=k=>d.dispatchEvent(new w.KeyboardEvent('keydown',{key:k,bubbles:true}));
  await sl(100);
  for(let i=0;i<250;i++){
    if(d.getElementById('over').classList.contains('on')){tot.games++;d.getElementById('again').click();await sl(10)}
    const ub=d.getElementById('usep');
    if(!ub.disabled&&Math.random()<.5){ub.click();for(let k=0;k<3;k++)key(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'][Math.floor(Math.random()*4)]);key('Enter');tot.blasts++;await sl(120);continue}
    for(let k=0;k<Math.floor(Math.random()*7);k++)key(Math.random()<.5?'ArrowLeft':'ArrowRight');
    key('ArrowDown');tot.drops++;await sl(120);
  }
  if(mode==='hard')console.log('hard power panel hidden:',d.getElementById('powerpanel').hidden);
}
console.log(JSON.stringify(tot));process.exit(0)})();
