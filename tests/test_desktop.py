import runpy
import socket
import sys
from pathlib import Path
from unittest.mock import Mock

import pytest

import launcher
from app import ROOT


def test_frozen_static(monkeypatch, tmp_path):
    (tmp_path / "static").mkdir()
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(sys, "_MEIPASS", str(tmp_path), raising=False)
    frozen = runpy.run_path(str(ROOT / "app.py"))
    assert Path(frozen["app"].routes[-1].app.directory) == tmp_path / "static"


@pytest.mark.parametrize("busy", [False, True])
def test_windowed_error(monkeypatch, busy):
    dialog = Mock()
    monkeypatch.setattr(launcher.ctypes, "windll", dialog, raising=False)
    monkeypatch.setattr(launcher, "healthy", lambda url: False)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        sock.listen()
        port = str(sock.getsockname()[1]) if busy else "65536"
        monkeypatch.setenv("ADDRESS_GENERATOR_PORT", port)
        monkeypatch.setattr(sys, "stdout", None)
        monkeypatch.setattr(sys, "stderr", None)
        assert launcher.main() == 2
    box = dialog.user32.MessageBoxW
    box.assert_called_once()
    assert ("占用" if busy else "整数") in box.call_args.args[1]


def test_windowed_server(monkeypatch):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        monkeypatch.setenv("ADDRESS_GENERATOR_PORT", str(sock.getsockname()[1]))
    server = Mock()
    config = Mock()
    monkeypatch.setattr(launcher, "healthy", lambda url: False)
    monkeypatch.setattr(launcher.uvicorn, "Server", server)
    monkeypatch.setattr(launcher.uvicorn, "Config", config)
    monkeypatch.setattr(sys, "stdout", None)
    monkeypatch.setattr(sys, "stderr", None)
    assert launcher.main(no_browser=True) == 0
    assert config.call_args.kwargs["log_config"] is None
    server.return_value.run.assert_called_once()


def test_duplicate_edge(monkeypatch):
    popen = Mock()
    monkeypatch.setenv("ADDRESS_GENERATOR_PORT", "18421")
    monkeypatch.setattr(launcher, "healthy", lambda url: True)
    monkeypatch.setattr(launcher, "EDGE", Path(__file__))
    monkeypatch.setattr(launcher.subprocess, "Popen", popen)
    assert launcher.main(no_browser=True) == 0
    popen.assert_not_called()
    assert launcher.main() == 0
    popen.assert_called_once_with([str(launcher.EDGE), "--app=http://127.0.0.1:18421"])
