import data from './regions-data.js'
import phones from './phones.js'

export const catalog = {}
for (const [country, entry] of Object.entries(data)) {
  catalog[country] = Object.entries(entry.states).sort(([a],[b]) => country === 'JP' ? Number(a)-Number(b) : 0).map(([code, region]) => ({
    ...region, code,
    cities: region.cities.map(([name, postal, area, native]) => ({name, postal, area, native}))
  }))
}

const prefixes = {ON:'KLMNP', QC:'GHJ', BC:'V', AB:'T', MB:'R', SK:'S', NS:'B',
  NB:'E', NL:'A', PE:'C', NT:'X', YT:'Y', NU:'X'}
const areas = {'US-VA-ashburn':'703', 'US-VA-reston':'703', 'US-CA-fremont':'510'}
const norm = value => (value || '').normalize('NFKD').toLowerCase().trim()
  .replace(/\p{M}/gu,'').replace(/[- ](ku|shi|to|fu|ken|prefecture|metropolis)$/,'')
  .replace(/[^\p{L}\p{N}]/gu,'')
const matches = (row, town) => town && [row.name,row.native].some(v => norm(v) === town)

export function validPostal(country, code, value='') {
  const postal = value.trim().toUpperCase()
  if (country === 'CA') {
    const m = /^([ABCEGHJKLMNPRSTVXY]\d[ABCEGHJKLMNPRSTVWXYZ]) ?(\d[ABCEGHJKLMNPRSTVWXYZ]\d)$/.exec(postal)
    if (m && prefixes[code]?.includes(m[1][0])) return m[1]+' '+m[2]
  }
  if (country === 'JP' && /^\d{3}-?\d{4}$/.test(postal)) return postal.slice(0,3)+'-'+postal.slice(-4)
  if (country === 'US' && /^\d{5}$/.test(postal)) return postal
  if (country === 'AU' && /^\d{4}$/.test(postal)) return postal
  return ''
}

function findRegion(country, code, state, town) {
  const regions = catalog[country]
  for (const field of [code,state]) {
    let key = (field || '').trim().toUpperCase().replace(country+'-', '')
    if (country === 'JP' && /^\d$/.test(key)) key = '0'+key
    const hit = regions.find(s => s.code === key)
    if (hit) return hit
  }
  const name = norm(state || code)
  if (country === 'US' && ['washingtondc','dc','washingtondistrictofcolumbia'].includes(name))
    return regions.find(s => s.code === 'DC')
  const hit = name && regions.find(s => [s.english,s.native,s.name].map(norm).includes(name))
  if (hit) return hit
  if (country === 'JP' && town === 'tokyo') return regions.find(s => s.code === '13')
  const hits = regions.filter(s => s.cities.some(c => matches(c,town)))
  if (hits.length === 1) return hits[0]
}

export function match(country, code, state, city, postal, countryName) {
  if (!catalog[country]) return {country,state:code,state_name:state,city,postal,
    message:'已按 IP 实际地区动态生成 · '+(countryName || country)}
  const town = norm(city)
  const region = findRegion(country,code,state,town)
  if (!region) return {message:'无法确定 IP 所在地区，请手动选择。'}
  const row = region.cities.find(c => matches(c,town)) || region.cities[0]
  const valid = validPostal(country,region.code,postal)
  const label = valid && city ? '已按出口 IP 匹配' : '缺失或无效字段使用地区样例'
  return {country,state:region.code,state_name:region.english,city:city || row.name,postal:valid || row.postal,
    area:areas[[country,region.code,town].join('-')] || row.area,
    message:[label,region.english,city || row.name,valid || row.postal].join(' · ')}
}

const random = (a,b) => a + Math.floor(Math.random()*(b-a+1))
const pick = list => list[random(0,list.length-1)]
const digits = n => String(random(0,10**n-1)).padStart(n,'0')

function phoneFor(country, area) {
  if (country === 'JP') return '+81 '+area.slice(1)+'-'+'0'.repeat(6-area.length)+'-'+digits(4)
  if (country === 'AU') return '+61 '+area.slice(1)+' 5550 '+digits(4)
  if (country === 'US' || country === 'CA') return '+1 ('+area+') 555-01'+digits(2)
  if (country === 'GB') return '+44 7700 900'+digits(3)
  if (country === 'SG') return '+65 6000 '+digits(4)
  const template = phones[country] || '000 000 ####'
  let remaining = template.split('#').length-1
  return template.replace(/#/g, () => --remaining < 4 ? digits(1) : '0')
}

export function generate(o={}) {
  const country = o.override_country_code || o.country || 'US'
  const jp = country === 'JP' && o.japanese_style === 'native'
  const countryName = jp ? '日本' : data[country]?.english || o.override_country_name || country
  let code = o.override_state_code || o.state || ''
  let state = o.override_state_name || ''
  let city = o.override_city || o.city || ''
  let postal = o.override_postal || ''
  let area, note = ''
  if (catalog[country]) {
    const town = norm(city)
    let region
    if (o.override_country_code) {
      const m = match(country,code,state,city,postal)
      if (!m.country) throw Error(m.message)
      region = catalog[country].find(s => s.code === m.state)
      city = m.city
      postal = m.postal
      area = m.area
      const local = region.cities.find(c => matches(c,town))
      if (country === 'JP' && local) city = jp ? local.native : local.name
    } else {
      region = pick(catalog[country].filter(s => (!code || s.code === code) &&
        (!o.tax_free || country !== 'US' || s.tax_note) &&
        (!city || s.cities.some(c => c.name === city || c.native === city))))
      if (!region) throw Error('地区与城市或筛选条件不匹配')
      const row = pick(region.cities.filter(c => !city || c.name === city || c.native === city))
      city = jp ? row.native : row.name
      postal = validPostal(country,region.code,postal) || row.postal
      area = row.area
    }
    code = region.code
    state = jp ? region.native : region.english
    note = region.tax_note
  }
  const unit = random(101,899)
  const second = o.line2 ? (jp ? unit+'号室' : 'Unit '+unit) : ''
  let first
  if (country === 'JP') {
    const a=random(1,5), b=random(1,30), c=random(1,25)
    first = jp ? '空森'+a+'丁目'+b+'番'+c+'号' : [a,b,c].join('-')+' Soramori'
  } else if (country === 'DE' || country === 'NL') {
    first = pick(country === 'DE' ? ['Lindenweg','Rosenweg'] : ['Lindenlaan','Rozenstraat'])+' '+random(1,250)
  } else if (country === 'FR') first = random(1,250)+' rue des Lilas'
  else first = [random(10,9899),pick(['Asterbrook','Junipercrest','Elmridge','Alderhaven']),
    pick(['Road','Street','Lane','Avenue'])].join(' ')
  const phone = phoneFor(country,area)
  let lines
  if (jp) lines = ['〒'+postal,state+city+first,second]
  else if (catalog[country]) lines = [first,second,city+', '+(country === 'JP' ? state : code)+' '+postal]
  else {
    const locality = ['DE','FR','NL'].includes(country) ? [postal,city] : [city,postal]
    lines = [first,second,locality.filter(Boolean).join(' '),state || code]
  }
  return {country_code:country,country_name:countryName,state_code:code,state_name:state,city,
    postal_code:postal,address_line1:first,address_line2:second,phone,tax_note:note,
    formatted_multiline:[...lines,countryName,phone].filter(Boolean).join('\n')}
}

function canonicalIp(ip) {
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(ip) && ip.split('.').every(n => +n <= 255 && String(+n) === n)) return ip
  if (/^[a-fA-F0-9:.]+$/.test(ip) && ip.includes(':')) {
    try { return new URL('https://['+ip+']/').hostname.slice(1,-1) } catch {}
  }
  throw Error('请输入有效的 IPv4 或 IPv6 地址')
}

export async function lookup(input) {
  const requested = input ? canonicalIp(input) : ''
  for (const url of ['https://ipwho.is/'+requested,'https://ipapi.co/'+(requested ? requested+'/' : '')+'json/']) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(),6000)
    try {
      const response = await fetch(url,{signal:controller.signal,credentials:'omit',cache:'no-store',redirect:'error'})
      if (!response.ok) continue
      const g = await response.json()
      const field = v => typeof v === 'string' ? v.trim().slice(0,160) : ''
      if (!g || g.error || g.success === false) continue
      const ip = canonicalIp(field(g.ip))
      const country = field(g.country_code || g.country).toUpperCase()
      if (!/^[A-Z]{2}$/.test(country) || (requested && ip !== requested)) continue
      const name = field(g.country_name || g.country)
      const state = field(g.region || g.region_name), city = field(g.city)
      const result = match(country,field(g.region_code),state,city,field(g.postal),name)
      if (!result.country || (!catalog[country] && !city && !state)) continue
      return {ip,country_code:country,country_name:name,state,city,match:result,
        isp:field(g.connection?.isp || g.org),timezone:field(g.timezone?.id || g.timezone)}
    } catch {
      // Network, CORS or malformed provider response. Try the next provider.
    } finally { clearTimeout(timer) }
  }
  throw Error('两个 IP 服务均未返回可用地区，请检查网络或手动选择。')
}
