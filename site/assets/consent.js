/* Cookie notice. The site sets no advertising or analytics cookies today; this stores the visitor's choice so any
   optional tool added later can respect it. Listen for the "sai:consent" event or read window.saiConsent(). */
(()=>{
const KEY='sai_consent',root=document.getElementById('cookie-root');
if(!root)return;
const read=()=>{try{const v=JSON.parse(localStorage.getItem(KEY)||'null');return v&&typeof v.optional==='boolean'?v:null;}catch{return null;}};
const save=optional=>{const v={v:1,optional,at:new Date().toISOString().slice(0,10)};try{localStorage.setItem(KEY,JSON.stringify(v));}catch{}document.dispatchEvent(new CustomEvent('sai:consent',{detail:v}));return v;};
window.saiConsent=()=>read();
let box=null;
const hide=()=>{if(box){box.hidden=true;}};
const show=()=>{
  if(!box){
    box=document.createElement('div');box.className='cb';box.setAttribute('role','region');box.setAttribute('aria-label','Cookie notice');
    const p=document.createElement('p');p.append((root.dataset.text||'We use only the cookies this website needs to work.')+' ');
    const a=document.createElement('a');a.href=root.dataset.policy||'/cookies';a.textContent='Cookie Policy';p.append(a,'.');
    const row=document.createElement('div');row.className='cbb';
    const mk=(label,cls,optional)=>{const b=document.createElement('button');b.type='button';b.textContent=label;if(cls)b.className=cls;b.addEventListener('click',()=>{save(optional);hide();});return b;};
    row.append(mk('Essential only','',false),mk('Accept all','ok',true));
    box.append(p,row);root.append(box);
  }
  box.hidden=false;
};
if(!read())show();
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-cookie-settings]');if(t){e.preventDefault();show();const b=box&&box.querySelector('button');if(b)b.focus();}});
})();
