const {JSDOM}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync(''+require('path').join(__dirname,'../www/')+'index.html','utf8');
let pass=0,fail=0;const ok=(c,m,x)=>{if(c)pass++;else{fail++;console.log('FAIL',m,x===undefined?'':x)}};
const RESET=+html.match(/LEADERBOARD_RESET_AT=(\d+)/)[1];
const T=JSON.parse(fs.readFileSync(require('path').join(__dirname,'../www/tuning.json'),'utf8')).cfg;
const sl=ms=>new Promise(r=>setTimeout(r,ms));
let lastWin=null;
function load(mode,game,extra){if(lastWin){try{lastWin.close()}catch(e){}}let ev=[],errs=[];
  const dom=new JSDOM(html,{url:'http://localhost/',runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){
    if(mode)w.localStorage.setItem('ufs_mode',mode);
    if(game)w.localStorage.setItem('ufs_games',JSON.stringify({[mode]:Object.assign({v:1,score:0,level:1,drops:5,dropsMax:5,meter:0,dead:false,won:false},game)}));
    if(extra)extra(w);
    const P=()=>({setValueAtTime(){},exponentialRampToValueAtTime(){},value:0});
    const node=()=>{const n={connect(){},stop(){},frequency:P(),gain:P(),Q:P(),type:''};n.start=()=>ev.push(n.type);return n};
    w.AudioContext=class{constructor(){this.state='running';this.currentTime=0;this.sampleRate=8000;this.destination={}}
      createGain(){return node()}createOscillator(){return node()}createBiquadFilter(){return node()}
      createBufferSource(){const s=node();s.start=()=>ev.push('noise');return s}createBuffer(c,n){return{getChannelData:()=>new Float32Array(n)}}resume(){}};
    w.addEventListener('error',e=>errs.push(e.message));}});
  lastWin=dom.window; return {w:dom.window,d:dom.window.document,ev,errs};}
const E=0,G=['b',0],n=v=>['n',v];
const empty=()=>Array.from({length:7},()=>[E,E,E,E,E,E,E]);
const key=(L,k)=>L.d.dispatchEvent(new L.w.KeyboardEvent('keydown',{key:k,bubbles:true}));
const dropAt=async(L,c)=>{for(let i=0;i<7;i++)key(L,'ArrowLeft');for(let i=0;i<c;i++)key(L,'ArrowRight');key(L,'ArrowDown');await sl(3500)};
const saved=(L,m)=>JSON.parse(L.w.localStorage.getItem('ufs_games'))[m];
(async()=>{
  // 1. loads, tabs, sound button no longer hides views
  let L=load(); await sl(200);
  ok(L.errs.length===0,'no page errors',L.errs);
  L.d.getElementById('snd').click();
  ok(!L.d.getElementById('v-play').hidden,'Sound button keeps the board visible');
  ok(L.d.getElementById('snd').textContent==='Sound: Off','sound toggles off');
  L.d.querySelector('[data-t="sounds"]').click();
  const rows=L.d.querySelectorAll('#sndlist .srow');
  ok(rows.length===15,'15 sound moments listed',rows.length);
  ok(L.d.getElementById('v-play').hidden&&!L.d.getElementById('v-sounds').hidden,'Sounds tab shows');
  const opts=[...L.d.querySelectorAll('#sndlist select')].map(s=>s.options.length); ok(opts.every(n=>n>=3),'every moment has 3+ choices incl None',opts.join(','));
  ok(opts.every(n=>n>=6),'every moment has 6+ choices incl None (Dec 6 sound pack)',opts.join(','));
  { // every variant of every moment plays without throwing and schedules audio
    const bad=[]; for(const sel of L.d.querySelectorAll('#sndlist select')){ for(const o of [...sel.options]){ if(o.value==='none')continue;
      const n0=L.ev.length; sel.value=o.value; sel.dispatchEvent(new L.w.Event('change',{bubbles:true})); if(L.ev.length===n0)bad.push(sel.dataset.ev+':'+o.value); } }
    ok(bad.length===0,'every sound variant plays',bad.join(','));
    L.w.localStorage.removeItem('ufs_sfx'); }
  { const fs2=L.d.getElementById('fxsel'); ok(fs2&&fs2.value==='auto','Animations setting defaults to Auto',fs2&&fs2.value);
    fs2.value='reduced'; fs2.dispatchEvent(new L.w.Event('change',{bubbles:true})); ok(L.w.localStorage.getItem('ufs_fx')==='reduced','Animations setting saved');
    L.w.localStorage.removeItem('ufs_fx'); }
  // preview plays even while muted, choice persists
  let before=L.ev.length; L.d.querySelector('[data-play="blast"]').click(); ok(L.ev.length>before,'Play button previews sound');
  const sel=L.d.querySelector('select[data-ev="pop"]'); sel.value='marimba'; sel.dispatchEvent(new L.w.Event('change',{bubbles:true}));
  ok(JSON.parse(L.w.localStorage.getItem('ufs_sfx')).pop==='marimba','pick saved');
  const s2=L.d.querySelector('select[data-ev="drop"]'); s2.value='none'; s2.dispatchEvent(new L.w.Event('change',{bubbles:true}));
  L.d.getElementById('sndreset').click(); ok(L.w.localStorage.getItem('ufs_sfx')==='{}','reset clears picks');
  // play every variant of every event once (catches synth errors)
  const vm=L.w; const cnt=L.ev.length; let tried=0;
  for(const s of L.d.querySelectorAll('#sndlist select')){for(const o of s.options){s.value=o.value;s.dispatchEvent(new vm.Event('change',{bubbles:true}));tried++}}
  ok(L.errs.length===0,'all '+tried+' variants play without errors',L.errs); ok(L.ev.length>cnt+100,'variants produced audio',L.ev.length-cnt);
  for(const t of ['play','scores','info','sounds']){L.d.querySelector(`[data-t="${t}"]`).click();ok(!L.d.getElementById('v-'+t).hidden,'tab '+t)}
  ok(!/power-up|Use power|explosion/i.test(L.d.getElementById('v-info').textContent),'Info text updated');

  { const m=html.match(/var DEF=(\{[^;]*\});/); const D=new Function('return '+m[1])();
    ok(JSON.stringify(D)===JSON.stringify(T),'DEF in index.html matches tuning.json'); }
  // 1b. baked-in sound defaults
  { const want={drop:'tick',pop:'marimba',crack:'crunch',snap:'twig',chain:'bell',round:'fanfare',rise:'slide',clear:'chord',ready:'ding',blast:'zap',nope:'bonk',over:'gong',win:'sparkle',record:'chime',ui:'click'};
    const F=load(); await sl(200); F.d.querySelector('[data-t="sounds"]').click(); const bad=Object.keys(want).filter(k=>F.d.querySelector('select[data-ev="'+k+'"]').value!==want[k]); ok(bad.length===0,'sound defaults are Ramon\'s picks',bad.join(',')); }
  // 1c. several discs popping at once play one chord, not one pop per disc
  { const g=empty(); g[6][0]=n(4); g[6][1]=n(4); g[6][2]=n(4); g[6][6]=n(7);
    const C=load('easy',{grid:g,queue:[4,4,4,4]}); await sl(200);
    { const w=C.w,A=w.AudioContext; w.AudioContext=class extends A{createOscillator(){const o=super.createOscillator();o.start=t=>(w.__st=w.__st||[]).push(t);return o}} }
    await dropAt(C,3);
    const st=(C.w.__st||[]).slice(1);   // [0] = the landing tick (scheduled +0.18); the rest are the pop
    const sv=saved(C,'easy'); ok(sv.grid.flat().filter(x=>x).length===1,'the four 4s popped',sv.grid.flat().filter(x=>x).length);
    ok(st.length>0&&Math.max(...st)<0.06,'4-disc pop is one chord (all voices start within 50 ms)',st.map(x=>x.toFixed(3)).join(',')); }
  ok(/\*\{-webkit-tap-highlight-color:transparent\}/.test(html)&&/#board\{-webkit-user-select:none/.test(html),'no whole-board tap flash (tap highlight off on the board)');
  // 2. chain carries over the round end
  let g=empty(); g[6][0]=n(2);
  L=load('normal',{grid:g,queue:[1,1,1,1],drops:1}); await sl(200);
  await dropAt(L,6);
  let sv=saved(L,'normal');
  ok(sv.level===2,'round advanced',sv.level);
  ok(sv.score===T.roundBonus+T.perDisc*(1*T.chainMult[0]+2*T.chainMult[1]),'post-rise pop scored as chain x2 (carry kept)',sv.score);
  // and a round with no pops before the rise starts at chain 1
  g=empty(); g[6][0]=n(2);
  L=load('normal',{grid:g,queue:[5,5,5,5],drops:1}); await sl(200);
  await dropAt(L,6); sv=saved(L,'normal');
  ok(sv.score===T.roundBonus+2*T.perDisc*T.chainMult[0],'no carry when the last drop popped nothing',sv.score);

  // 3. Full Number Blast no longer clears an area
  g=empty(); g[5][0]=n(2); g[6][0]=n(2); g[5][1]=n(6); g[6][1]=n(6);
  L=load('easy',{grid:g,queue:[7,7,7,7]}); await sl(200);
  await dropAt(L,6); sv=saved(L,'easy');
  const left=sv.grid.flat().filter(x=>x).length;
  ok(left===3,'the 6s survive next to a 2-2 blast (3 discs left)',left);
  ok(sv.score===2*2*T.perDisc*T.chainMult[0],'no blast bonus: 2 discs x 2 x perDisc x chain 1',sv.score);

  // 4. Area-style Power Blast (blastPick 0, via test tuning): preview, move, fire, meter to 0
  g=empty(); for(let c=0;c<7;c++){g[6][c]=n(7);g[5][c]=n(6)} g[4][3]=n(5);
  L=load('easy',{grid:g,queue:[4,4,4,4],meter:(T.thresholds[2]+T.thresholds[3])/2},w=>w.localStorage.setItem('ufs_cfg_dev',JSON.stringify(Object.assign({},T,{blastPick:0})))); await sl(200);   // tier 3 (3x3), from tuning.json
  ok(new RegExp(T.blastW[2]+'×'+T.blastH[2]+' blast').test(L.d.getElementById('pname').textContent),'meter shows the level-3 shape from tuning.json',L.d.getElementById('pname').textContent);
  const ub=L.d.getElementById('usep'); ok(ub.textContent==='Power Blast'&&!ub.disabled,'button reads Power Blast');
  ub.click(); await sl(20);
  ok(ub.textContent==='Blast!'&&!L.d.getElementById('cancelp').hidden,'aim mode: Blast! + Cancel');
  let tg=L.d.querySelectorAll('.disc.tgt').length; ok(tg===1,'preview marks the 1 disc in the 3x3 at the centre',tg);
  // cancel keeps meter
  L.d.getElementById('cancelp').click(); ok(L.d.querySelectorAll('.disc.tgt').length===0&&L.d.getElementById('pname').textContent.includes(Math.floor((T.thresholds[2]+T.thresholds[3])/2).toLocaleString()),'cancel keeps the charge',L.d.getElementById('pname').textContent);
  ub.click(); await sl(20);
  // move with arrow keys to bottom-left corner, then a tap on the board moves it too
  for(let i=0;i<5;i++){key(L,'ArrowDown');key(L,'ArrowLeft')}
  tg=L.d.querySelectorAll('.disc.tgt').length; ok(tg===6,'moved to bottom-left: 2 rows x 2 cols in reach clamps to 3x3 => 6? ',tg);
  const tgt=[...L.d.querySelectorAll('.disc.tgt')].length;
  key(L,'Enter'); await sl(1500);
  sv=saved(L,'easy');
  ok(sv.meter===0,'firing spends the whole meter',sv.meter);
  ok(L.d.getElementById('usep').disabled&&L.d.getElementById('usep').textContent==='Power Blast','button back to idle');
  console.log('targets at corner:',tgt,'discs left:',sv.grid.flat().filter(x=>x).length,'score:',sv.score);
  ok(L.errs.length===0,'no errors during blast',L.errs);

  // 4c. Pick-style Power Blast (blastPick 1, Dec 6): level N breaks up to N discs the player taps
  { const g2=empty(); for(let c=0;c<7;c++){g2[6][c]=n(7);g2[5][c]=n(6)} g2[4][3]=n(5);
    const L2=load('easy',{grid:g2,queue:[4,4,4,4],meter:(T.thresholds[1]+T.thresholds[2])/2},w=>w.localStorage.setItem('ufs_cfg_dev',JSON.stringify(Object.assign({},T,{blastPick:1})))); await sl(200);   // level 2
    ok(/2 blasts ready/.test(L2.d.getElementById('pname').textContent),'meter names the 2-disc blast',L2.d.getElementById('pname').textContent);
    const ub2=L2.d.getElementById('usep'); ub2.click(); await sl(20);
    ok(L2.d.querySelectorAll('.disc.tgt').length===0,'nothing picked yet');
    key(L2,'Enter'); await sl(50); ok(saved(L2,'easy').meter>0&&ub2.textContent==='Blast!','Blast! with no picks does nothing');
    // keyboard cursor starts at row 3 col 3: down 1 = the 5 at (4,3); Space picks it, then (5,0) and try a third
    key(L2,'ArrowDown'); key(L2,' ');
    for(let i=0;i<3;i++)key(L2,'ArrowLeft'); key(L2,'ArrowDown'); key(L2,' ');
    key(L2,'ArrowRight'); key(L2,' ');
    ok(L2.d.querySelectorAll('.disc.tgt').length===2,'picks capped at the level (2)',L2.d.querySelectorAll('.disc.tgt').length);
    key(L2,'ArrowLeft'); key(L2,' '); ok(L2.d.querySelectorAll('.disc.tgt').length===1,'Space on a picked disc unpicks it');
    key(L2,' '); ok(L2.d.querySelectorAll('.disc.tgt').length===2,'and picks it again');
    key(L2,'Enter'); await sl(1500); const s2=saved(L2,'easy');
    ok(s2.meter<T.thresholds[0],'using both blasts empties the meter (only pops after it recharge it)',s2.meter);
    ok(s2.grid[4][3]===0&&s2.grid[0].every(x=>!x),'the picked 5 is gone',JSON.stringify(s2.grid));
    ok(s2.grid.flat().filter(x=>x).length<=13,'two discs broken (plus any pops after)',s2.grid.flat().filter(x=>x).length);
    ok(L2.errs.length===0,'no errors during pick blast',L2.errs); }
  { const g3=empty(); for(let c=0;c<7;c++){g3[6][c]=n(7);g3[5][c]=n(6)} g3[4][3]=n(5);
    const m3=T.thresholds[2]-25000;   // 2 blasts, 25k short of the 3rd
    const L3=load('easy',{grid:g3,queue:[4,4,4,4],meter:m3},w=>w.localStorage.setItem('ufs_cfg_dev',JSON.stringify(Object.assign({},T,{blastPick:1})))); await sl(200);
    L3.d.getElementById('usep').click(); await sl(20); key(L3,'ArrowDown'); key(L3,' '); key(L3,'Enter'); await sl(1500);
    const s3=saved(L3,'easy');
    ok(s3.grid[4][3]===0,'one blast broke the picked disc');
    ok(s3.meter>=T.thresholds[0]&&s3.meter<T.thresholds[1],'using 1 of 2 blasts drops the meter to the start of level 1 (plus any pops after)',s3.meter);
    ok(/1 blast ready/.test(L3.d.getElementById('pname').textContent),'1 blast left',L3.d.getElementById('pname').textContent); }

  // 4b. S-10 rules (Dec 6): gray discs take two breaks in Easy too; each chain step (2+) earns +1 drop this round
  g=empty(); g[6][0]=G;
  L=load('easy',{grid:g,queue:[2,2,2,2]}); await sl(200);
  await dropAt(L,1); sv=saved(L,'easy');   // the 2 lands beside the gray disc: row run 2 -> pops at chain step 1
  ok(sv.grid[6][0]&&sv.grid[6][0][0]==='c','Easy: one break only cracks a gray disc',JSON.stringify(sv.grid[6][0]));
  ok(sv.drops===4&&(sv.chains|0)===0,'a pop without a chain earns no extra move','drops '+sv.drops+' chains '+sv.chains);
  g=empty(); g[6][0]=n(3); g[5][0]=n(3); g[6][1]=n(7);
  const CM=Math.max(1,T.chainMoves|0);   // start one chain short of the Nth, so this chain step earns the move
  L=load('easy',{grid:g,queue:[7,7,7,7],chains:CM-1}); await sl(200);
  await dropAt(L,2); sv=saved(L,'easy');   // row 6 = 3,7,7: the bottom 3 pops, the 3 above falls in and pops at chain step 2
  ok(sv.grid[6][0]===0&&sv.grid[5][0]===0,'two-step chain cleared column 0',JSON.stringify(sv.grid.map(r=>r[0])));
  ok(sv.drops===5-1+(T.chainMoves>0?1:0)&&sv.chains===CM,'the Nth chain step earns +1 move (5 - 1 drop + 1)','drops '+sv.drops+' chains '+sv.chains);
  ok(L.d.getElementById('prog').style.height==='100%','moves bar caps at 100%',L.d.getElementById('prog').style.height);
  if(T.chainMoves>1){ g=empty(); g[6][0]=n(3); g[5][0]=n(3); g[6][1]=n(7);
    L=load('easy',{grid:g,queue:[7,7,7,7],chains:0}); await sl(200); await dropAt(L,2); sv=saved(L,'easy');
    ok(sv.drops===4&&sv.chains===1,'a chain step that is not the Nth earns nothing','drops '+sv.drops+' chains '+sv.chains); }
  g=empty(); g[6][0]=n(3); g[5][0]=n(3); g[6][1]=n(7);
  L=load('hard',{grid:g,queue:[7,7,7,7],chains:CM-1}); await sl(200);
  await dropAt(L,2); sv=saved(L,'hard');
  ok(sv.grid[6][0]===0&&sv.drops===4,'Difficult: chains earn no extra moves','drops '+sv.drops);

  // 5. new: tuning tab gone, Sound in mode row, widths, leaderboard reset, test tuning, Excel shapes
  L=load(null,null,w=>{w.localStorage.setItem('ufs_scores',JSON.stringify([{s:999,r:3,d:RESET-1e8,m:'easy',n:'OLD'},{s:5,r:1,d:RESET+1000,m:'easy'}]))}); await sl(200);
  ok(!L.d.querySelector('[data-t="tune"]')&&!L.d.getElementById('v-tune'),'Tuning tab removed from the game');
  ok(L.d.querySelectorAll('.tabs button').length===4,'4 tabs: Play, High scores, Sounds, Info');
  ok(L.d.getElementById('snd').parentElement.id==='modes','Sound button sits in the mode row');
  const m0=L.w.localStorage.getItem('ufs_mode'); L.d.getElementById('snd').click(); ok(L.w.localStorage.getItem('ufs_mode')===m0&&!L.d.getElementById('v-play').hidden,'Sound button does not change mode or view');
  const gw=L.d.documentElement.style.getPropertyValue('--gw'); ok(gw===L.d.getElementById('side').style.width,'header width var equals game width',gw+' vs '+L.d.getElementById('side').style.width);
  const sc=JSON.parse(L.w.localStorage.getItem('ufs_scores')); ok(sc.length===1&&sc[0].s===5,'old leaderboard scores cleared, newer kept',JSON.stringify(sc));
  ok(L.d.getElementById('best').textContent==='5','Best reflects the reset',L.d.getElementById('best').textContent);
  L=load('easy',null,w=>{w.localStorage.setItem('ufs_cfg_dev',JSON.stringify({dropsPerRound:3,blastW:[1,2,3,4,5,6,7],blastH:[1,1,1,1,1,1,7]}))}); await sl(200);
  ok(/TEST TUNING ON/.test(L.d.getElementById('modedesc').textContent),'test tuning badge shows');
  ok(L.d.getElementById('prog').style.height==='100%','game started under test tuning');
  L.d.getElementById('again'); 
  console.log('pass',pass,'fail',fail);process.exit(0)})();
