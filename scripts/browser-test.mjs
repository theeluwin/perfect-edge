// Optional smoke test. Serve dist separately and pass its URL as argv[2].
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const url=process.argv[2]||'http://127.0.0.1:4173/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,
 args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
async function localPage(options,errors=[]){
 const page=await browser.newPage({reducedMotion:'reduce',...options});
 const {origin}=new URL(url);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400&&r.url().startsWith(url))errors.push(r.url())});
 // Exercise the packaged resources without sending automated traffic to analytics.
 await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 page.setDefaultTimeout(15000);
 await page.goto(url);
 await page.waitForSelector('html:not(.boot)');
 await page.evaluate(()=>document.fonts.ready);
 return page;
}
const viewports=[
 [320,568],[360,640],[390,844],[430,932],[568,320],[667,375],[844,390],[932,430],
 [768,1024],[820,1180],[1024,768],[1180,820],[1280,720],[1440,900],[1920,1080]
];
const titles={ko:'퍼펙트 엣지',en:'',de:'',vi:'',ja:'パーフェクトエッジ','zh-Hans':'完美冰刃','zh-Hant':'完美冰刃'};
const layout=page=>page.evaluate(()=>['main canvas','#transport','footer'].map(selector=>{
 const {x,y,width,height}=document.querySelector(selector).getBoundingClientRect();
 return [x,y,width,height];
}));

// Use actual translated labels and font metrics. A single short name
// should not hide a wrapping regression in another language.
async function verifyLabels(page){
 const language=page.locator('#languages select');
 const languages=await language.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value));
 await page.setViewportSize({width:320,height:568});
 for(const id of languages){
  await language.selectOption(id);
  await page.evaluate(()=>document.fonts.ready);
  const tools=await page.locator('header .homeLabel:visible').evaluateAll(names=>names.map(el=>
   el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=parseFloat(getComputedStyle(el).lineHeight)*2+1));
  assert.equal(tools.length,5,id+' · toolbar');
  assert.ok(tools.every(Boolean),id+' · toolbar captions fit in two lines');
  await page.locator('#mode [data-mode=badge]').tap();
  await page.locator('#badgeDesk [data-badge=start]').tap();
  const footer=()=>page.locator('#badgeLesson .actions button:visible').evaluateAll(nodes=>
   nodes.map(b=>[b.offsetLeft,b.offsetTop,b.offsetWidth,b.offsetHeight,b.scrollWidth<=b.clientWidth+1]));
  const goal=await footer();
  await page.locator('#lessonNext').tap();
  const hint=await footer();
  assert.equal(hint.length,2);
  assert.deepEqual(goal,hint,id+' · stable lesson navigation');
  assert.ok(hint.every(row=>row[2]===hint[0][2]&&row[4]),id+' · equal buttons fit');
  await page.locator('#badgeLesson .close').tap();
  await page.locator('#goHome').tap();
  const report=await page.locator('#mode button').evaluateAll(buttons=>buttons.map(button=>{
   const label=button.querySelector('span'),style=getComputedStyle(label);
   return {aligned:['start','left'].includes(style.textAlign),
    fits:button.scrollWidth<=button.clientWidth+1&&label.scrollWidth<=label.clientWidth+1,
    lines:Math.round(label.clientHeight/parseFloat(style.lineHeight)),
    icon:button.querySelector('svg use')?.getAttribute('href')};
  }));
  assert.deepEqual(report.map(item=>item.icon),['#medal','#cup','#edit','#boot']);
  assert.ok(report.every(item=>item.aligned&&item.fits&&item.lines<=2),id+' · menu labels');
  await page.locator('#mode [data-mode=plan]').tap();await page.locator('#newProgram').tap();
  assert.ok(await page.locator('#planner .planActions').evaluate(row=>{
   const first=row.firstElementChild;
   return row.scrollWidth<=row.clientWidth+1&&[...row.querySelectorAll('button')].every(b=>
    b.offsetTop===first.offsetTop&&b.offsetHeight===first.offsetHeight&&b.scrollWidth<=b.clientWidth+1&&
    ['start','left'].includes(getComputedStyle(b).textAlign));
  }),id+' · mobile editor actions');
  const summary=page.locator('#totals');
  assert.ok(await summary.evaluate(el=>el.scrollWidth<=el.clientWidth+2),id+' · mobile editor summary');
  await page.locator('#planEX').check();
  await page.locator('#planner.exhibition #totals .showInfo').waitFor();
  assert.ok(await summary.evaluate(el=>el.scrollWidth<=el.clientWidth+2),id+' · EX summary');
  await page.locator('#planSP').check();
  await page.locator('#exitPlanner').tap();await page.locator('#archiveView .close').tap();
 }
 console.log(languages.length+' languages · menu, test card and SP/EX editor labels passed');
 await page.setViewportSize({width:390,height:844});
}

async function verifyBadgeInputs(page){
 await page.setViewportSize({width:1280,height:720});
 const tab=page.locator('#tab-jump');
 const ink=()=>tab.evaluate(el=>getComputedStyle(el.querySelector('strong')).color);
 const idle=await ink();
 await tab.hover();
 const hover=await ink();
 assert.notEqual(hover,idle);
 await page.mouse.down();assert.equal(await ink(),hover);
 await page.mouse.up();
 assert.equal(await ink(),hover);
 await page.mouse.move(0,0);
 assert.equal(await ink(),hover);
 await page.locator('#tab-glide').tap();
 await page.locator('[data-task="glide6"]').tap();
 await page.locator('#badgeDesk [data-badge=start]').tap();
 await page.locator('#lessonSkip').tap();
 const strip=page.locator('.trialInputs');
 const firstHeight=(await strip.boundingBox()).height;
 await page.keyboard.down('ArrowLeft');
 await page.keyboard.press('d');
 await page.keyboard.up('ArrowLeft');
 await page.waitForSelector('#showHint[aria-pressed=false]');
 await page.waitForSelector('#trialCues [aria-current]',{state:'attached'});
 assert.equal((await strip.boundingBox()).height,firstHeight);
 for(const [width,height] of [[320,568],[390,844],[768,1024],[1280,720]]){
  await page.setViewportSize({width,height});
  const size=()=>page.locator('aside,#badgeTrial,.trialInputs,#showHint').evaluateAll(nodes=>
   nodes.map(el=>[el.offsetWidth,el.offsetHeight,el.offsetTop]));
  const before=await size();
  for(const visible of [true,false]){
   await page.locator('#showHint').tap();
   assert.equal(await page.locator('#trialCues').isVisible(),visible);
   assert.deepEqual(await size(),before,'stable hint panel '+width+'×'+height);
  }
 }
 await page.locator('#backView').tap();
}

async function fits(page,selector){
 const rect=await page.locator(selector).boundingBox();
 const {width,height}=page.viewportSize();
 assert.ok(rect&&rect.x>=-1&&rect.y>=-1&&rect.x+rect.width<=width+1&&
  rect.y+rect.height<=height+1,selector+' '+width+'×'+height);
}

async function verifyCommandLabels(page){
 const click=selector=>page.locator(selector).first().click();
 await page.locator('#languages select').selectOption('ko');
 await click('#mode [data-mode=practice]');
 await click('.guideOpen');
 const labels=selector=>page.locator(selector+' .inputChord').evaluateAll(nodes=>
  nodes.filter(el=>/^Arm (홀드|해제)$/.test(el.textContent)).map(el=>{
   const style=getComputedStyle(el);
   return {label:el.textContent,weight:style.fontWeight,color:style.color,
    current:!!el.closest('.isCurrent')};
  }));
 const guide=await labels('#entries .guideInputs');
 const reference=guide[0];
 assert.ok(reference&&Number(reference.weight)<600);
 const separator=await page.locator('#entries .inputSeparator').first().evaluate(el=>getComputedStyle(el).color);
 assert.notEqual(separator,reference.color);
 await click('#book .close');
 await click('#goHome');
 await click('#mode [data-mode=badge]');
 await click('#tab-spin');
 await click('[data-task=spin4]');
 const preview=await labels('#badgeCues');
 await click('#badgeDesk [data-badge=start]');
 for(const cues of [guide,preview,await labels('#lessonCues')]){
  assert.deepEqual([...new Set(cues.map(c=>c.label))].sort(),['Arm 해제','Arm 홀드']);
  for(const cue of cues){
   assert.equal(cue.weight,reference.weight);
   if(!cue.current)assert.equal(cue.color,reference.color);
  }
 }
}

async function verifyDesktopKeys(){
 const errors=[];
 const page=await localPage({hasTouch:false},errors);
 await page.click('#manual');
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.locator('#padGuide').isHidden());
 assert.ok(await page.locator('#directions kbd').first().isVisible());
 await page.click('#keySettings');
 for(const [width,height] of [[568,320],[768,1024],[1440,900]]){
  await page.setViewportSize({width,height});
  await fits(page,'#helpView');await fits(page,'#keyView');
 }
 await page.keyboard.press('Escape');
 await page.waitForSelector('#keyView',{state:'hidden'});
 await fits(page,'#helpView');
 await page.keyboard.press('Escape');
 await page.waitForSelector('#helpView',{state:'hidden'});
 await verifyCommandLabels(page);
 assert.deepEqual(errors,[]);
 await page.close();
}

async function verifyTouchHelp(page,playback=false){
 if(playback){
  assert.ok(await page.locator('#manual').isHidden());
  await page.keyboard.press('h');
 }else await page.locator('#manual').tap();
 for(const [width,height,phone] of [[320,568,true],[390,844,true],[844,390,true],[568,320,true],
  [600,960,false],[768,1024,false],[1024,768,false],[1440,900,false]]){
  await page.setViewportSize({width,height});
  await page.locator('#keySettings').waitFor({state:phone?'hidden':'visible'});
  await fits(page,'#helpView');
  assert.ok(await page.locator('#controlsPane').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  assert.equal(await page.locator('#helpView .padHelp').isVisible(),!playback);
  assert.equal(await page.locator('#padGuide').isVisible(),phone&&!playback);
  assert.equal(await page.locator('#bindings').isVisible(),!phone&&!playback);
  assert.equal(await page.locator('#shortcuts').isVisible(),!phone);
  assert.equal((await page.locator('#manual').getAttribute('title')).endsWith(' (H)'),!phone);
  assert.equal(await page.locator('#helpView kbd:visible').count()>0,!phone);
  assert.equal(await page.locator('#helpView div.playbackHelp').isVisible(),playback);
  if(phone&&!playback){
   assert.deepEqual(await page.locator('#padGuide .moveToken').allTextContents(),
    await page.locator('#touchPad [data-role]').allTextContents());
   assert.ok(await page.locator('#footAlias').isVisible());
  }
 }
 if(!playback){
  await page.locator('#keySettings').tap();
  await fits(page,'#keyView');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#keyView',{state:'hidden'});
  assert.ok(await page.locator('#helpView').isVisible());
 }
 await page.keyboard.press('Escape');
 await page.waitForSelector('#helpView',{state:'hidden'});
 await page.setViewportSize({width:390,height:844});
}

// Escape must pop a single dialog without dismissing its parent.
async function verifyNavigation(page){
 const tap=selector=>page.locator(selector).first().tap();
 const esc=()=>page.keyboard.press('Escape');
 await verifyTouchHelp(page);
 await page.setViewportSize({width:320,height:568});
 await tap('#mode [data-mode=badge]');
 await tap('#badgeDesk [data-badge=start]');await fits(page,'#badgeLesson');
 assert.equal(await page.locator('.lessonKeys kbd:visible').count(),0);
 assert.ok(await page.locator('.lessonKeys .moveToken').first().isVisible());
 await tap('#lessonNext');await fits(page,'#lessonNext');
 const buttons=await page.locator('#lessonPrev,#lessonNext').evaluateAll(nodes=>nodes.map(b=>
  [b.offsetWidth,b.offsetHeight,b.scrollWidth<=b.clientWidth+1]));
 assert.ok(buttons[0][0]>0&&buttons[0][2]&&buttons[1][2]);
 assert.deepEqual(buttons[0],buttons[1]);
 await esc();
 await page.waitForSelector('#badgeLesson',{state:'hidden'});
 // Compare backing pixels with the CSS box at the very first resize.
 // A check on the next animation frame would miss a stretched flash.
 for(const [width,height] of [[320,568],[768,1024],[1280,720]]){
  await page.setViewportSize({width,height});
  await tap('#badgeDesk [data-badge=start]');
  assert.equal(await page.locator('.lessonKeys kbd').first().isVisible(),width>=600);
  await tap('#lessonNext');
  const projection=await page.locator('#lessonIce canvas[aria-label]').evaluate(canvas=>new Promise(resolve=>{
   const resize=new ResizeObserver(()=>{
    if(document.body.dataset.badge!=='trial')return;
    resize.disconnect();
    resolve([canvas.width/canvas.clientWidth,canvas.height/canvas.clientHeight]);
   });
   resize.observe(canvas);
   document.getElementById('lessonNext').click();
  }));
  assert.ok(Math.abs(projection[0]-projection[1])<.01,'trial aspect '+width+'×'+height);
  await tap('#backView');
 }
 await verifyBadgeInputs(page);
 await tap('#goHome');await page.waitForSelector('#home');
 await page.setViewportSize({width:390,height:844});
}

async function verifySheet(page){
 await page.locator('#sheetButton').tap();
 for(const [width,height] of [[320,568],[568,320],[768,1024],[1280,720]]){
  await page.setViewportSize({width,height});
  const result=await page.locator('#summary').evaluate(el=>{
   const rows=el.querySelector('tbody');
   return rows.clientHeight>=30&&el.scrollWidth<=el.clientWidth+1&&
    Array.from(rows.querySelectorAll('td:last-child')).every(c=>c.scrollWidth<=c.clientWidth+1);
  });
  assert.ok(result,'score columns at '+width+'×'+height);
 }
 await page.keyboard.press('Escape');
 await page.waitForSelector('#scoreView',{state:'hidden'});
 await page.setViewportSize({width:390,height:844});
}

async function verify(lang){
 const errors=[];
 const page=await localPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}},errors);
 const tap=selector=>page.locator(selector).first().tap();
 if(lang==='ko')await verifyLabels(page);
 await page.locator('#languages select').selectOption(lang);
 assert.equal(await page.locator('h1 strong').innerText(),'Perfect Edge');
 const subtitle=page.locator('#localTitle');
 assert.equal(await subtitle.isVisible(),!!titles[lang]);
 if(titles[lang])assert.equal(await subtitle.innerText(),titles[lang]);
 assert.equal(await page.locator('#mode button svg:visible').count(),4);
 for(const selector of ['h1','#creditLine']){
  const box=await page.locator(selector).boundingBox();
  assert.ok(Math.abs(box.x+box.width/2-195)<4,lang+' misaligned '+selector);
 }
 await verifyNavigation(page);
 await tap('[data-mode=plan]');
 await tap('#newProgram');
 await tap('.picker button:nth-child(5)');
 const source=page.locator('[data-add=backflip]'),list=page.locator('#lineItems');
 await source.tap();
 assert.equal(await list.locator('[data-row]').count(),0);
 assert.ok(await page.locator('#insertDialog').isVisible());
 await tap('#insertDialog .close');
 assert.equal(await list.locator('[data-row]').count(),0);
 await source.tap();
 await tap('#insertDialog [data-place=first]');
 assert.equal(await list.locator('[data-kind-name=backflip]').count(),1);
 await source.tap();
 await tap('#insertDialog [data-place=before]');
 assert.equal(await list.locator('[data-kind-name=backflip]').count(),2);
 await tap('#undo');
 assert.equal(await list.locator('[data-kind-name=backflip]').count(),1);
 await tap('#redo');
 assert.equal(await list.locator('[data-kind-name=backflip]').count(),2);
 await tap('#empty');
 await source.dragTo(list);
 assert.equal(await list.locator('[data-kind-name=backflip]').count(),1);
 await tap('#loadPreset');
 await tap('[data-preset-group=FS]');
 await tap('[data-example=FS02]');
 await tap('#confirmSample');
 await tap('[data-kind-name=steps] .rowSelect');
 await tap('#editor [data-edit-steps]');
 await tap('#stepEditor .close');
 await tap('#playPlan');
 await page.waitForSelector('#transport');
 await tap('#timelinePlay');
 await page.waitForSelector('#timelinePlay use[href="#play"]',{state:'attached'});
 await verifyTouchHelp(page,true);
 for(const [width,height] of viewports){
  await page.setViewportSize({width,height});
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const before=await layout(page);
  const layers=await page.locator('#rink canvas').evaluateAll(nodes=>
   nodes.map(c=>[c.clientWidth,c.clientHeight,c.hidden]));
  assert.equal(layers.length,2);
  assert.deepEqual(layers[0],layers[1]);
  const old=await page.evaluate(()=>['#info','#result p','#timingName'].map(selector=>{
   const el=document.querySelector(selector),html=el.innerHTML;
   el.textContent='Long text · 긴 설명 · 長い説明 '.repeat(24);
   return [selector,html];
  }));
  const label=lang+' '+width+'×'+height;
  const inset=await page.locator('#backView').evaluate(btn=>{
   const text=btn.querySelector('span').getBoundingClientRect(),box=btn.getBoundingClientRect();
   return !text.width||box.right-text.right>=12&&Math.abs(text.y+text.height/2-box.y-box.height/2)<=1;
  });
  assert.ok(inset,label+' · edit button');
  assert.deepEqual(await layout(page),before,label+' resized on text change');
  assert.ok(await page.locator('main aside .sideTop').evaluate(el=>el.scrollWidth<=el.clientWidth+2),label+' order heading');
  for(const [x,y,w,h] of before){
   assert.ok(x>=-1&&y>=-1&&w>0&&h>0&&x+w<=width+1&&y+h<=height+1,label+' overflow');
  }
  await page.evaluate(items=>{for(const [s,v] of items)document.querySelector(s).innerHTML=v},old);
 }
 await page.setViewportSize({width:390,height:844});
 const scrub=page.locator('#scrub');
 await scrub.tap();
 await page.waitForFunction(()=>{
  const input=document.getElementById('scrub');
  return +input.value/input.max>.4 && +input.value/input.max<.6;
 });
 assert.equal(await page.locator('#timelinePlay use').getAttribute('href'),'#play');
 await verifySheet(page);
 assert.ok(await page.locator('#exportFilm').isEnabled());
 await tap('#exportFilm');
 await fits(page,'#videoView');
 await page.keyboard.press('Escape');
 await page.locator('#videoView').waitFor({state:'hidden'});
 const reviewed=await page.locator('#moves [aria-current="step"]').getAttribute('data-seek');
 await tap('#backView');
 assert.equal(await page.locator('.planRow.sel').getAttribute('data-row'),reviewed);
 const boxes=selector=>page.locator(selector).evaluateAll(nodes=>nodes.map(node=>{
  const {x,y,width,height}=node.getBoundingClientRect();
  return [x,y,width,height];
 }));
 const editor=()=>boxes('#planner .lineup, #planner .historyTools, #lineItems');
 const beforeSave=await editor();
 await tap('#saveProgram');
 assert.ok(await page.locator('#saveProgram').isDisabled());
 assert.deepEqual(await editor(),beforeSave,lang+' · save keeps the order in place');
 await tap('#exitPlanner');
 const archive=page.locator('#archiveView');
 const stats=archive.locator('.recordStats').first();
 assert.ok(await stats.evaluate(node=>node.scrollWidth<=node.clientWidth+1),lang+' program points');
 const records=()=>boxes('#archiveList :is(article,.segment,.recordInfo,.recordInfo > *,.recordStats,.rowButtons)');
 assert.ok(await archive.locator('.rowButtons').first().evaluate(bar=>{
  const row=bar.closest('article'),rect=selector=>row.querySelector(selector).getBoundingClientRect();
  const badge=rect('.segment'),stats=rect('.recordStats'),title=rect('.recordInfo');
  return Math.abs(badge.left-bar.firstElementChild.getBoundingClientRect().left)<1&&
   Math.abs(stats.right-bar.lastElementChild.getBoundingClientRect().right)<1&&
   Math.abs(badge.height-title.height)<1&&Math.abs(title.y-stats.y)<1;
 }),lang+' · mobile program card alignment');
 const beforeDelete=await records();
 await tap('#archiveList [data-action="Delete"]');
 assert.ok(await archive.locator('[data-action="Confirm Deletion"]').isVisible());
 assert.deepEqual(await records(),beforeDelete,lang+' · stable delete prompt');
 await tap('#archiveList [data-action="Cancel"]');
 assert.deepEqual(await records(),beforeDelete,lang+' · stable delete cancellation');
 await tap('#archiveList [data-action="Rename"]');
 assert.deepEqual(await records(),beforeDelete,lang+' · stable rename field');
 await page.keyboard.press('Escape');
 await archive.locator('#archiveList input').waitFor({state:'hidden'});
 assert.ok(await archive.isVisible());
 await archive.locator('#programFile').dispatchEvent('cancel',{bubbles:true,cancelable:false});
 assert.ok(await archive.isVisible());
 assert.ok(await archive.locator('#newProgram').isVisible());
 await page.keyboard.press('Escape');
 await archive.waitFor({state:'hidden'});
 await tap('#mode [data-mode=plan]');
 assert.equal(await page.locator('#archiveList [data-action="Preview"]').count(),0);
 await tap('#archiveList .editAction');
 await tap('#playPlan');
 await page.waitForSelector('#transport');
 await tap('#exportFilm');
 assert.ok(await page.locator('#videoView').isVisible());
 assert.deepEqual(errors,[]);
 await page.close();
 console.log(lang+' · editor, replay, '+viewports.length+' layouts passed');
}
try{
 await verifyDesktopKeys();
 const selected=process.argv.slice(3);
 for(const lang of selected.length?selected:Object.keys(titles)){
  assert.ok(Object.hasOwn(titles,lang),lang);
  await verify(lang);
 }
}finally{await browser.close()}
