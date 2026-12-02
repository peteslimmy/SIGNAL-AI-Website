{
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;

/* menus */
const navEl=document.getElementById('nav'),burger=document.getElementById('burger');
burger.addEventListener('click',()=>{const o=navEl.classList.toggle('open');burger.setAttribute('aria-expanded',String(o));});
for(const a of document.querySelectorAll('.mnav a'))a.addEventListener('click',()=>{navEl.classList.remove('open');burger.setAttribute('aria-expanded','false');});
for(const d of document.querySelectorAll('.dd')){const b=d.querySelector('button');b.addEventListener('click',()=>{const o=d.classList.toggle('open');b.setAttribute('aria-expanded',String(o));});d.addEventListener('mouseleave',()=>{d.classList.remove('open');b.setAttribute('aria-expanded','false');});}

/* revenue chain: switches by itself while on screen; a click pauses it for a while */
const flow=document.getElementById('flow'),tL=document.getElementById('tLeak'),tS=document.getElementById('tSeal'),nE=document.getElementById('leakN'),nT=document.getElementById('leakT');
const joints=[...flow.querySelectorAll('.jn')];
let sealed=false,stagger=[],userAt=0,revTimer=0;
const setRev=(s,instant)=>{
  sealed=s;stagger.forEach(clearTimeout);stagger=[];
  tL.setAttribute('aria-pressed',String(!s));tS.setAttribute('aria-pressed',String(s));
  nT.textContent=s?'open leakage points: every stage tracked and reconciled':'open leakage points in the revenue chain';
  const order=s?joints:[...joints].reverse();
  order.forEach((j,i)=>{const go=()=>{j.classList.toggle('ok',s);nE.textContent=String(joints.filter(x=>!x.classList.contains('ok')).length);};if(instant||RM)go();else stagger.push(setTimeout(go,i*380));});
};
tL.addEventListener('click',()=>{userAt=Date.now();setRev(false,true);});
tS.addEventListener('click',()=>{userAt=Date.now();setRev(true);});
const revTick=()=>{if(document.hidden||Date.now()-userAt<12000)return;setRev(!sealed);};
const revSec=document.getElementById('revenue');
const rio=new IntersectionObserver(es=>{clearInterval(revTimer);revTimer=0;if(es[0].isIntersecting&&!RM){revTimer=setInterval(revTick,4200);}});
rio.observe(revSec);

/* contact form: posts to the server, which stores the message and emails the team */
const form=document.getElementById('cform'),fmsg=document.getElementById('fmsg');
form.addEventListener('submit',async e=>{
  e.preventDefault();
  fmsg.classList.remove('err');
  if(!form.reportValidity())return;
  const btn=form.querySelector('button[type=submit]');
  btn.disabled=true;fmsg.textContent='Sending…';
  try{
    const r=await fetch('/api/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(form)))});
    const j=await r.json().catch(()=>({}));
    if(r.ok){form.reset();fmsg.textContent=j.message||'Thank you. Your message has been sent.';}
    else{fmsg.classList.add('err');fmsg.textContent=j.error||'Sorry, your message could not be sent. Please try again.';}
  }catch(err){fmsg.classList.add('err');fmsg.textContent='Network problem. Check your connection and try again.';}
  btn.disabled=false;
});

/* agent console: workflow graph + interactive terminal */
{
const SC={
  revenue:{cmd:'signal run revenue-assurance --state demo',
    nodes:['Tax records','Planner agent','Data agent','Compliance agent','Risk model','Officer approval','Bills issued'],
    subs:['12,480 new rows','sets the goal','matches registry','checks the law','scores accounts','human in the loop','billing system'],
    steps:[[0,'m','loading 12,480 taxpayer records … done'],[1,'m','planner: goal = find unbilled and under-assessed obligations'],[2,'m','data-agent: matched 11,902 records to the business registry'],[3,'m','compliance-agent: checked rates against the revenue law schedule … ok'],[4,'warn','risk-model: flagged 578 under-assessed accounts'],[5,'ask','issue 578 corrected bills?'],[6,'m','billing: 578 corrected bills generated and queued'],[-1,'ok','✓ done · every step written to the audit log']],
    reject:'officer rejected: bills held, notes sent back to the planner'},
  payments:{cmd:'signal run fraud-triage --stream card-payments',
    nodes:['Payment stream','Planner agent','Pattern agent','KYC agent','Fraud model','Analyst review','Payments released'],
    subs:['3,214 tx a minute','sets the goal','spots odd flows','verifies identity','scores risk','human in the loop','settlement'],
    steps:[[0,'m','streaming card payments · 3,214 transactions a minute'],[1,'m','planner: goal = stop fraud without blocking good customers'],[2,'m','pattern-agent: 41 transactions show velocity or location anomalies'],[3,'m','kyc-agent: 33 match verified customers, 8 do not'],[4,'warn','fraud-model: 8 transactions held, risk score above 0.9'],[5,'ask','block 8 transactions and notify the bank?'],[6,'m','settlement: 3,206 payments released, 8 blocked, customers notified'],[-1,'ok','✓ done · each decision explained and logged for audit']],
    reject:'analyst rejected: transactions released, feedback sent to the model'},
  health:{cmd:'signal run claims-review --batch today',
    nodes:['New claims','Planner agent','Document agent','Policy agent','Anomaly model','Medical officer','Claims settled'],
    subs:['940 submitted','sets the goal','reads the forms','checks cover','finds outliers','human in the loop','payments'],
    steps:[[0,'m','received 940 insurance claims with scanned documents'],[1,'m','planner: goal = settle valid claims fast, route doubtful ones'],[2,'m','document-agent: read diagnosis, procedure and cost from 940 forms'],[3,'m','policy-agent: 902 claims covered, 38 need a cover check'],[4,'warn','anomaly-model: 6 claims priced far above the tariff'],[5,'ask','settle 896 claims and query 44?'],[6,'m','payments: 896 claims settled, 44 returned with reasons'],[-1,'ok','✓ done · patient data masked in every log line']],
    reject:'medical officer rejected: batch held for manual review'}
};
const ORDER=['revenue','payments','health'];
const HELP=['commands:','  run revenue     revenue leakage check for a state','  run payments    real-time payment fraud triage','  run health      insurance claims review','  approve         approve a pending step','  reject          reject a pending step','  about           what Signal AI does','  contact         how to reach us','  clear           clear the screen'];
const EDGES=[[0,1],[1,2],[1,3],[1,4],[2,5],[3,5],[4,5],[5,6]];
const LH=[[.08,.5],[.28,.5],[.5,.16],[.5,.5],[.5,.84],[.72,.5],[.92,.5]],LV=[[.5,.07],[.5,.26],[.17,.49],[.5,.49],[.83,.49],[.5,.72],[.5,.93]];
const graph=document.getElementById('graph'),svgE=document.getElementById('edges'),term=document.getElementById('term'),tin=document.getElementById('tin'),cstat=document.getElementById('cstat'),appr=document.getElementById('appr'),con=document.getElementById('console'),stage=document.getElementById('stage');
const scenBtns=[...document.querySelectorAll('.scen button')];
const nodeEls=[];for(let i=0;i<7;i++){const d=document.createElement('div');d.className='node';d.append(document.createElement('span'),document.createElement('small'));graph.appendChild(d);nodeEls.push(d);}
const edgeEls=EDGES.map(()=>{const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('class','edge');svgE.appendChild(p);return p;});
let lastW=-1,raf=0;
const layout=()=>{raf=0;const W=graph.clientWidth;if(!W||W===lastW)return;lastW=W;const vert=W<520,H=vert?480:230;graph.classList.toggle('vert',vert);const L=vert?LV:LH,nw=vert?Math.min(150,(W-16)/3-8):Math.min(140,W*.19);graph.style.setProperty('--nw',nw+'px');nodeEls.forEach((n,i)=>{n.style.left=L[i][0]*100+'%';n.style.top=L[i][1]*100+'%';});EDGES.forEach(([a,b],k)=>{const x1=L[a][0]*W,y1=L[a][1]*H,x2=L[b][0]*W,y2=L[b][1]*H,m=vert?(y1+y2)/2:(x1+x2)/2;edgeEls[k].setAttribute('d',vert?`M${x1},${y1} C${x1},${m} ${x2},${m} ${x2},${y2}`:`M${x1},${y1} C${m},${y1} ${m},${y2} ${x2},${y2}`);});};
const gro=new ResizeObserver(()=>{if(!raf)raf=requestAnimationFrame(layout);});gro.observe(graph);layout();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const print=(cls,txt)=>{const d=document.createElement('div');d.className='ln '+cls;d.textContent=txt;term.appendChild(d);while(term.children.length>90)term.firstChild.remove();term.scrollTop=term.scrollHeight;return d;};
const done=new Set();
const setScen=k=>{const s=SC[k];done.clear();nodeEls.forEach((n,i)=>{n.firstChild.textContent=s.nodes[i];n.lastChild.textContent=s.subs[i];n.className='node';});edgeEls.forEach(e=>e.setAttribute('class','edge'));scenBtns.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.s===k)));};
const act=n=>{nodeEls[n].classList.add('on');EDGES.forEach(([a,b],k)=>{if(b===n&&done.has(a))edgeEls[k].setAttribute('class','edge on');});};
const fin=n=>{nodeEls[n].classList.remove('on','wait');nodeEls[n].classList.add('done');done.add(n);EDGES.forEach(([a,b],k)=>{if(b===n&&done.has(a))edgeEls[k].setAttribute('class','edge done');});};
let runId=0,waiting=null,touched=false,cur='revenue';
const decide=ok=>{if(!waiting)return false;const w=waiting;waiting=null;appr.hidden=true;cstat.textContent=ok?'Approved. Continuing…':'Rejected by the reviewer.';w(ok);return true;};
const next=async id=>{if(touched||RM)return;await sleep(5000);if(id!==runId||touched)return;run(ORDER[(ORDER.indexOf(cur)+1)%3]);};
const run=async k=>{
  const id=++runId;cur=k;waiting=null;appr.hidden=true;setScen(k);const s=SC[k];
  if(term.children.length)print('dim','');
  const line=print('c','');
  if(RM)line.textContent=s.cmd;else for(let i=1;i<=s.cmd.length;i++){if(id!==runId)return;line.textContent=s.cmd.slice(0,i);await sleep(16);}
  cstat.textContent='Agent running…';const t0=performance.now();
  for(const [n,cls,txt] of s.steps){
    await sleep(RM?120:720);if(id!==runId)return;
    if(n>=0)act(n);
    if(cls==='ask'){
      nodeEls[n].classList.add('wait');print('ask','? approval needed: '+txt);cstat.textContent='Approval needed: '+txt;appr.hidden=false;
      const ok=await new Promise(res=>{waiting=res;if(!touched&&!RM)setTimeout(()=>{if(waiting===res&&id===runId){print('dim','(auto-approved in the demo because nobody is at the keyboard)');decide(true);}},2800);});
      if(id!==runId)return;
      if(!ok){nodeEls[n].classList.remove('on','wait');nodeEls[n].classList.add('rej');print('err','✗ '+s.reject);cstat.textContent='Stopped by the reviewer. Nothing was changed.';return;}
      print('ok','✓ approved by a person');
    }else print(cls,(n>=0?'› ':'')+txt);
    if(n>=0)fin(n);
  }
  cstat.textContent='Finished in '+((performance.now()-t0)/1000).toFixed(1)+'s. Type help to try it yourself.';
  next(id);
};
const command=raw=>{const [a,b]=raw.toLowerCase().split(/\s+/);
  if(a==='help')HELP.forEach(l=>print('m',l));
  else if(a==='run'){const k=b==='fraud'?'payments':b==='claims'?'health':b;if(SC[k])run(k);else print('err','unknown workflow. try: run revenue, run payments or run health');}
  else if(a==='approve'||a==='reject'){if(!decide(a==='approve'))print('m','nothing is waiting for approval');}
  else if(a==='clear')term.textContent='';
  else if(a==='about')print('m','Signal AI builds AI agents, payment systems and revenue platforms for enterprises and governments in Nigeria, Africa and beyond. Every project starts with a gap analysis.');
  else if(a==='contact')print('m','14 Dako Close, Mabushi, Abuja · www.signalai.com.ng · or use the form at the bottom of this page');
  else if(a==='status')print('m',cstat.textContent);
  else print('err','command not found: '+a+'. type help');};
document.getElementById('prompt').addEventListener('submit',e=>{e.preventDefault();const v=tin.value.trim();tin.value='';if(!v)return;touched=true;print('c',v);command(v);});
scenBtns.forEach(b=>b.addEventListener('click',()=>{touched=true;run(b.dataset.s);}));
document.getElementById('bOk').addEventListener('click',()=>{touched=true;print('c','approve');decide(true);});
document.getElementById('bNo').addEventListener('click',()=>{touched=true;print('c','reject');decide(false);});
if(!RM&&matchMedia('(hover:hover)').matches){stage.addEventListener('pointermove',e=>{const r=stage.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;con.style.transform=`rotateY(${x*6}deg) rotateX(${-y*4}deg)`;});stage.addEventListener('pointerleave',()=>{con.style.transform='';});}
setScen('revenue');print('dim','Signal AI agent runtime · simulated demo');print('dim','type help to see what you can do');
setTimeout(()=>run('revenue'),700);
}

/* 3D: one shared WebGL canvas renders every scene inside its own page element */
const canvas=document.getElementById('gl');
let renderer=null;
try{if(window.THREE)renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});}catch(err){renderer=null;}
if(!renderer){canvas.remove();}
else{
document.documentElement.classList.add('gl');
renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));
renderer.outputEncoding=THREE.sRGBEncoding;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=.98;
renderer.setClearColor(0x000000,0);
const C=h=>new THREE.Color(h).convertSRGBToLinear();
/* studio reflections */
const env=(()=>{const pm=new THREE.PMREMGenerator(renderer),s=new THREE.Scene();s.add(new THREE.Mesh(new THREE.BoxGeometry(12,12,12),new THREE.MeshBasicMaterial({color:C(0x5e5254),side:THREE.BackSide})));
  const panel=(x,y,z,w,h,k)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(k,k,k),toneMapped:false,side:THREE.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);s.add(m);};
  panel(0,5.5,0,6,6,5);panel(-5.5,1,2,3,5,3.5);panel(5.5,2,-1,3,4,2);panel(0,1,5.5,5,2,1.4);
  const t=pm.fromScene(s,.04).texture;pm.dispose();return t;})();
const tex=(fn)=>{const c=document.createElement('canvas');c.width=c.height=128;fn(c.getContext('2d'));return new THREE.CanvasTexture(c);};
const dotT=tex(g=>{g.fillStyle='#fff';g.beginPath();g.arc(64,64,58,0,7);g.fill();});
const ringT=tex(g=>{g.strokeStyle='#fff';g.lineWidth=16;g.beginPath();g.arc(64,64,48,0,7);g.stroke();});
const shadowT=tex(g=>{const gr=g.createRadialGradient(64,64,0,64,64,64);gr.addColorStop(0,'rgba(70,8,18,.38)');gr.addColorStop(1,'rgba(70,8,18,0)');g.fillStyle=gr;g.fillRect(0,0,128,128);});
const mkScene=()=>{const s=new THREE.Scene();s.environment=env;const d=new THREE.DirectionalLight(0xffffff,1.1);d.position.set(3,6,5);s.add(d,new THREE.HemisphereLight(0xffffff,0xf1dde0,.5));return s;};
const M={
  red:new THREE.MeshPhysicalMaterial({color:C(0x7f0d1e),roughness:.28,metalness:.1,clearcoat:1,clearcoatRoughness:.1}),
  redF:new THREE.MeshPhysicalMaterial({color:C(0x7f0d1e),roughness:.25,metalness:.15,clearcoat:1,clearcoatRoughness:.1,flatShading:true}),
  deep:new THREE.MeshPhysicalMaterial({color:C(0x5c0a14),roughness:.32,metalness:.15,clearcoat:.9}),
  white:new THREE.MeshPhysicalMaterial({color:C(0xf4e9eb),roughness:.3,clearcoat:.8,clearcoatRoughness:.2}),
  silver:new THREE.MeshStandardMaterial({color:C(0xe0dadb),metalness:1,roughness:.2}),
  tok:new THREE.MeshPhysicalMaterial({color:C(0xe2bcc3),roughness:.3,clearcoat:1,clearcoatRoughness:.15}),
  glass:new THREE.MeshPhysicalMaterial({color:C(0xffffff),roughness:.05,transparent:true,opacity:.3,clearcoat:1})
};
const rr=(w,h,r)=>{const s=new THREE.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s;};
const ex=(shape,d,b=.05)=>{const g=new THREE.ExtrudeGeometry(shape,{depth:d,bevelEnabled:true,bevelThickness:b,bevelSize:b,bevelSegments:4,curveSegments:18});g.center();return g;};
const mesh=(g,m,x=0,y=0,z=0)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);return o;};
const box=(w,h,d,m,x,y,z)=>mesh(new THREE.BoxGeometry(w,h,d),m,x,y,z);
const coin=(m,r=.42,h=.12)=>{const g=new THREE.Group();g.add(mesh(new THREE.CylinderGeometry(r,r,h,48),m));const rim=mesh(new THREE.TorusGeometry(r*.74,.025,8,48),M.white,0,h/2+.004,0);rim.rotation.x=Math.PI/2;g.add(rim);return g;};
const ICONS={
  card(){const g=new THREE.Group();g.add(mesh(ex(rr(2.2,1.4,.2),.06),M.red));g.add(mesh(ex(rr(.42,.32,.06),.03,.015),M.silver,-.62,.18,.1));g.add(box(.9,.08,.02,M.white,-.38,-.32,.1));g.add(box(.5,.08,.02,M.white,-.58,-.48,.1));const c=coin(M.silver);c.rotation.x=Math.PI/2;c.position.set(.85,-.55,.32);g.add(c);g.rotation.set(-.12,-.4,.06);return g;},
  agent(){const g=new THREE.Group();g.add(mesh(new THREE.IcosahedronGeometry(.62,0),M.redF));const orb=new THREE.Group();g.add(orb);[[1,1,1],[-1,-1,1],[-1,1,-1],[1,-1,-1]].forEach(d=>{const v=new THREE.Vector3(...d).normalize().multiplyScalar(1.18);orb.add(mesh(new THREE.SphereGeometry(.21,32,24),M.white,v.x,v.y,v.z));const cy=mesh(new THREE.CylinderGeometry(.03,.03,v.length(),10),M.silver);cy.position.copy(v).multiplyScalar(.5);cy.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.clone().normalize());orb.add(cy);});g.userData.spin=orb;return g;},
  bars(){const g=new THREE.Group();const b=mesh(ex(rr(2.3,1.3,.2),.1),M.white,0,-.75,0);b.rotation.x=-Math.PI/2;g.add(b);[.5,.85,1.2,1.65].forEach((h,i)=>{const m=i===3?M.red:i===2?M.deep:M.silver;g.add(mesh(ex(rr(.34,h,.07),.34,.03),m,-.78+i*.52,-.68+h/2,0));});const c=coin(M.red,.26,.08);c.rotation.x=Math.PI/2;c.position.set(.78,1.25,0);g.add(c);g.rotation.set(.15,-.45,0);return g;},
  lens(){const g=new THREE.Group();const r=mesh(new THREE.TorusGeometry(.62,.13,24,64),M.red,-.2,.2,0);g.add(r);const d=mesh(new THREE.CylinderGeometry(.6,.6,.03,48),M.glass,-.2,.2,0);d.rotation.x=Math.PI/2;g.add(d);g.add(mesh(new THREE.SphereGeometry(.13,24,16),M.deep,-.2,.2,0));const h=mesh(new THREE.CylinderGeometry(.12,.15,1,24),M.deep,.5,-.52,0);h.rotation.z=Math.PI/4;g.add(h);g.rotation.y=-.35;return g;},
  shield(){const g=new THREE.Group(),s=new THREE.Shape();s.moveTo(0,1.05);s.bezierCurveTo(.35,.9,.6,.85,.85,.82);s.lineTo(.85,.1);s.bezierCurveTo(.85,-.5,.4,-.85,0,-1.05);s.bezierCurveTo(-.4,-.85,-.85,-.5,-.85,.1);s.lineTo(-.85,.82);s.bezierCurveTo(-.6,.85,-.35,.9,0,1.05);g.add(mesh(ex(s,.22,.07),M.red));const k=new THREE.Shape();k.moveTo(-.42,.02);k.lineTo(-.12,-.3);k.lineTo(.45,.32);k.lineTo(.32,.44);k.lineTo(-.12,-.06);k.lineTo(-.3,.14);k.closePath();g.add(mesh(ex(k,.08,.03),M.white,0,.02,.2));g.rotation.y=-.3;return g;},
  coins(){const g=new THREE.Group();[-.55,-.4,-.25,-.1].forEach((y,i)=>{const c=coin(M.silver,.6,.14);c.position.set(-.35+(i%2)*.04,y,0);g.add(c);});const r=coin(M.red,.55,.14);r.rotation.x=Math.PI/2;r.rotation.z=.2;r.position.set(.55,.15,.25);g.add(r);g.rotation.set(.2,-.3,0);return g;},
  receipt(){const g=new THREE.Group();g.add(mesh(ex(rr(1.3,1.8,.12),.06),M.white));[.45,.2,-.05].forEach((y,i)=>g.add(box(i===2?.5:.8,.1,.03,i?M.deep:M.red,i===2?-.15:0,y,.08)));const c=coin(M.red,.36,.12);c.rotation.x=Math.PI/2;c.position.set(.55,-.65,.3);g.add(c);g.rotation.set(-.08,-.35,.05);return g;},
  cross(){const g=new THREE.Group();g.add(mesh(ex(rr(1.9,1.9,.4),.12),M.white,0,0,-.22));g.add(mesh(ex(rr(1.4,.48,.12),.28,.05),M.red,0,0,.05));g.add(mesh(ex(rr(.48,1.4,.12),.28,.05),M.red,0,0,.05));g.rotation.y=-.35;return g;},
  building(){const g=new THREE.Group();g.add(box(2.3,.12,1.1,M.white,0,-.95,0));g.add(box(2.05,.14,.95,M.white,0,-.82,0));[-.72,-.24,.24,.72].forEach(x=>g.add(mesh(new THREE.CylinderGeometry(.11,.12,1.05,24),M.white,x,-.22,0)));g.add(box(2.05,.14,.95,M.deep,0,.36,0));const t=new THREE.Shape();t.moveTo(-1.08,0);t.lineTo(1.08,0);t.lineTo(0,.55);t.closePath();g.add(mesh(ex(t,.85,.03),M.red,0,.68,0));g.rotation.set(.12,-.5,0);return g;},
  chat(){const g=new THREE.Group();g.add(mesh(ex(rr(1.2,.8,.25),.14),M.red,.55,.55,-.3));g.add(mesh(ex(rr(1.9,1.2,.35),.18),M.white,-.1,-.1,.05));const t=new THREE.Shape();t.moveTo(0,0);t.lineTo(.4,0);t.lineTo(0,-.38);t.closePath();g.add(mesh(ex(t,.18,.02),M.white,-.65,-.82,.05));[-.6,-.1,.4].forEach(x=>g.add(mesh(new THREE.SphereGeometry(.14,24,16),M.red,x,-.1,.24)));g.rotation.y=-.3;return g;},
  cap(){const g=new THREE.Group();const b=box(1.8,.1,1.8,M.deep,0,.3,0);b.rotation.y=Math.PI/4;g.add(b);g.add(mesh(new THREE.CylinderGeometry(.62,.68,.55,40),M.red,0,-.02,0));g.add(mesh(new THREE.SphereGeometry(.08,16,12),M.silver,0,.38,0));g.add(mesh(new THREE.CylinderGeometry(.025,.025,.7,8),M.silver,.95,0,0));g.add(mesh(new THREE.SphereGeometry(.1,16,12),M.silver,.95,-.38,0));g.rotation.x=.35;return g;}
};
/* normalise an icon to a common size and centre */
const build=(name,size)=>{const inner=ICONS[name](),wrapG=new THREE.Group();wrapG.add(inner);const b=new THREE.Box3().setFromObject(wrapG),s=b.getSize(new THREE.Vector3()),c=b.getCenter(new THREE.Vector3());const k=size/Math.max(s.x,s.y,s.z);inner.position.sub(c);wrapG.scale.setScalar(k);wrapG.userData.spin=inner.userData.spin;return wrapG;};
const views=[];
/* card icons */
for(const el of document.querySelectorAll('.ico[data-icon]')){
  const scene=mkScene(),cam=new THREE.PerspectiveCamera(30,1,.1,50);cam.position.set(0,1,7.2);cam.lookAt(0,-.1,0);
  const pivot=new THREE.Group(),icon=build(el.dataset.icon,2.5);pivot.add(icon);scene.add(pivot);
  const sh=new THREE.Mesh(new THREE.PlaneGeometry(3,3),new THREE.MeshBasicMaterial({map:shadowT,transparent:true,depthWrite:false}));sh.rotation.x=-Math.PI/2;sh.position.y=-1.45;scene.add(sh);
  const v={el,scene,cam,ph:Math.random()*6,hx:0,hy:0,hover:false};
  const host=el.closest('.card,.sc')||el;
  host.addEventListener('pointermove',e=>{const r=el.getBoundingClientRect();v.hx=Math.max(-1,Math.min(1,(e.clientX-r.left)/r.width-.5));v.hy=Math.max(-1,Math.min(1,(e.clientY-r.top)/r.height-.5));v.hover=true;});
  host.addEventListener('pointerleave',()=>{v.hover=false;});
  v.update=(dt,t)=>{const ty=v.hover?v.hx*1.3:(RM?0:Math.sin(t*.6+v.ph)*.4),tx=v.hover?v.hy*.7:0;pivot.rotation.y+=(ty-pivot.rotation.y)*.08;pivot.rotation.x+=(tx-pivot.rotation.x)*.08;const s=v.hover?1.08:1;pivot.scale.setScalar(pivot.scale.x+(s-pivot.scale.x)*.1);pivot.position.y=RM?0:Math.sin(t*1.3+v.ph)*.07;if(icon.userData.spin&&!RM)icon.userData.spin.rotation.y+=dt*(v.hover?2.2:.6);};
  views.push(v);
}
/* one loop, one canvas, a scissor per view */
const resize=()=>renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
addEventListener('resize',resize);resize();
const clock=new THREE.Clock();
const frame=()=>{
  requestAnimationFrame(frame);
  const dt=Math.min(clock.getDelta(),.05),t=clock.elapsedTime,W=canvas.clientWidth,H=canvas.clientHeight;
  renderer.setScissorTest(false);renderer.clear();renderer.setScissorTest(true);
  for(const v of views){
    const r=v.el.getBoundingClientRect();
    if(r.bottom<0||r.top>H||r.right<0||r.left>W||r.width<2||r.height<2)continue;
    v.update(dt,t,r);
    v.cam.aspect=r.width/r.height;v.cam.updateProjectionMatrix();
    const y=H-r.bottom;renderer.setViewport(r.left,y,r.width,r.height);renderer.setScissor(r.left,y,r.width,r.height);
    renderer.render(v.scene,v.cam);
  }
};
frame();
}
}
