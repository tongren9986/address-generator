import re
import sys
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from generator import countries, generate, options
from geoip import lookup

ROOT = Path(sys._MEIPASS) if getattr(sys, "frozen", False) else Path(__file__).parent
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
Country = Literal["US", "JP", "CA", "AU"]
PLACE = r"^[\p{L}\p{M}0-9][\p{L}\p{M}0-9 .,'’()&/·-]*$"


class Gen(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    country: Country = "US"
    state: str | None = None
    city: str | None = None
    line2: bool = False
    japanese_style: Literal["roman", "native"] = "roman"
    count: Literal[1, 3, 5] = 1
    tax_free: bool = False
    override_country_code: str | None = Field(None, pattern=r"^[A-Za-z]{2}$")
    override_country_name: str | None = Field(None, max_length=100, pattern=PLACE)
    override_state_code: str | None = Field(None, max_length=16, pattern=r"^[a-zA-Z0-9-]+$")
    override_state_name: str | None = Field(None, max_length=120, pattern=PLACE)
    override_city: str | None = Field(None, max_length=120, pattern=PLACE)
    override_postal: str | None = Field(None, max_length=20, pattern=r"^[\p{L}0-9 -]+$")


class Geo(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ip: str | None = None
    proxy_url: str | None = None


@app.middleware("http")
async def security(request: Request, call_next):
    host = request.headers.get("host", "")
    origins = request.headers.getlist("origin")
    if (not re.fullmatch(r"127\.0\.0\.1(?::[1-9][0-9]{0,4})?", host)
            or len(request.headers.getlist("host")) != 1
            or (origins and origins != ["http://" + host])
            or request.headers.get("sec-fetch-site") == "cross-site"):
        response = JSONResponse({"detail": "仅允许本机同源访问"}, status_code=403)
    else:
        response = await call_next(request)
    response.headers.update({
        "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY",
        "Content-Security-Policy": "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    })
    return response


@app.get("/api/health")
def health():
    return {"ok": True, "app": "address-generator"}


@app.get("/api/options")
def opts(country: Country = "US", tax_free: bool = False):
    return {"countries": countries(), "states": options(country, tax_free)}


@app.post("/api/generate")
def gen(x: Gen):
    try:
        return {"items": [generate(**x.model_dump(exclude={"count"})) for _ in range(x.count)]}
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post("/api/geoip/lookup")
async def geo(x: Geo = Geo()):
    try:
        return await lookup(x.ip, x.proxy_url)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(502, str(exc)) from exc


@app.get("/static/app.js")
def javascript():
    return FileResponse(ROOT / "static" / "app.js", media_type="text/javascript")


@app.get("/static/styles.css")
def stylesheet():
    return FileResponse(ROOT / "static" / "style.css", media_type="text/css")


app.mount("/", StaticFiles(directory=ROOT / "static", html=True))
