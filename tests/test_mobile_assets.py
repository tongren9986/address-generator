import json
import subprocess
import sys

from datasets import DATA
from scripts.sync_mobile_assets import ROOT, TARGET


def test_mobile_catalog():
    subprocess.run([sys.executable, str(ROOT / "scripts/sync_mobile_assets.py"), "--check"], check=True)
    data = json.loads(TARGET.read_text(encoding="utf-8").split("export default ", 1)[1])
    assert data == json.loads(json.dumps(DATA))
    assert {c: len(v["states"]) for c, v in data.items()} == {"US": 51, "JP": 47, "CA": 13, "AU": 8}
