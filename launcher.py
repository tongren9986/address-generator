import ctypes
import os
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

import httpx
import uvicorn

EDGE = Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")


def notify(message):
    if sys.stdout is None:
        ctypes.windll.user32.MessageBoxW(None, message, "Address Generator", 0x30)
    else:
        print(message)


def healthy(url):
    try:
        r = httpx.get(url + "/api/health", timeout=.5, trust_env=False)
        return r.status_code == 200 and r.json() == {"ok": True, "app": "address-generator"}
    except (httpx.HTTPError, ValueError):
        return False


def open_window(url):
    if EDGE.is_file():
        subprocess.Popen([str(EDGE), "--app=" + url])
    else:
        webbrowser.open(url)


def open_when_ready(url):
    for _ in range(50):
        if healthy(url):
            open_window(url)
            return
        time.sleep(.1)
    notify(f"窗口未能自动打开，请手动访问 {url}")


def main(no_browser=False):
    try:
        port = int(os.getenv("ADDRESS_GENERATOR_PORT", "18421"))
        if not 1 <= port <= 65535:
            raise ValueError
    except ValueError:
        notify("ADDRESS_GENERATOR_PORT 必须为 1 至 65535 的整数。")
        return 2
    url = f"http://127.0.0.1:{port}"
    if healthy(url):
        if not no_browser:
            open_window(url)
        return 0
    with socket.socket() as sock:
        try:
            sock.bind(("127.0.0.1", port))
        except OSError:
            if healthy(url):
                if not no_browser:
                    open_window(url)
                return 0
            notify(f"端口 {port} 已被其他程序占用或不可用，请修改 ADDRESS_GENERATOR_PORT 后重试。")
            return 2
        from app import app

        log_config = None if sys.stderr is None or sys.stdout is None else uvicorn.config.LOGGING_CONFIG
        config = uvicorn.Config(app, host="127.0.0.1", port=port, proxy_headers=False, log_config=log_config)
        if not no_browser:
            threading.Thread(target=open_when_ready, args=(url,), daemon=True).start()
        uvicorn.Server(config).run(sockets=[sock])
    return 0


if __name__ == "__main__":
    raise SystemExit(main(no_browser="--no-browser" in sys.argv[1:]))
