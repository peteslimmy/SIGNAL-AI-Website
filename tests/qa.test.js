const { chromium } = require('playwright-core'); const { spawn } = require('child_process'); const fs = require('fs');
let pass=0,fail=0; const ok=(c,n)=>{c?pass++:fail++;console.log(c?'  ✓':'  ✗',n);};
(async()=>{
  const data=fs.mkdtempSync('/tmp/qad-'),up=fs.mkdtempSync('/tmp/qau-');
  const app=spawn('node',[require('path').join(__dirname, 'phpserve.js')],{cwd:require('path').resolve(__dirname,'..'),env:{...process.env,PORT:'3130',DATA_DIR:data,UPLOAD_DIR:up,APP_SECRET:'q'.repeat(40),ADMIN_EMAIL:'pete@signalai.com.ng',ADMIN_PASSWORD:'correct horse battery'}});
  await new Promise(r=>setTimeout(r,1200));
  const b=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const errs=[];
  for (const [w,h] of [[360,780],[768,1024],[1440,900],[1920,1080]]) {
    const p=await b.newPage({viewport:{width:w,height:h}});
    p.on('pageerror',e=>errs.push(`${w}: ${e.message}`));
    p.on('console',m=>{if(m.type()==='error'&&!/fonts\.g|Failed to load resource/.test(m.text()))errs.push(`${w}: ${m.text()}`);});
    await p.goto('http://127.0.0.1:3130/',{waitUntil:'load'}); await p.waitForTimeout(1500);
    const r=await p.evaluate(()=>{
      const ids=[...document.querySelectorAll('[id]')].map(e=>e.id); const dup=ids.filter((x,i)=>ids.indexOf(x)!==i);
      const anchors=[...document.querySelectorAll('a[href^="#"]')].map(a=>a.getAttribute('href')).filter(h=>h.length>1&&!document.getElementById(h.slice(1)));
      const noAlt=[...document.querySelectorAll('img:not([alt])')].length;
      const unlabeled=[...document.querySelectorAll('input:not([type=hidden]),select,textarea')].filter(i=>!i.closest('[hidden]')&&!i.labels?.length&&!i.getAttribute('aria-label')).length;
      const wide=[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1&&getComputedStyle(e).position!=='fixed'&&!e.closest('.float')}).map(e=>e.className||e.tagName).slice(0,5);
      const small=[...document.querySelectorAll('a,button')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.height<24&&!e.closest('footer,.panel,.addr,.fbase')}).length;
      return {dup,anchors,noAlt,unlabeled,overflow:document.documentElement.scrollWidth>innerWidth,wide,small,gl:document.documentElement.classList.contains('gl'),h1:document.querySelectorAll('h1').length,title:document.title};
    });
    ok(!r.overflow, `${w}px: no sideways scrolling${r.overflow?' '+JSON.stringify(r.wide):''}`);
    if(w===1440){
      ok(r.dup.length===0, `no duplicate ids ${r.dup.join(',')}`);
      ok(r.anchors.length===0, `all in-page links have targets ${r.anchors.join(',')}`);
      ok(r.noAlt===0 && r.unlabeled===0, 'images have alt text and form fields have labels');
      ok(r.h1===1 && /Signal AI/.test(r.title), 'one h1 and an SEO title');
      ok(r.gl, '3D icons rendered with the self-hosted three.js');
      await p.evaluate(()=>document.getElementById('revenue').scrollIntoView()); await p.waitForTimeout(6500);
      ok(await p.evaluate(()=>document.querySelectorAll('.jn.ok').length>0), 'revenue chain switches by itself');
      await p.fill('#tin','help'); await p.press('#tin','Enter'); await p.waitForTimeout(300);
      ok(await p.evaluate(()=>document.getElementById('term').textContent.includes('run payments')), 'agent terminal answers typed commands');
      await p.click('#cform button[type=submit]'); await p.waitForTimeout(200);
      ok((await p.textContent('#fmsg'))==='' , 'empty form blocked by browser validation');
    }
    await p.close();
  }
  ok(errs.length===0, `no JavaScript errors on the website ${errs.join(' | ')}`);
  // admin
  const a=await b.newPage({viewport:{width:1360,height:860}}); const aerr=[]; a.on('pageerror',e=>aerr.push(e.message));
  await a.goto('http://127.0.0.1:3130/admin/'); await a.fill('#lEmail','pete@signalai.com.ng'); await a.fill('#lPass','correct horse battery'); await a.click('#loginForm button');
  await a.waitForSelector('#app:not([hidden])');
  for (const tab of ['content','branding','contact','seo','email','account','messages']) { await a.click(`[data-tab=${tab}]`); await a.waitForTimeout(400); }
  await a.click('[data-tab=account]'); await a.waitForTimeout(400);
  await a.screenshot({path:'/tmp/cmstest/acct.png',fullPage:true});
  ok(await a.isVisible('text=Two-step verification'), 'admin: two-step verification panel shown');
  const am=await b.newPage({viewport:{width:390,height:844}}); await am.goto('http://127.0.0.1:3130/admin/');
  ok(!(await am.evaluate(()=>document.documentElement.scrollWidth>innerWidth)), 'admin login fits a phone screen');
  ok(aerr.length===0, `no JavaScript errors in the admin ${aerr.join('|')}`);
  await b.close(); app.kill();
  console.log(`\n${pass} passed, ${fail} failed`);
})();
