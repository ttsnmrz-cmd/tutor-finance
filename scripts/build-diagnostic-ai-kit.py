#!/usr/bin/env python3
"""Build the isolated diagnostic AI download assets from the validated guide."""
import argparse
import json
import re
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--output", type=Path, default=root / "ai" / "diagnostics")
out = parser.parse_args().output
out.mkdir(parents=True, exist_ok=True)
guide = (root / "docs" / "diagnostic-ai-guide.md").read_text(encoding="utf-8")
example = json.loads(re.search(r"\x60\x60\x60json\n([\s\S]*?)\n\x60\x60\x60", guide).group(1))
assert example["schema"] == "profiprofit-diagnostic"
schema = (root / "docs" / "profiprofit-diagnostic-v1.schema.json").read_text(encoding="utf-8")
(out / "diagnostic-ai-guide.md").write_text(guide, encoding="utf-8")
with ZipFile(out / "profiprofit-diagnostic-ai-kit.zip", "w", ZIP_DEFLATED) as kit:
    kit.writestr("diagnostic-ai-guide.md", guide)
    kit.writestr("profiprofit-diagnostic-v1.schema.json", schema)
    kit.writestr("diagnostic-example.json", json.dumps(example, ensure_ascii=False, indent=2)+"\n")
