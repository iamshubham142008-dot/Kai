const { _electron } = require('playwright-core'), fs=require('node:fs'),path=require('node:path'), assert=require('node:assert/strict')
const profile=fs.mkdtempSync(path.resolve('smoke-profile/real-'))
const local=path.join(profile,'Local'),roaming=path.join(profile,'Roaming')
for (const dir of [local,roaming]) fs.mkdirSync(dir)
;(async()=>{
let app,page
const errors=[]
try{
app=await _electron.launch({executablePath:path.resolve('runtime/Kai.exe'),env:{...process.env,LOCALAPPDATA:local,APPDATA:roaming,KAI_TEST_MODE:"1"}})
page=await app.firstWindow()
page.on('pageerror',e=>errors.push(e.message))
page.setDefaultTimeout(12000)
const button=name=>page.getByRole('button',{name,exact:true})
const shot=name=>page.screenshot({path:'verify-'+name+'.png',scale:'css'})
const input=page.getByLabel("Message Kai")

await page.locator('.engine small').getByText(/Set up AI|qwen/i).waitFor()
await page.evaluate(()=>{
 window.streams=[]
 const canvas=document.createElement('canvas')
 canvas.width=320
 canvas.height=180
 const ctx=canvas.getContext('2d')
 setInterval(()=>{ctx.fillStyle='#3559ac';ctx.fillRect(0,0,320,180);ctx.fillStyle='white';ctx.fillText(String(Date.now()),35,40)},75)
 Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async options=>{
 let stream
 if(options.audio){
   const audio=new AudioContext()
   const wave=audio.createOscillator()
   const target=audio.createMediaStreamDestination()
   wave.connect(target);wave.start();stream=target.stream
 }else stream=canvas.captureStream(12)
 window.streams.push(stream)
 return stream
 }})
})
await app.evaluate(({dialog})=>{dialog.showMessageBox=async(_w,config)=>({response:['Allow camera access?','Allow microphone access?'].includes(config.message)?1:0})})
await button('Camera').click()
await button('Test camera').click()
await page.getByText('Allow only what you need.',{exact:false}).waitFor()
assert.equal(await page.evaluate(()=>window.streams.length),0)
await page.getByRole('switch',{name:'Camera',exact:true}).click()
await page.locator('[aria-label="Camera"][aria-checked="true"]').waitFor()
await page.getByRole('switch',{name:'Microphone',exact:true}).click()
await page.locator('[aria-label="Microphone"][aria-checked="true"]').waitFor()
const tab=name=>page.locator('.settings aside').getByText(name,{exact:true})
await tab('Camera').click()
await button('Track hands').click()
await button('Stop tracking').waitFor()
await page.waitForTimeout(2800)
await page.locator('.dialog .preview.live canvas').waitFor()
await button('Stop tracking').click()
await button('Track hands').click()
await button('Stop tracking').waitFor()
await page.waitForTimeout(2300)
await button('Stop tracking').click()
console.log('PASS camera permission, synthetic frame processing, stop and restart')
await tab('Voice').click()
await button('Test microphone').click()
await button('Stop microphone').waitFor()
await page.waitForFunction(()=>document.querySelector('progress')?.value>0)
await button('Stop microphone').click()
await page.waitForFunction(()=>window.streams.every(s=>s.getTracks().every(t=>t.readyState==='ended')))
console.log('PASS synthetic microphone, level meter, release')
await tab('Diagnostics').click()
await button('Restart backend').click()
await page.getByText('Backend restarted').waitFor()
await button('Dismiss').click()
await input.fill('10 km to mi')
await input.press('Enter')
await page.getByText('6.2137 mi').waitFor()
console.log('PASS backend restart, unit conversion')
assert.deepEqual(errors,[])
} catch(err){console.log(err,errors);process.exitCode=1;if(page)await page.screenshot({path:'verify-failure.png',scale:'css'}).catch(()=>{})}
finally { if(app)await app.close() }
})()
