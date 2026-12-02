const {JSDOM}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync(''+require('path').join(__dirname,'../www/')+'tune.html','utf8');let errs=[];
const dom=new JSDOM(html,{url:'http://localhost/tune.html',runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){w.fetch=()=>Promise.resolve({ok:true,json:()=>Promise.resolve(JSON.parse(fs.readFileSync(''+require('path').join(__dirname,'../www/')+'tuning.json','utf8')))});w.addEventListener('error',e=>errs.push(e.message))}});
setTimeout(()=>{const d=dom.window.document;
 console.log('admin errors:',errs.length,'| src:',d.getElementById('src').textContent,'| shapes:',d.querySelectorAll('.shape').length,'| level3:',d.querySelectorAll('.shape b')[2].textContent,'| lit cells L3:',d.querySelectorAll('.shape')[2].querySelectorAll('i.on').length);
 const inp=d.querySelector('input[data-k="blastH"][data-i="2"]');inp.value='3';inp.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
 console.log('after edit L3:',d.querySelectorAll('.shape b')[2].textContent,'json has blastH[2]=3:',JSON.parse(d.getElementById('json').value).cfg.blastH[2]===3);
 d.getElementById('test').click();console.log('test saved:',!!dom.window.localStorage.getItem('ufs_cfg_dev'));process.exit(0)},300);
