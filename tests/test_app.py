import asyncio
import re
import socket

import httpx
import pytest

import launcher
from app import app
from datasets import DATA
from generator import generate, options
from geoip import match

BASE = "http://127.0.0.1:18421"


def request(path, body=None, **headers):
    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url=BASE) as c:
            if body is None:
                return await c.get(path, headers=headers)
            return await c.post(path, json=body, headers=headers)
    return asyncio.run(run())


def test_catalog():
    for country, codes in {
        "US": ("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO "
               "MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY"),
        "JP": " ".join(f"{i:02}" for i in range(1, 48)),
        "CA": "ON BC AB QC MB NS SK NB NL PE NT YT NU", "AU": "NSW VIC QLD WA SA ACT TAS NT"
    }.items():
        assert set(DATA[country]["states"]) == set(codes.split())
        assert all(x["cities"] for x in options(country))
    assert "低税" in generate("CA", "AB")["tax_note"]


@pytest.mark.parametrize("country,code", [(c, k) for c,d in DATA.items() for k in d["states"]])
def test_formats(country, code):
    region = DATA[country]["states"][code]
    for town, postal, area, *native in region["cities"]:
        x = generate(country, code, town, True, override_postal=postal if code == "DC" else None)
        assert x["city"] == town and x["postal_code"] == postal
        assert x["address_line2"] and x["address_line2"] in x["formatted_multiline"]
        assert not generate(country, code, town)["address_line2"]
        if country in ("US", "CA"):
            assert re.fullmatch(r"[2-9][0-9]{2}", area)
            assert re.fullmatch(rf"\+1 \({area}\) 555-01\d\d", x["phone"])
        if country == "US":
            assert len(region["cities"]) >= 2 and re.fullmatch(r"\d{5}", postal)
        elif country == "CA":
            assert postal[0] in dict(ON="KLMNP", BC="V", AB="T", QC="GHJ", MB="R", NS="B",
                                     SK="S", NB="E", NL="A", PE="C", NT="X", YT="Y", NU="X")[code]
            assert re.fullmatch(r"[A-Z]\d[A-Z] \d[A-Z]\d", postal)
            assert not set(postal).intersection("DFIOQU")
        elif country == "JP":
            assert re.fullmatch(r"0[1-9]\d{0,2}", area)
            assert re.fullmatch(r"\d{3}-\d{4}", postal)
            assert x["formatted_multiline"].isascii()
            assert x["phone"].startswith("+81 "+area[1:]+"-")
            assert len(re.sub(r"\D", "", x["phone"])) == 11
            y = generate(country, code, town, True, "native")
            assert y["city"] == native[0] and region["native"] in y["formatted_multiline"]
            assert y["formatted_multiline"].startswith("〒") and "号室" in y["address_line2"]
            assert generate(country, code, y["city"])["city"] == town
        else:
            assert re.fullmatch(r"\d{4}", postal)
            assert postal.startswith(dict(NSW="2", VIC="3", QLD="4", SA="5", WA="6", ACT="26", TAS="7", NT="08")[code])
            assert area == dict(NSW="02", VIC="03", QLD="07", SA="08", WA="08", ACT="02", TAS="03", NT="08")[code]
            assert re.fullmatch(rf"\+61 {area[1:]} 5550 \d{{4}}", x["phone"])


def test_tax_filter_and_batch():
    codes = {"OR","DE","MT","NH","AK"}
    states = request("/api/options?tax_free=true").json()["states"]
    assert {s["code"] for s in states} == codes
    for n in [1,3,5]:
        items = request("/api/generate", {"count":n,"tax_free":True}).json()["items"]
        assert len(items) == n and all(x["state_code"] in codes for x in items)
    assert request("/api/generate", {"state":"CA","tax_free":True}).status_code == 400
    assert request("/api/generate", {"state":"OR","city":"Dover"}).status_code == 400
    assert request("/api/generate", {"count":2}).status_code == 422
    assert request("/api/generate", {"city":"Eugene"}).json()["items"][0]["state_code"] == "OR"


@pytest.mark.parametrize("headers,status", [
    ({},200), ({"origin":BASE},200), ({"origin":"http://127.0.0.1.evil"},403),
    ({"origin":"http://127.0.0.1:18420"},403), ({"host":"localhost"},403),
    ({"host":"127.0.0.1.evil"},403), ({"origin":"null"},403)
])
def test_security(headers, status):
    r = request("/api/health", **headers)
    assert r.status_code == status
    assert r.headers["cache-control"] == "no-store"
    assert r.headers["x-frame-options"] == "DENY"
    assert r.headers["x-content-type-options"] == "nosniff"
    assert "default-src 'self'" in r.headers["content-security-policy"]


def test_static_only():
    assert request("/").status_code == 200
    for path in ["/docs", "/openapi.json", "/%2e%2e/app.py", "/launcher.py"]:
        assert request(path).status_code == 404


@pytest.fixture(autouse=True)
def network(monkeypatch):
    calls, responses = [], []

    async def fake(self, req):
        calls.append(str(req.url))
        result = responses.pop(0)
        if isinstance(result, Exception):
            raise result
        return httpx.Response(200, json=result, request=req)

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", fake)
    return calls, responses


@pytest.mark.parametrize("body", [{"ip":ip} for ip in ["bad", "1.2.3.4/path", "fe80::1%12"]] + [
    {"proxy_url":p} for p in ["ftp://127.0.0.1:80","http://evil:80","http://127.0.0.1:65536",
    "http://127.0.0.1:0","http://127.0.0.1:80\n","http://u@localhost:80","https://localhost:90/"]
])
def test_geo_invalid(network,body):
    assert request("/api/geoip/lookup",body).status_code == 400
    assert not network[0]


def test_geo_primary(network):
    calls, responses = network
    responses.append(dict(ip="8.8.8.8",country_code="US",region="Oregon",city="Portland",
                          connection={"isp":"Test"},timezone={"id":"Pacific"}))
    g = request("/api/geoip/lookup",{"ip":"8.8.8.8","proxy_url":"http://127.0.0.1:7890"}).json()
    assert calls == ["https://ipwho.is/8.8.8.8"]
    assert g["match"]["state"] == "OR" and g["match"]["city"] == "Portland"
    assert g["isp"] == "Test" and g["timezone"] == "Pacific"


@pytest.mark.parametrize("ip", ["", "2001:db8::1"])
def test_geo_backup(network, ip):
    calls, responses = network
    responses.extend([{"success":False},dict(ip=ip or "8.8.8.8", country="CA", country_name="Canada",
                      region_code="QC",city="Montréal",org="ISP",timezone="Zone")])
    g = request("/api/geoip/lookup",{"ip":ip} if ip else {}).json()
    assert calls == ["https://ipwho.is/"+ip,"https://ipapi.co/"+(ip+"/" if ip else "")+"json/"]
    assert g["match"]["city"] == "Montréal" and g["isp"] == "ISP" and g["timezone"] == "Zone"


def test_geo_failure(network):
    network[1].extend([httpx.ReadTimeout("timeout"), {"error":True}])
    assert request("/api/geoip/lookup",{}).status_code == 502


def test_mapping():
    assert match("JP","JP-13","","Shibuya")["city"] == "Shibuya"
    assert match("AU","","Western Australia","Unknown")["state"] == "WA"
    assert match("US","OH","Ohio","Columbus")["state"] == "OH"
    assert match("GB","","","London")["country"] == "GB"
    assert match("US","","","Portland")["country"] is None


@pytest.mark.parametrize("country,region,code", [
    ("US", "Washington, D.C.", "DC"), ("US", "Washington", "WA"),
    ("JP", "Tokyo-to", "13"), ("JP", "Tokyo Metropolis", "13"),
    ("JP", "Ōsaka", "27"), ("JP", "Osaka Prefecture", "27"),
    ("JP", "東京都", "13"), ("CA", "QUÉBEC", "QC"), ("CA", "Quebec", "QC"),
])
def test_aliases(country, region, code):
    assert match(country, "", region, "")["state"] == code
    assert match(country, f"{country}-{code}".lower(), "", "")["state"] == code


@pytest.mark.parametrize("cc,country,region,code,city,postal,prefix", [
    ("US","United States","District of Columbia","DC","Washington","20511","+1 (202)"),
    ("US","United States","Virginia","VA","Ashburn","20147","+1 (703)"),
    ("US","United States","California","CA","Fremont","94538","+1 (510)"),
    ("JP","Japan","Tokyo-to","13","Shibuya","150-0001","+81 3"),
    ("CA","Canada","British Columbia","BC","Burnaby","V5G 1M2","+1 (604)"),
    ("AU","Australia","New South Wales","NSW","Parramatta","2150","+61 2"),
    ("GB","United Kingdom","England","ENG","London","SW1A 1AA","+44"),
    ("SG","Singapore","","","Singapore","018956","+65"),
    ("DE","Germany","Berlin","BE","Berlin","10115","+49"),
])
def test_geo_lock(network, cc, country, region, code, city, postal, prefix):
    network[1].append(dict(ip="192.0.2.1", country_code=cc, country=country, region=region,
                           region_code=code if cc not in DATA else "", city=city, postal=postal))
    m = request("/api/geoip/lookup", {}).json()["match"]
    assert ("精准匹配" if cc in DATA else "动态生成") in m["message"]
    assert m["state"] == code
    body = dict(override_country_code=m["country"], override_country_name=country,
                override_state_code=m["state"] or None, override_state_name=m["state_name"] or None,
                override_city=m["city"], override_postal=m["postal"], line2=True)
    for n in (1, 1, 5):
        items = request("/api/generate", dict(body, count=n)).json()["items"]
        assert len(items) == n
        for x in items:
            assert (x["country_code"], x["country_name"], x["state_code"]) == (cc, country, code)
            assert (x["state_name"], x["city"], x["postal_code"]) == (m["state_name"], city, postal)
            assert x["phone"].startswith(prefix)
            assert all(x[k] and x[k] in x["formatted_multiline"] for k in
                       ("city", "postal_code", "address_line1", "address_line2", "phone"))


@pytest.mark.parametrize("cc,state,postal", [
    ("US","VA",None), ("US","VA","1234"), ("JP","13","000-ABC"), ("AU","NT","800"),
    ("CA","BC","D1A 1B1"), ("CA","BC","M5V 1A1"),
])
def test_fallback(cc, state, postal):
    x = generate(cc, state, override_city="Other", override_postal=postal)
    assert x["city"] == "Other" and x["state_code"] == state
    assert x["postal_code"] in {r[1] for r in DATA[cc]["states"][state]["cities"]}


@pytest.mark.parametrize("field", ["country_code","country_name","state_code","state_name","city","postal"])
def test_invalid_override(field):
    for value in ["<script>", "X"*200, "a\nb"]:
        assert request("/api/generate", {"override_"+field:value}).status_code == 422


def test_duplicate(monkeypatch):
    opened = []
    monkeypatch.setenv("ADDRESS_GENERATOR_PORT","18421")
    monkeypatch.setattr(httpx,"get",lambda *a,**kw: request("/api/health"))
    monkeypatch.setattr(launcher,"open_window",opened.append)
    assert launcher.main() == 0 and opened == [BASE]


def test_conflict(monkeypatch,capsys):
    monkeypatch.setattr(httpx,"get",lambda *a,**kw: httpx.Response(200,json={"ok":True}))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        sock.listen()
        monkeypatch.setenv("ADDRESS_GENERATOR_PORT",str(sock.getsockname()[1]))
        assert launcher.main() == 2
        assert "占用" in capsys.readouterr().out
