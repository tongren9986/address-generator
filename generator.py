import random

import phonenumbers

from datasets import DATA
from geoip import match, valid_postal


def countries():
    return [{"code": k, "name": v["name"]} for k, v in DATA.items()]


def options(country, tax_free=False):
    data = DATA[country]
    return [
        dict(code=k, name=s["name"], english=s["english"], tax_note=s["tax_note"],
             cities=[dict(name=c[0], postal=c[1], native=c[3] if len(c) > 3 else "") for c in s["cities"]])
        for k, s in data["states"].items()
        if country != "US" or not tax_free or k in data["tax_free"]
    ]


def international_phone(country):
    if country == "GB":
        return f"+44 7700 900{random.randrange(1000):03}"
    if country == "SG":
        return f"+65 6000 {random.randrange(10000):04}"
    example = phonenumbers.example_number(country)
    if not example:
        return "000 000 " + f"{random.randrange(10000):04}"
    formatted = phonenumbers.format_number(example, phonenumbers.PhoneNumberFormat.INTERNATIONAL)
    # Keep the country's spacing and prefix, use a placeholder subscriber number.
    prefix, _, number = formatted.partition(" ")
    digits = iter(f"{random.randrange(10000):04}"[::-1])
    return prefix + " " + "".join(next(digits, "0") if c.isdigit() else c for c in number[::-1])[::-1]


def generate(country="US", state=None, city=None, line2=False, japanese_style="roman", tax_free=False,
             override_country_code=None, override_country_name=None, override_state_code=None,
             override_state_name=None, override_city=None, override_postal=None):
    country = (override_country_code or country).upper()
    jp = country == "JP" and japanese_style == "native"
    note = ""
    if country not in DATA:
        country_name = override_country_name or country
        code, state_name = override_state_code or "", override_state_name or ""
        name, postal = override_city or city or "", override_postal or ""
    else:
        data = DATA[country]
        country_name = "日本" if jp else data["english"]
        if override_state_code or override_state_name or override_city:
            m = match(country, override_state_code or (None if override_state_name else state), override_state_name,
                      override_city or city, override_postal)
            code = m["state"]
            if not code:
                raise ValueError("无法识别地区")
            if tax_free and country == "US" and code not in data["tax_free"]:
                raise ValueError("地区与筛选条件不匹配")
            name, postal, area = m["city"], m["postal"], m["area"]
        else:
            choices = [(k, s) for k, s in data["states"].items()
                       if (not state or k == state)
                       and (not tax_free or country != "US" or k in data["tax_free"])
                       and (not city or any(city in (c[0], *c[3:]) for c in s["cities"]))]
            if not choices:
                raise ValueError("地区与城市或筛选条件不匹配")
            code, region = random.choice(choices)
            name, postal, area, *native = random.choice([
                c for c in region["cities"] if not city or city in (c[0], *c[3:])
            ])
            postal = valid_postal(country, code, override_postal) or postal
            if jp:
                name = native[0]
        region = data["states"][code]
        state_name = region["native" if jp else "english"]
        note = region["tax_note"]
    unit = random.randint(101, 899)
    second = ""
    if line2:
        second = f"{unit}号室" if jp else f"Unit {unit}"
    if country == "JP":
        a, b, c = random.randint(1, 5), random.randint(1, 30), random.randint(1, 25)
        first = f"{a}-{b}-{c} Soramori"
        if jp:
            first = f"空森{a}丁目{b}番{c}号"
        phone = f"+81 {area[1:]}-{'0' * (5 - len(area[1:]))}-{random.randrange(10000):04}"
    else:
        street = random.choice(["Asterbrook", "Junipercrest", "Elmridge", "Alderhaven"])
        suffix = random.choice(["Road", "Street", "Lane", "Avenue"])
        first = f"{random.randint(10, 9899)} {street} {suffix}"
        if country == "AU":
            phone = f"+61 {area[1:]} 5550 {random.randrange(10000):04}"
        elif country in ("US", "CA"):
            phone = f"+1 ({area}) 555-01{random.randrange(100):02}"
        else:
            phone = international_phone(country)
            if country in ("DE", "NL"):
                first = random.choice(["Lindenweg", "Rosenweg"] if country == "DE" else
                                      ["Lindenlaan", "Rozenstraat"]) + f" {random.randint(1, 250)}"
            elif country == "FR":
                first = f"{random.randint(1, 250)} rue des Lilas"
    if jp:
        lines = [f"〒{postal}", state_name + name + first, second, country_name, phone]
    elif country not in DATA:
        locality = " ".join(filter(None, [postal, name] if country in ("DE", "FR", "NL") else [name, postal]))
        lines = [first, second, locality, state_name or code, country_name, phone]
    else:
        locality = f"{name}, {state_name if country == 'JP' else code} {postal}"
        lines = [first, second, locality, country_name, phone]
    return dict(country_code=country, country_name=country_name, state_code=code,
                state_name=state_name, city=name, postal_code=postal, address_line1=first,
                address_line2=second, phone=phone, tax_note=note,
                formatted_multiline="\n".join(filter(None, lines)))
