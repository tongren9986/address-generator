import ipaddress
import re
import unicodedata

import httpx

from datasets import DATA


def normalize(value):
    value = unicodedata.normalize("NFKD", (value or "").casefold())
    value = "".join(c for c in value if not unicodedata.combining(c))
    value = re.sub(r"[- ](ku|shi|to|fu|ken|prefecture|metropolis)$", "", value.strip())
    return "".join(c for c in value if c.isalnum())


def region_code(country, code, state, city):
    regions = DATA[country]["states"]
    for value in (code, state):
        key = (value or "").strip().upper().removeprefix(country + "-")
        if country == "JP" and key.isdigit():
            key = key.zfill(2)
        if key in regions:
            return key
    name = normalize(state or code)
    if country == "US" and name in ("washingtondc", "dc", "washingtondistrictofcolumbia"):
        return "DC"
    for k, s in regions.items():
        if name and name in map(normalize, (s["english"], s["native"], s["name"])):
            return k
    town = normalize(city)
    if country == "JP" and town == "tokyo":
        return "13"
    hits = {k for k, s in regions.items() for row in s["cities"]
            if town and town in map(normalize, (row[0], *row[3:]))}
    return hits.pop() if len(hits) == 1 else None


CA_PREFIX = dict(ON="KLMNP", QC="GHJ", BC="V", AB="T", MB="R", SK="S", NS="B",
                 NB="E", NL="A", PE="C", NT="X", YT="Y", NU="X")

# Other cities can share a region's postal fallback without sharing its area code.
CITY_AREAS = {("US", "VA", "ashburn"): "703", ("US", "VA", "reston"): "703",
              ("US", "CA", "fremont"): "510"}


def valid_postal(country, state, postal):
    postal = (postal or "").strip()
    if country == "CA":
        m = re.fullmatch(r"([ABCEGHJKLMNPRSTVXY][0-9][ABCEGHJKLMNPRSTVWXYZ]) ?"
                         r"([0-9][ABCEGHJKLMNPRSTVWXYZ][0-9])", postal.upper())
        if m and m[1][0] in CA_PREFIX[state]:
            return f"{m[1]} {m[2]}"
    elif country == "JP":
        m = re.fullmatch(r"([0-9]{3})-?([0-9]{4})", postal)
        if m:
            return f"{m[1]}-{m[2]}"
    elif country == "US" and re.fullmatch("[0-9]{5}", postal):
        return postal
    elif country == "AU" and re.fullmatch("[0-9]{4}", postal):
        return postal
    return ""


def match(country, code, state, city, postal="", country_name=""):
    if country not in DATA:
        return dict(country=country, state=code, state_name=state, city=city, postal=postal,
                    message=f"当前出口 IP 位于 {country_name or country}，已按 IP 实际地区动态生成")
    key = region_code(country, code, state, city)
    if not key:
        return dict(country=None, state=None, city=city, message="无法确定 IP 所在地区，请手动选择。")
    region = DATA[country]["states"][key]
    town = normalize(city)
    row = next((r for r in region["cities"] if town in map(normalize, (r[0], *r[3:]))),
               region["cities"][0])
    valid = valid_postal(country, key, postal)
    label = "已按出口 IP 精准匹配" if valid and city else "已匹配 IP 地区，缺失或无效字段使用地区样例"
    city, postal = city or row[0], valid or row[1]
    return dict(country=country, state=key, state_name=region["english"], city=city, postal=postal,
                area=CITY_AREAS.get((country, key, town), row[2]),
                message=f"{label}：{region['english']} · {city} · {postal}")


def parse(data, requested):
    if not isinstance(data, dict) or data.get("success") is False or data.get("error"):
        raise ValueError
    def field(key):
        return data[key].strip()[:160] if isinstance(data.get(key), str) else ""

    ip = str(ipaddress.ip_address(field("ip")))
    country = (field("country_code") or field("country")).upper()
    if not re.fullmatch("[A-Z]{2}", country) or (requested and ip != requested):
        raise ValueError
    state, code, city = field("region") or field("region_name"), field("region_code"), field("city")
    connection, timezone = data.get("connection"), data.get("timezone")
    return dict(ip=ip, country_code=country, country_name=field("country_name") or field("country"),
                state=state, state_code=code, city=city, postal=field("postal"),
                isp=connection.get("isp") if isinstance(connection, dict) else field("org"),
                timezone=timezone.get("id") if isinstance(timezone, dict) else field("timezone"),
                match=match(country, code, state, city, field("postal"), field("country_name") or field("country")))


async def lookup(ip=None, proxy_url=None):
    if ip is not None:
        try:
            if "%" in ip:
                raise ValueError
            ip = str(ipaddress.ip_address(ip))
        except ValueError:
            raise ValueError("请输入有效的 IPv4 或 IPv6 地址") from None
    if proxy_url is not None:
        pattern = r"https?://(?:127\.0\.0\.1|localhost|\[::1\]):([1-9][0-9]{0,4})"
        m = re.fullmatch(pattern, proxy_url)
        if not m or int(m[1]) > 65535:
            raise ValueError("仅支持本机 HTTP/HTTPS 代理，例如 http://127.0.0.1:7890")
    urls = [f"https://ipwho.is/{ip or ''}", "https://ipapi.co/" + (ip + "/" if ip else "") + "json/"]
    async with httpx.AsyncClient(timeout=5, proxy=proxy_url, trust_env=False) as client:
        for url in urls:
            try:
                response = await client.get(url)
                response.raise_for_status()
                return parse(response.json(), ip)
            except (httpx.HTTPError, ValueError):
                continue
    raise RuntimeError("两个 IP 查询服务均不可用，请检查网络、代理或指定 IP 后重试。")
