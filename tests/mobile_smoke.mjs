// Node 24, Edge DevTools Protocol, no npm dependencies.
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
import {createServer} from 'node:http'

const edgePath=String.raw`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`
const profile=mkdtempSync(join(tmpdir(),'address-smoke-'))
const host='127.0.0.1'
const server=createServer((req,res)=>{
  const file=req.url.replace(/^\/assets\/www\//,'')
  if(!/^[a-z-]+\.(html|js|css|svg)$/.test(file)) return res.writeHead(404).end()
  const types={html:'text/html',js:'text/javascript',css:'text/css',svg:'image/svg+xml'}
  res.setHeader('Content-Type',types[file.split('.')[1]])
  res.end(readFileSync('android/app/src/main/assets/www/'+file))
}).listen(0,host)
await once(server,'listening')
const origin='http://'+host+':'+server.address().port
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
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1})
  await send('Page.navigate',{url:origin+'/assets/www/index.html'})
  await wait("!!document.querySelector('article .US')")
  assert.equal(await evaluate('document.documentElement.scrollWidth'),390)
  assert.ok(await evaluate('document.images[0].naturalWidth > 0'))
  await click('#tax')
  assert.equal(await evaluate("document.querySelector('#state').length"),6)
  await choose('#state','OR')
  await click('#count button:nth-child(2)')
  await click('#generate')
  assert.equal(await evaluate("document.querySelectorAll('article').length"),3)
  await click('.actions button')
  await wait("document.querySelector('#toast').classList.contains('show')")
  assert.equal((await evaluate("navigator.clipboard.readText()")).replaceAll("\r\n","\n"),await evaluate("JSON.parse(localStorage.getItem('address-history'))[0].formatted_multiline"))
  await click('.actions button:last-child')
  await send('Page.reload')
  await wait("!!document.querySelector('#history button')")
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('address-pins')).length"),1)
  await evaluate("window.AndroidBridge={copyText(v){window.copied=v;return true}}")
  await click('.field button')
  assert.equal(await evaluate('window.copied'),await evaluate("document.querySelector('.field strong').textContent"))
  await evaluate("window.fetch=async()=>Response.json({ip:'192.0.2.1',country_code:'US',region_code:'VA',city:'Ashburn',postal:'20149'})")
  await click('#geo')
  await wait("document.querySelector('article').textContent.includes('20149')")
  await click('.actions button:nth-of-type(3)')
  assert.ok(await evaluate("document.querySelector('article').textContent.includes('Ashburn') && document.querySelector('article').textContent.includes('20149')"))
  await choose('#state','DC')
  assert.equal(await evaluate("document.querySelector('#status').textContent"),'离线模式')
  assert.ok(await evaluate("!document.querySelector('article').textContent.includes('Ashburn')"))
  assert.deepEqual(urls.filter(url=>!url.startsWith(origin+'/')),[])
  assert.deepEqual(await evaluate('violations'),[])
  assert.deepEqual(issues,[])
  console.log('PASS Edge 390x844, batch, clipboard, pin persistence, mock bridge and IP lock/unlock, zero external requests or errors')
} finally {
  if(ws?.readyState===1) await send('Browser.close').catch(()=>{})
  ws?.close()
  server.close()
  server.closeAllConnections()
  await sleep(600)
  for(const p of [browser]){
    if(p && p.exitCode===null) spawnSync('taskkill.exe',['/PID',String(p.pid),'/T','/F'],{windowsHide:true})
  }
  await until(()=>[browser].every(p=>!p||p.exitCode!==null||p.signalCode),'process cleanup')
  for(const url of [origin,debug].filter(Boolean)) await assert.rejects(fetch(url,{signal:AbortSignal.timeout(1000)}))
  rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:250})
  console.log('PASS process and port cleanup',origin,debug)
}
