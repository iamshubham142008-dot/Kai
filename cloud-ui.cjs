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
await app.evaluate(()=>{
 globalThis.sent=[]
 globalThis.fetch=async (url,options)=>{
  const body=options.body&&JSON.parse(options.body)
  if(!body)return Response.json({data:[{id:'gpt-6-luna'}]})
  globalThis.sent.push({url,body})
  if(JSON.stringify(body).includes('wait-please')){
    return new Promise((ok,reject)=>options.signal.addEventListener('abort',()=>reject(Error('abort')),{once:true}))
  }
  const reply='cloud result '+globalThis.sent.length
  const records=url.includes('googleapis')?[{candidates:[{content:{parts:[{text:reply}]},finishReason:'STOP'}]}]:url.includes('anthropic')?[{type:'content_block_delta',delta:{type:'text_delta',text:reply}},{type:'message_stop'}]:url.includes('/responses')?[{type:'response.output_text.delta',delta:reply},{type:'response.completed'}]:[{choices:[{delta:{content:reply},finish_reason:'stop'}]}]
  return new Response(records.map(entry=>'data: '+JSON.stringify(entry)+'\n\n').join(''),{headers:{'content-type':'text/event-stream'}})
 }
})
const submit=async(text)=>{await input.fill(text);await button('Send').click()}
await submit('/note private-marker')
await page.getByText('Saved in Memory.').waitFor()
for(const [index,id] of ['openai','gemini','anthropic','deepseek','xai','mistral','groq'].entries()){
 await page.locator('.engine').click()
 await page.locator('.connections__mode').last().click()
 await page.selectOption('#connections-provider',id)
 await page.locator('#connections-key').fill('dummy-not-a-key-'+id)
 if(!index){await button('Load models / test key').click();await page.getByText('Models loaded.').waitFor()}
 await button('Save & activate').click()
 await page.getByText('Key saved',{exact:true}).waitFor()
 await button('Dismiss').click()
 await submit('Explain rain in one line '+id)
 await page.getByText('cloud result '+(index+1),{exact:true}).waitFor()
 const payload=await app.evaluate(()=>JSON.stringify(globalThis.sent.at(-1)))
 assert(!payload.includes('private-marker')&&!payload.includes('cloud result')&&!payload.includes('dummy-not-a-key'))
 console.log('PASS isolated stream',id)
}
await submit('What about hail?')
await page.getByText('cloud result 8',{exact:true}).waitFor()
assert((await app.evaluate(()=>JSON.stringify(globalThis.sent.at(-1)))).includes('cloud result 7'))
await submit('wait-please')
await button('Stop').click()
await page.getByText('Stopped.',{exact:true}).waitFor()
await button('Edit & retry').click()
assert.equal(await input.inputValue(),'wait-please')
console.log('PASS same-model history, cancel and retry')
await page.reload()
await page.locator('.engine.cloud').waitFor()
const settings=fs.readFileSync(path.join(local,'Kai/config/connections.json'),'utf8')
assert(!settings.includes('dummy-not-a-key'))
assert.equal(Object.keys(JSON.parse(settings).providers).length,7)
console.log('PASS Windows storage and reload')
assert.deepEqual(errors,[])
} catch(err){console.log(err,errors);process.exitCode=1;if(page)await page.screenshot({path:'verify-failure.png',scale:'css'}).catch(()=>{})}
finally { if(app)await app.close() }
})()
