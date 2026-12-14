import test from 'node:test'
import assert from 'node:assert/strict'
import {catalog,generate,match,lookup,validPostal} from '../android/app/src/main/assets/www/engine.js'

test('all 119 regions and every sample city',()=>{
  assert.deepEqual(Object.fromEntries(Object.entries(catalog).map(([c,r])=>[c,r.length])),{US:51,JP:47,CA:13,AU:8})
  const au={ACT:26,NSW:20,NT:8,QLD:40,SA:50,TAS:70,VIC:30,WA:60}
  for(const [country,regions] of Object.entries(catalog)) for(const {code,cities} of regions) {
    for(const row of cities) {
      const sample=generate({country,state:code,city:row.name})
      assert.ok(cities.some(c=>c.name===row.name && c.postal===sample.postal_code))
      const x=generate({country,state:code,city:row.name,override_postal:row.postal})
      assert.deepEqual([x.city,x.postal_code,x.state_code],[row.name,row.postal,code])
      assert.equal(validPostal(country,code,row.postal),row.postal)
      if(country==='AU') assert.equal(Math.floor(+row.postal/1000),Math.floor(au[code]/10))
      if(country==='JP') {
        const y=generate({country,state:code,city:row.name,japanese_style:'native',line2:true})
        assert.equal(y.city,row.native)
        assert.match(y.formatted_multiline,/^〒.*\n.*丁目.*号\n\d+号室/)
        assert.match(x.address_line1,/Soramori/)
      }
    }
  }
  assert.equal(validPostal('CA','ON','m5v1a1'),'M5V 1A1')
  for(const invalid of ['V6B 1A1','M5D 1A1','M5V 1U1']) assert.equal(validPostal('CA','ON',invalid),'')
  assert.equal(validPostal('AU','NT','800'),'')
})

test('US sales tax filter',()=>{
  const eligible=['AK','DE','MT','NH','OR']
  assert.deepEqual(catalog.US.filter(s=>s.tax_note).map(s=>s.code).sort(),eligible)
  for(let i=0;i<100;i++) assert.ok(eligible.includes(generate({tax_free:true}).state_code))
  assert.throws(()=>generate({tax_free:true,state:'CA'}))
})

for(const [country,code,state,city,postal,phone] of [
  ['US','DC','Washington, D.C.','Washington','20511',/^\+1 \(202\)/],
  ['US','VA','Virginia','Ashburn','20149',/^\+1 \(703\)/],
  ['GB','ENG','England','London','SW1A 1AA',/^\+44/],
  ['DE','BE','Berlin','Berlin','10115',/^\+49/]
]) test('IP lock and swap '+city,()=>{
  const m=match(country,country==='US'?'':code,state,city,postal)
  assert.equal(m.state,code)
  let x={country_code:country,state_code:m.state,state_name:m.state_name,city:m.city,postal_code:m.postal}
  for(let i=0;i<10;i++){
    x=generate({override_country_code:x.country_code,override_state_code:x.state_code,
      override_state_name:x.state_name,override_city:x.city,override_postal:x.postal_code})
    assert.deepEqual([x.country_code,x.state_code,x.city,x.postal_code],[country,code,city,postal])
    assert.match(x.phone,phone)
  }
})

test('invalid input makes no requests, mismatched IP falls back, IPv6 normalizes',async t=>{
  const urls=[]
  t.mock.method(globalThis,'fetch',async url=>{
    urls.push(url)
    return Response.json({ip:urls.length===1?'192.0.2.1':'2001:db8::1',country_code:'US',
      region_code:'VA',city:'Ashburn',postal:'20149'})
  })
  await assert.rejects(lookup('999.0.0.1'))
  assert.equal(urls.length,0)
  assert.equal((await lookup('2001:0db8::1')).match.city,'Ashburn')
  assert.deepEqual(urls,['https://ipwho.is/2001:db8::1','https://ipapi.co/2001:db8::1/json/'])
})
