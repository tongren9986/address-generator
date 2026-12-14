// Node 24, Edge DevTools Protocol, no npm dependencies.
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {writeFileSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
import {createServer} from 'node:net'

const edgePath=String.raw`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`
const profile=mkdtempSync(join(tmpdir(),'address-smoke-'))
const host='127.0.0.1'
const reservation=createServer().listen(0,host)
await once(reservation,'listening')
const port=reservation.address().port
reservation.close()
await once(reservation,'close')
const origin='http://'+host+':'+port
const server=spawn(process.env.SMOKE_EXE||'.venv/Scripts/python.exe',process.env.SMOKE_EXE?['--no-browser']:['launcher.py','--no-browser'],
  {windowsHide:true,env:{...process.env,ADDRESS_GENERATOR_PORT:String(port)},stdio:'inherit'})
let browser, ws, debug
const issues=[], urls=[]
async function until(fn,label) {
  for(let i=0;i<120;i++){
    try { const result=await fn(); if(result) return result } catch {}
    await sleep(80)
  }
  throw Error('Timed out '+label)
}
let serial=0
const callbacks=new Map()
function send(method,params={}) {
  return new Promise((resolve,reject)=>{
    const id=++serial
    const timer=setTimeout(()=>reject(Error(method)),5000)
    callbacks.set(id,m=>{
      clearTimeout(timer)
      callbacks.delete(id)
      if(m.error) reject(Error(JSON.stringify(m.error)))
      else resolve(m.result)
    })
    ws.send(JSON.stringify({method,params,id}))
  })
}
async function evaluate(expression) {
  const r=await send('Runtime.evaluate',{expression,returnByValue:true,userGesture:true,awaitPromise:true})
  if(r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description||expression)
  return r.result.value
}
const wait=expr=>until(()=>evaluate(expr),expr)
const click=selector=>evaluate("document.querySelector('"+selector+"').click()")
const choose=(sel,v)=>evaluate("(()=>{const s=document.querySelector('"+sel+"');s.value='"+v+"';s.dispatchEvent(new Event('change',{bubbles:true}))})()")
try {
  await until(async()=> (await (await fetch(origin+'/api/health')).json()).app==='address-generator','HTTP')
  for(const [country,count] of Object.entries({US:51,JP:47,CA:13,AU:8})) {
    const {states}=await (await fetch(origin+'/api/options?country='+country)).json()
    assert.equal(new Set(states.map(s=>s.code)).size,count)
    if(country==='US') assert.equal(states.find(s=>s.code==='DC').english,'District of Columbia')
  }
  const request=async body=>(await (await fetch(origin+'/api/generate',{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json()).items[0]
  const dc=await request({override_state_name:'Washington, D.C.',override_city:'Washington',override_postal:'20511'})
  assert.deepEqual([dc.state_code,dc.city,dc.postal_code],['DC','Washington','20511'])
  assert.match((await request({override_country_code:'DE',override_city:'Berlin'})).phone,/^\+49 /)
  console.log('PASS HTTP',process.env.SMOKE_EXE||'source','51/47/13/8, Washington DC 20511, DE phone')
  browser=spawn(edgePath,['--headless=new','--no-first-run','--disable-background-networking',
    '--disable-sync','--no-default-browser-check','--window-size=1280,960','--remote-debugging-port=0',
    '--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'})
  debug='http://127.0.0.1:'+await until(()=>readFileSync(join(profile,'DevToolsActivePort'),'utf8').split(/\s/)[0],'Edge')
  const target=await until(async()=> (await (await fetch(debug+'/json/list')).json()).find(t=>t.type==='page'),'target')
  ws=new WebSocket(target.webSocketDebuggerUrl)
  ws.onmessage=({data})=>{
    const m=JSON.parse(data)
    if(m.id) return callbacks.get(m.id)?.(m)
    if(m.method==='Network.requestWillBeSent') urls.push(m.params.request.url)
    if(m.method==='Runtime.exceptionThrown'||(m.method==='Log.entryAdded'&&m.params.entry.level==='error')) issues.push(m.params)
  }
  await once(ws,'open')
  for(const domain of ['Page','Network','Runtime','Log']) await send(domain+'.enable')
  await send('Emulation.setFocusEmulationEnabled',{enabled:true})
  await send('Browser.grantPermissions',{origin,permissions:['clipboardReadWrite','clipboardSanitizedWrite']})
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"window.violations=[];document.addEventListener('securitypolicyviolation',e=>violations.push(e.blockedURI))"})
  await send('Page.navigate',{url:origin})
  await wait("!!document.querySelector('article .US')")
  if(process.env.SMOKE_SCREENSHOT){
    await sleep(700)
    writeFileSync(process.env.SMOKE_SCREENSHOT,Buffer.from((await send('Page.captureScreenshot')).data,'base64'))
  }
  await click('#tax')
  await wait("document.querySelector('#state').length===6 && !!document.querySelector('.tag')")
  await choose('#state','OR')
  await choose('#city','Eugene')
  await click('#line2')
  await click('#count button:nth-child(3)')
  await click('#generate')
  await wait("document.querySelectorAll('article').length===5 && [...document.querySelectorAll('article h2')].every(h=>h.textContent.includes('Eugene'))")
  const previous=await evaluate("document.querySelector('.field strong').textContent")
  await click('.actions button:nth-of-type(3)')
  await wait("document.querySelector('.field strong').textContent!=="+JSON.stringify(previous))
  assert.match(await evaluate("document.querySelector('article h2').textContent"),/Eugene/)
  const clipboard=async()=> (await evaluate('navigator.clipboard.readText()')).replaceAll('\r','')
  await click('.actions button:nth-of-type(2)')
  const x=JSON.parse(await clipboard())
  for(const [selector,value] of [['.field button',x.address_line1],['.field button[title="复制地区代码"]',x.state_code],['.actions button',x.formatted_multiline]]){
    await evaluate("document.querySelector('#toast').classList.remove('show')")
    await click(selector)
    await wait("document.querySelector('#toast.show')?.textContent.includes('已复制')")
    assert.equal(await clipboard(),value)
  }
  await click('.actions button:last-child')
  await click('#count button')
  for(const code of ['JP','CA','AU','US']){
    await click('#countries [data-id="'+code+'"]')
    await wait("!!document.querySelector('article ."+code+"')")
    if(code==='JP'){
      await choose('#jp','native')
      await wait("document.querySelector('.field strong').textContent.includes('丁目')")
    }
  }
  await click('#clear')
  await wait("document.querySelectorAll('.row').length===1")
  await click('.preview')
  await wait("document.querySelector('article h2').textContent.includes('Eugene')")
  assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true)
  assert.deepEqual(await evaluate('window.violations'),[])
  assert.deepEqual(issues,[])
  assert.deepEqual(urls.filter(u=>!u.startsWith(origin+'/')||u.includes('/geoip/')),[])
  // Replace only the lookup response. No public IP service is contacted.
  const mock=async (cc,country,state,region,city,postal,message)=>{
    const data={ip:'192.0.2.2',country_name:country,country_code:cc,state:region,city,postal,
      match:{country:cc,state,state_name:region,city,postal,message}}
    await evaluate(`window.realFetch??=window.fetch;window.fetch=(url,opts)=>url.endsWith('/geoip/lookup')
      ? Promise.resolve(Response.json(${JSON.stringify(data)})):window.realFetch(url,opts);true`)
  }
  const locked=async (city,postal,n)=>wait(`document.querySelectorAll('article').length===${n}
    && [...document.querySelectorAll('article')].every(a=>a.querySelector('h2').textContent.includes('${city}')
    && a.querySelector('.mono').textContent==='${postal}')`)
  await mock('US','United States','DC','District of Columbia','Washington','20511','已按出口 IP 精准匹配：District of Columbia · Washington · 20511')
  await click('#geo')
  await locked('Washington','20511',1)
  await wait("document.querySelector('#state').value==='DC' && document.querySelector('#info').textContent.includes('20511')")
  for(const args of [
    ['US','United States','VA','Virginia','Ashburn','20147','已按出口 IP 精准匹配'],
    ['GB','United Kingdom','ENG','England','London','SW1A 1AA','当前出口 IP 位于 United Kingdom，已按 IP 实际地区动态生成']
  ]) {
    await mock(...args)
    await click('#count button')
    await click('#geo')
    await locked(args[4],args[5],1)
    const old=await evaluate("document.querySelector('.field strong').textContent")
    await click('.actions button:nth-of-type(3)')
    await wait("document.querySelector('.field strong').textContent!=="+JSON.stringify(old))
    await locked(args[4],args[5],1)
    await click('#count button:nth-child(3)')
    await click('#generate')
    await locked(args[4],args[5],5)
    if(args[0]==='US'){
      await choose('#city','Richmond')
      await click('#generate')
      await locked('Richmond','23219',5)
      await wait("document.querySelector('#info').hidden")
    }
  }
  await click('#countries [data-id="AU"]')
  await wait("!!document.querySelector('article .AU') && !document.querySelector('#state').disabled")
  assert.deepEqual(await evaluate('window.violations'),[])
  assert.deepEqual(issues,[])
  assert.deepEqual(urls.filter(u=>!u.startsWith(origin+'/')||u.includes('/geoip/')),[])
  console.log('PASS simulated GeoIP auto selection and locked city, batch, swap, manual unlock, dynamic GB.')
  console.log('PASS Edge HTTP, four countries, JP native, tax filter, batch, swap, JSON/field/full clipboard + toast, pin/history.',urls.length,'local requests, zero external requests or CSP violations.')
} finally {
  if(ws?.readyState===1) await send('Browser.close').catch(()=>{})
  ws?.close()
  await sleep(600)
  for(const p of [browser,server]){
    if(p && p.exitCode===null) spawnSync('taskkill.exe',['/PID',String(p.pid),'/T','/F'],{windowsHide:true})
  }
  await until(()=>[browser,server].every(p=>!p||p.exitCode!==null||p.signalCode),'process cleanup')
  for(const url of [origin,debug].filter(Boolean)) await assert.rejects(fetch(url,{signal:AbortSignal.timeout(1000)}))
  rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:250})
  console.log('PASS process and port cleanup',origin,debug)
}
