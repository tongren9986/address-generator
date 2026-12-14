const $ = selector => document.querySelector(selector)
const paths = {
  copy:'M9 9h11v12H9z M15 6V3H4v12h2',
  globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  tune:'M3 7h5m4 0h9M3 17h10m4 0h4M8 4v6h4V4zM13 14v6h4v-6z',
  spark:'M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9M19 2v6m-3-3h6',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  pin:'M6 3h12l-2 3v5l4 4H4l4-4V6zM12 15v7',
  swap:'M3 10a9 9 0 0 1 16-4l2 3m0-6v6h-6M21 14a9 9 0 0 1-16 4l-2-3m0 6v-6h6'
}
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
  const path = document.createElementNS(svg.namespaceURI,'path')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  path.setAttribute('d',paths[name])
  svg.append(path)
  return svg
}
document.querySelectorAll('[data-icon]').forEach(el => el.prepend(icon(el.dataset.icon)))
function el(tag,text='',cls='') {
  const node=document.createElement(tag)
  node.className=cls
  node.textContent=text
  return node
}
function button(text,action,symbol) {
  const b=el('button',text)
  if(symbol) b.prepend(icon(symbol))
  b.onclick=action
  return b
}
let timer
function toast(text) {
  clearTimeout(timer)
  $('#toast').textContent=text
  $('#toast').classList.add('show')
  timer=setTimeout(()=>$('#toast').classList.remove('show'),1900)
}
async function copy(value) {
  try {
    await navigator.clipboard.writeText(value)
    toast('已复制到剪贴板')
  } catch { toast('复制失败，请检查剪贴板权限') }
}
async function api(path,body) {
  const response=await fetch('/api/'+path,body && {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  })
  const data=await response.json()
  if(!response.ok) throw Error(typeof data.detail==='string'?data.detail:'请检查输入参数')
  return data
}

let country='US', count=1, current=[], version=0, lock=null
const catalog={}
const state=$('#state'), city=$('#city'), tax=$('#tax'), jp=$('#jp')
function cities(selected='',postal='') {
  const rows=catalog[country].filter(s=>[...state.options].some(o=>o.value===s.code) && (!state.value||s.code===state.value))
  city.replaceChildren(new Option('随机城市',''),...rows.flatMap(s=>s.cities.map(c=>{
    const option=new Option((jp.value==='native' && c.native || c.name)+' · '+c.postal,c.name)
    option.dataset.state=s.code
    option.dataset.postal=c.postal
    return option
  })))
  if(selected) {
    const option=[...city.options].find(o=>o.value===selected && (!postal||o.dataset.postal===postal))
    if(option) option.selected=true
    else city.add(new Option([selected,postal].filter(Boolean).join(' · ')+' · IP',selected,false,true))
  }
}
function selectCountry(code,region='',town='',postal='') {
  country=code
  for(const b of $('#countries').children) b.setAttribute('aria-pressed',b.dataset.id===country)
  $('#taxrow').hidden=country!=='US'
  $('#jprow').hidden=country!=='JP'
  const states=catalog[country].filter(s=>country!=='US'||!tax.checked||s.tax_note)
  state.replaceChildren(new Option('随机地区',''),...states.map(s=>new Option(
    s.name+' · '+s.code+(s.tax_note?' · '+s.tax_note:''),s.code)))
  state.value=region
  cities(town,postal)
}
function unlock() {
  ++version
  lock=null
  $('#info').hidden=true
  $('#status').textContent='离线模式'
  state.disabled=city.disabled=false
  for(const b of $('#countries').children) b.setAttribute('aria-pressed',b.dataset.id===country)
}

function stored(key) {
  try {
    const list=JSON.parse(localStorage.getItem(key))
    if(Array.isArray(list)) return list.filter(x=>x?.formatted_multiline && /^[A-Z]{2}$/.test(x.country_code))
  } catch {}
  return []
}
let recent, pins
const same=(x,y)=>x.formatted_multiline===y.formatted_multiline
const fixed=x=>pins.some(y=>same(x,y))
function save() {
  try {
    localStorage.setItem('address-history',JSON.stringify(recent))
    localStorage.setItem('address-pins',JSON.stringify(pins))
  } catch { toast('浏览器存储不可用，记录仅在本页保留') }
}
function toggle(x) {
  pins=fixed(x)?pins.filter(y=>!same(x,y)):[x,...pins]
  save()
  render()
}
function historyRows() {
  const rows=[...pins,...recent.filter(x=>!fixed(x))]
  $('#history').replaceChildren(...rows.map(x=>{
    const row=el('div','','row')
    const preview=button([x.country_code,x.city,x.address_line1,x.postal_code].join('  ·  '),()=>{
      unlock()
      selectCountry(catalog[x.country_code]?x.country_code:country)
      current=[x]
      render()
      $('#cards').scrollIntoView({behavior:'smooth'})
    })
    preview.className='preview'
    row.append(preview,button('复制',()=>copy(x.formatted_multiline),'copy'))
    if(fixed(x)) row.append(button('取消固定',()=>toggle(x),'pin'))
    return row
  }))
  if(!rows.length) $('#history').append(el('small','暂无历史记录'))
  $('#clear').disabled=!recent.length
}
const fields={
  address_line1:'Address Line 1', address_line2:'Address Line 2', city:'City',
  state_name:'State / Province',postal_code:'Postal / ZIP Code',country_name:'Country',phone:'Phone'
}
function card(x,index) {
  const node=el('article')
  const actions=el('div','','actions')
  const pin=button(fixed(x)?'已固定':'固定',()=>toggle(x),'pin')
  pin.setAttribute('aria-pressed',fixed(x))
  actions.append(el('strong','ADDRESS / '+String(index+1).padStart(2,'0')),
    button('复制整段地址',()=>copy(x.formatted_multiline),'copy'),
    button('复制 JSON',()=>copy(JSON.stringify(x,null,2))),
    button('换一条',()=>generate(index),'swap'),pin)
  const title=el('div','','locality')
  if(catalog[x.country_code]) title.append(el('i','',x.country_code))
  title.append(el('h2',[x.city,x.state_name||x.country_name].filter(Boolean).join(' · ')))
  if(x.tax_note) title.append(el('span',x.tax_note,'tag'))
  node.append(actions,title)
  for(const [key,label] of Object.entries(fields)) {
    const row=el('div','','field')
    const value=x[key]
    const btn=button('复制',()=>copy(value),'copy')
    btn.disabled=!value
    btn.title='复制 '+label
    row.append(el('span',label),el('strong',value||'—',['postal_code','phone'].includes(key)?'mono':''))
    if(key==='state_name' && x.state_code) {
      const code=button(x.state_code,()=>copy(x.state_code),'copy')
      code.title='复制地区代码'
      row.append(code)
    }
    row.append(btn)
    node.append(row)
  }
  return node
}
function render() {
  $('#cards').replaceChildren(...current.map(card))
  historyRows()
}
function overrides(code,countryName,stateCode,stateName,town,postal) {
  return {override_country_code:code,override_country_name:countryName||null,
    override_state_code:stateCode||null,override_state_name:stateName||null,
    override_city:town||null,override_postal:postal||null}
}
async function generate(index) {
  const id=++version
  const x=current[index]
  const body=x?{
    ...overrides(x.country_code,x.country_name,x.state_code,x.state_name,x.city,x.postal_code),
    count:1,line2:Boolean(x.address_line2),
    japanese_style:x.country_name==='日本'?'native':'roman'
  }:{
    country,state:state.value||null,city:city.value||null,count,line2:$('#line2').checked,
    tax_free:country==='US'&&tax.checked,japanese_style:jp.value,
    override_postal:city.selectedOptions[0]?.dataset.postal,...lock
  }
  try {
    const {items}=await api('generate',body)
    if(id!==version) return
    if(x) current[index]=items[0]
    else current=items
    recent=[...items,...recent].slice(0,12)
    save()
    render()
  } catch(e) { toast(e.message) }
}
async function detect(manual) {
  unlock()
  selectCountry(country)
  const id=++version
  const info=$('#info')
  info.hidden=false
  info.textContent='正在查询 IP 归属地…'
  const body=manual?{ip:$('#ip').value.trim()||null,proxy_url:$('#proxy').value.trim()||null}:{}
  try {
    const g=await api('geoip/lookup',body)
    if(id!==version) return
    const place=[g.ip,g.country_name||g.country_code,g.state,g.city].filter(Boolean).join(' · ')
    $('#status').textContent=(body.ip?'指定 IP · ':'出口 · ')+place
    const m=g.match
    info.textContent=[body.ip?m.message.replace('出口 IP','指定 IP'):m.message,g.isp,g.timezone].filter(Boolean).join(' · ')
    if(m.country) {
      tax.checked=false
      lock=overrides(m.country,g.country_name,m.state,m.state_name,m.city,m.postal)
      if(catalog[m.country]) selectCountry(m.country,m.state,m.city,m.postal)
      else {
        for(const b of $('#countries').children) b.setAttribute('aria-pressed',false)
        state.replaceChildren(new Option(m.state_name||g.country_name,''))
        city.replaceChildren(new Option([m.city,m.postal].filter(Boolean).join(' · '),''))
        state.disabled=city.disabled=true
        $('#taxrow').hidden=$('#jprow').hidden=true
      }
      await generate()
    }
  } catch(e) { if(id===version) info.textContent=e.message }
  finally { $('#geo').disabled=$('#lookup').disabled=false }
}
async function start() {
  await Promise.all([...$('#countries').children].map(async b=>{
    const code=b.dataset.id
    catalog[code]=(await api('options?country='+code)).states
    b.onclick=()=>{unlock();selectCountry(code);generate()}
  }))
  recent=stored('address-history')
  pins=stored('address-pins')
  for(const b of $('#count').children) b.onclick=()=>{
    count=Number(b.textContent)
    for(const item of $('#count').children) item.setAttribute('aria-pressed',item===b)
  }
  state.onchange=()=>{
    const locked=Boolean(lock)
    unlock()
    cities()
    if(locked) generate()
  }
  city.onchange=()=>{
    const locked=Boolean(lock)
    unlock()
    const option=city.selectedOptions[0]
    if(option.dataset.state) state.value=option.dataset.state
    cities(city.value,option.dataset.postal)
    if(locked) generate()
  }
  tax.onchange=()=>{unlock();selectCountry(country);generate()}
  jp.onchange=()=>{cities(city.value,lock?.override_postal||city.selectedOptions[0]?.dataset.postal);generate()}
  $('.panel').addEventListener('change',()=>++version,true)
  $('#generate').onclick=()=>generate()
  $('#clear').onclick=()=>{recent=[];save();historyRows()}
  $('#more').onclick=()=>{
    $('#advanced').hidden=!$('#advanced').hidden
    $('#more').setAttribute('aria-expanded',!$('#advanced').hidden)
  }
  for(const b of [$('#geo'),$('#lookup')]) b.onclick=()=>{
    $('#geo').disabled=$('#lookup').disabled=true
    detect(b.id==='lookup')
  }
  selectCountry('US')
  if(recent.length) {
    const x=recent[0]
    jp.value=x.country_name==='日本'?'native':'roman'
    if(catalog[x.country_code]) selectCountry(x.country_code)
    current=[x]
    render()
  }
  else await generate()
}
start().catch(e=>toast(e.message))
