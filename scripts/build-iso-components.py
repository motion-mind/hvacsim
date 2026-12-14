#!/usr/bin/env python3
"""Build js/iso-components.js from the vendored squirrel-cage-fan SVG library.

Reads every *.svg in assets/iso/ and emits a JS catalog (ISO_SVGS) that the
simulator inlines per schematic station. Regenerate after updating the
vendored library:

    python3 scripts/build-iso-components.py

Upstream source: https://github.com/motion-mind/squirrel-cage-fan
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "iso"
OUT = ROOT / "js" / "iso-components.js"

HEADER = """/* ============================================================
   ISO COMPONENT CATALOG — GENERATED FILE, DO NOT EDIT BY HAND
   Isometric AHU cutaway elements from the squirrel-cage-fan
   graphical library (https://github.com/motion-mind/squirrel-cage-fan),
   vendored in assets/iso/. Regenerate with:
       python3 scripts/build-iso-components.py
   ============================================================ */
"""

def js_string(text: str) -> str:
    # SVG sources contain no backticks or ${ sequences (verified); guard anyway.
    assert "`" not in text, "backtick in source"
    assert "${" not in text, "template expr in source"
    return "`" + text.strip() + "`"

def main() -> int:
    svgs = sorted(SRC.glob("*.svg"))
    if not svgs:
        print(f"no SVGs found in {SRC}", file=sys.stderr)
        return 1
    parts = [HEADER, "const ISO_SVGS = {\n"]
    for path in svgs:
        name = path.stem
        body = path.read_text(encoding="utf-8")
        # normalize line endings for stable output
        body = body.replace("\r\n", "\n")
        parts.append(f"  '{name}': {js_string(body)},\n")
    parts.append("};\n")
    OUT.write_text("".join(parts), encoding="utf-8")
    total_kb = sum(p.stat().st_size for p in svgs) / 1024
    print(f"wrote {OUT} from {len(svgs)} components ({total_kb:.0f} KB source)")
    return 0

if __name__ == "__main__":
    sys.exit(main())
