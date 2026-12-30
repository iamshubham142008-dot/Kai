const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { _electron } = require('playwright-core');
const root=fs.mkdtempSync(path.join(process.env.TEMP,'kai-25-smoke-'));
const installed=path.join(process.env.LOCALAPPDATA,'Programs','Kai');
const base=process.env.KAI_STAGED ? path.join(root,'runtime') : installed;
if(process.env.KAI_STAGED){
 fs.mkdirSync(path.join(base,'resources'),{recursive:true});
 for(const name of fs.readdirSync(installed)){
   const source=path.join(installed,name);
   if(fs.statSync(source).isFile()) fs.linkSync(source,path.join(base,name));
 }
 fs.cpSync(path.join(installed,'locales'),path.join(base,'locales'),{recursive:true});
 fs.symlinkSync(path.join(installed,'resources/python'),path.join(base,'resources/python'),'junction');
 fs.cpSync(path.resolve('app'),path.join(base,'resources/app'),{recursive:true});
}
const env={...process.env,LOCALAPPDATA:path.join(root,'local'),APPDATA:path.join(root,'roaming'),KAI_TEST_MODE:'1'};
for(const p of [env.LOCALAPPDATA,env.APPDATA])fs.mkdirSync(p);
async function smoke(){
  const app=await _electron.launch({executablePath:path.join(base,'Kai.exe'),env,timeout:25000});
  try{
    const page=await app.firstWindow({timeout:20000});
    page.setDefaultTimeout(15000);
    const errors=[];
    page.on('pageerror',e=>(console.error(e.message), errors.push(e.message)));
    const version=await app.evaluate(({app})=>app.getVersion());
    console.log('Runtime version',version);
    assert.equal(version,'2.5.0');
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('index.html')).setContentSize(1480,960));
    const shot=async name=>{
      await page.waitForTimeout(900);
      if(process.env.KAI_SCREENSHOTS) await page.screenshot({path:path.resolve('media/kai-2.5-'+name+'.png')});
    };
    await page.getByLabel('Message Kai').waitFor();
    await page.waitForTimeout(2200);
    console.log('Workspace',await page.locator('.app').getAttribute('class'),await page.locator('.toast').allTextContents());
    const status=await page.evaluate(async()=>{const data=await window.kai.call('init');return [data.version,Boolean(data.hardware)]});
    assert.deepEqual(status,['2.5.0',true]);
    await page.evaluate(async()=>{await window.kai.call('config',{cloudVoiceAutoSubmit:false,continuousVoice:true})});
    assert.equal(await page.evaluate(async()=>(await window.kai.call('init')).config.continuousVoice),true);
    console.log('dialogs',await page.locator('dialog[open],[role=dialog]').allTextContents().then(items=>items.map(x=>x.slice(0,150))));
    const skip=page.getByRole('button',{name:/Skip|Not now|Maybe later/i}).first();
    if(await skip.isVisible()) await skip.click();

    const nav=async name=>page.getByRole('button',{name,exact:true}).first().click();
    await page.evaluate(()=>window.kai.call('save',{kind:'Task',text:'Review the Project Atlas reading guide'}));
    await nav('Settings');
    await page.locator('.settings aside').getByRole('button',{name:'General',exact:true}).click();
    await page.getByText('Version 2.5.0',{exact:true}).waitFor();
    await page.locator('.daily-settings input').click();
    await page.waitForFunction(async()=> (await window.kai.call('init')).config.dailyBriefing===true);
    await page.keyboard.press('Escape');
    await page.locator('.daily-briefing').waitFor();
    await page.locator('.daily-briefing li').waitFor();
    assert.match(await page.locator('.daily-briefing p').innerText(), /^1 open task · 0 overdue · 0 due soon$/);
    await shot('briefing');
    await nav('Office');
    await page.locator('#office25-title').fill('Project Atlas');
    await page.locator('#office25-content').fill('Launch plan\n\nBuild a field guide to the city’s quietest reading spots.\n\nWeek 1   •   Collect recommendations\nAsk readers for their favourite libraries, parks and cafés.\n\nWeek 2   •   Visit the shortlist\nCheck opening hours, accessibility and seating.\n\nWeek 3   •   Publish the guide\nShare a printable map and invite reader feedback.');
    await page.locator('#office25-title').click();
    await page.locator('.office25-header').click();
    await shot('office');
    assert.ok(await page.locator('#office25-content').evaluate(el=>el.clientWidth>450));
    const resize=async width=>app.evaluate(({BrowserWindow},w)=>BrowserWindow.getAllWindows().find(win=>win.webContents.getURL().endsWith('index.html')).setContentSize(w,w===1480?960:800),width);
    await resize(1024);
    await page.waitForTimeout(350);
    assert.ok(await page.locator('.office25').evaluate(el=>el.scrollWidth<=el.clientWidth+2));
    await resize(1480);
    await app.evaluate(({dialog},root)=>{
      dialog.showSaveDialog=async (_,opts)=>({canceled:false,filePath:root+'/'+opts.defaultPath});
    },root);
    for(const kind of ['docx','xlsx','pptx']){
      const result=await page.evaluate(kind=>window.kai.call('exportOffice',{kind,title:'Export',content:'Name,Status\nKai,Ready'}),kind);
      assert.equal(result.ok,true);
      assert.equal(fs.readFileSync(path.join(root,'Export.'+kind)).subarray(0,2).toString(),'PK');
    }
    await app.evaluate(({dialog})=>{dialog.showSaveDialog=async()=>({canceled:true})});
    assert.equal((await page.evaluate(()=>window.kai.call('exportOffice',{kind:'docx',title:'Canceled',content:'Test'}))).canceled,true);
    console.log('All Office formats and cancellation passed');
    await nav('Research');
    const source=path.join(root,'Atlas field notes.txt');
    fs.writeFileSync(source,'Project Atlas reading guide\nLibrary visits are planned for Tuesday morning. The riverside reading room has accessible seating and opens at nine. The park has covered benches near the north entrance.');
    await page.evaluate(path=>window.kai.call('knowledgeAdd',{paths:[path]}),source);
    await page.locator('#research-question').fill('Project Atlas reading guide');
    await nav('Start research');
    await page.locator('.r25-evidence li').first().waitFor();
    await shot('research');
    await nav('Office');
    assert.equal(await page.locator('#office25-title').inputValue(),'Project Atlas');
    await nav('Routines');
    await page.getByRole('button',{name:'Start recording',exact:true}).click();
    await nav('Home');
    await page.getByLabel('Message Kai').fill('/timer 5m');
    await page.getByLabel('Message Kai').press('Enter');
    await page.getByRole('button',{name:'Stop recording (1)',exact:true}).click();
    await page.getByText('Review recorded workflow',{exact:true}).waitFor();
    await page.locator('#routine-name').fill('Reading sprint');
    await page.locator('#routine-trigger').fill('reading sprint');
    await shot('routines');
    await page.locator('.kl-launcher').first().click();
    await page.locator('.kai-live').waitFor();
    await page.locator('#kl-queue-goal').fill('Find the reading list in the selected document');
    await page.locator('#kl-queue-add').click();
    await page.locator('#kl-queue-list li').first().waitFor();
    await page.locator('#kl-queue-review').click();
    await page.locator('#kl-queue-choose').waitFor();
    assert.ok(await page.locator('#kl-run').isDisabled());
    assert.deepEqual(errors,[]);
    console.log('Briefing, navigation, retained draft, timer recording and Live passed');
  }finally{await app.close()}
}
smoke().catch(err=>{console.error(err);process.exitCode=1});
