#!/usr/bin/env python3
"""Build/check the two pinned SIL OFL web fonts; never fetches the network."""
from __future__ import annotations

import argparse
import hashlib
import io
import json
from pathlib import Path
import fontTools
import brotli
from fontTools.ttLib import TTFont
from fontTools.subset import Options, Subsetter

COMMIT = "ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9"
PINS = {
    "manrope": {
        "family": "Manrope",
        "version": "4.505",
        "axis": [200, 800],
        "upstream_path": "ofl/manrope/Manrope[wght].ttf",
        "upstream_commit": "6f81ebecdf65e4463b798cc07b16a4f8d5216917",
        "input_sha256": "3ae11c49db0455a3cc33e37d380f20fdb8c7f8b41dc07625c177e3d87a9d6ae6",
        "input_bytes": 164700,
        "license_path": "ofl/manrope/OFL.txt",
        "license_sha256": "58172e0c0fac2cda8a37b348164bb55e44b0e69051e557e92b1d3f6910141f7b",
        "output_sha256": "3d33dfceaafac9925eb110547fd9dcbc293a238b926d0ced4eb826441cefe4e8",
        "output_bytes": 40404,
        "expected_cmap_count": 457,
        "output": "src/assets/fonts/manrope-variable.woff2",
        "license": "public/licenses/Manrope-OFL.txt",
    },
    "cormorant-garamond": {
        "family": "Cormorant Garamond",
        "version": "4.001",
        "axis": [300, 700],
        "upstream_path": "ofl/cormorantgaramond/CormorantGaramond[wght].ttf",
        "upstream_commit": "6d210fd3550b7358ca62d6ba3e354ec1ec940813",
        "input_sha256": "b20b7d9626dd956b2c5e558692ad328b1f19e3275e2782db4fa07670d83f35e0",
        "input_bytes": 1195560,
        "license_path": "ofl/cormorantgaramond/OFL.txt",
        "license_sha256": "60700d351cac4650c51f3f9db318d2a420f8b45052dba2715eb5fec41f0f6956",
        "output_sha256": "0880d17c7cc48dec0a3a0a00a37086e0fea66233bbd3a68b488de44d5b04255a",
        "output_bytes": 134384,
        "expected_cmap_count": 699,
        "output": "src/assets/fonts/cormorant-garamond-variable.woff2",
        "license": "public/licenses/CormorantGaramond-OFL.txt",
    },
}
RANGES = [(0x20,0x24f),(0x400,0x52f),(0x2000,0x206f),(0x20a0,0x20cf),(0x2190,0x21ff)]
EXTRA = {0x2116,0x2212,0x25cf,0x2713}
NEEDED = set().union(*(range(a,b+1) for a,b in RANGES), EXTRA)
RUSSIAN = set(range(0x410,0x450)) | {0x401,0x451}
UI = set(range(0x20,0x7f)) | RUSSIAN | {ord(c) for c in "«·»—←→−№"}

def sha(data):
    return hashlib.sha256(data).hexdigest()

def validate(condition, message):
    if not condition:
        raise ValueError(message)

def checked(data, digest, size, label):
    validate(len(data)==size and sha(data)==digest, f"{label}: pinned length/hash mismatch")
    return data

def verify_family(p, font_bytes, license_bytes):
    checked(font_bytes, p["output_sha256"], p["output_bytes"], p["output"])
    checked(license_bytes, p["license_sha256"], 4387, p["license"])
    font=TTFont(io.BytesIO(font_bytes),recalcTimestamp=False)
    validate(font.flavor=="woff2", "expected WOFF2")
    validate(font["name"].getDebugName(5)=="Version "+p["version"], "font version mismatch")
    validate("SIL Open Font License, Version 1.1" in font["name"].getDebugName(13), "embedded license missing")
    validate(b"SIL OPEN FONT LICENSE Version 1.1" in license_bytes, "OFL license missing")
    axes=[(a.axisTag,a.minValue,a.maxValue) for a in font["fvar"].axes]
    validate(axes==[("wght",*p["axis"])], "unexpected weight axis")
    cmap=set(font.getBestCmap())
    missing=UI-cmap
    validate(not missing, "missing required glyphs: "+str(sorted(missing)))
    validate(len(cmap)==p["expected_cmap_count"], "cmap count mismatch")
    return {
        "font_bytes":len(font_bytes),
        "font_sha256":sha(font_bytes),
        "license_bytes":len(license_bytes),
        "license_sha256":sha(license_bytes),
        "cmap_entries":len(cmap),
        "required_ui_glyphs":len(UI),
        "required_ui_glyphs_missing":[],
        "russian_glyphs":len(RUSSIAN),
        "optional_requested_check_mark_present":0x2713 in cmap,
        "weight_axis":list(p["axis"]),
    }

def build(p, raw):
    checked(raw,p["input_sha256"],p["input_bytes"],p["upstream_path"])
    f=TTFont(io.BytesIO(raw),recalcTimestamp=False)
    o=Options()
    o.name_IDs=["*"]
    o.name_legacy=True
    o.name_languages=["*"]
    o.layout_features=["*"]
    subset=Subsetter(options=o)
    subset.populate(unicodes=NEEDED)
    subset.subset(f)
    f.flavor="woff2"
    output=io.BytesIO()
    f.save(output)
    return output.getvalue()

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root",type=Path,required=True,help="candidate/source tree root")
    parser.add_argument("--input-dir",type=Path,help="directory with manrope.ttf, manrope.OFL.txt, cormorant-garamond.ttf, cormorant-garamond.OFL.txt; omit to verify only")
    args=parser.parse_args()
    validate(fontTools.version=="4.57.0" and brotli.__version__=="1.1.0", "use pinned FontTools 4.57.0 and Brotli 1.1.0")
    result={"google_fonts_commit":COMMIT,"toolchain":{"fonttools":fontTools.version,"brotli":brotli.__version__},
            "license":"SIL-OFL-1.1","modification":"Unicode subset, variable normal weights preserved, conversion from TTF to WOFF2; all name data and layout features retained where supported",
            "subset_ranges":[[f"U+{a:04X}",f"U+{b:04X}"] for a,b in RANGES],
            "subset_additional_codepoints":[f"U+{cp:04X}" for cp in sorted(EXTRA)],
            "families":{}}
    pending=[]
    for name,p in PINS.items():
        if args.input_dir:
            raw=(args.input_dir/(name+".ttf")).read_bytes()
            license_bytes=checked((args.input_dir/(name+".OFL.txt")).read_bytes(),p["license_sha256"],4387,p["license"])
            font_bytes=build(p,raw)
        else:
            font_bytes=(args.root/p["output"]).read_bytes()
            license_bytes=(args.root/p["license"]).read_bytes()
        checks=verify_family(p,font_bytes,license_bytes)
        result["families"][name]={**p,**checks,"source_url":f"https://github.com/google/fonts/blob/{COMMIT}/{p['upstream_path'].replace('[','%5B').replace(']','%5D')}",
                                  "license_url":f"https://github.com/google/fonts/blob/{COMMIT}/{p['license_path']}"}
        if args.input_dir:
            pending.extend([(p["output"],font_bytes),(p["license"],license_bytes)])
    if args.input_dir:
        # Keep candidate untouched if a raw input or any output hash failed.
        for path,data in pending:
            dest=args.root/path
            dest.parent.mkdir(parents=True,exist_ok=True)
            dest.write_bytes(data)
        provenance=args.root/"docs/fonts/FONT_PROVENANCE.json"
        provenance.parent.mkdir(parents=True,exist_ok=True)
        provenance.write_text(json.dumps(result,ensure_ascii=False,indent=2,sort_keys=True)+"\n",encoding="utf-8")
    print(json.dumps(result,ensure_ascii=False,sort_keys=True))
    return 0

if __name__=="__main__":
    raise SystemExit(main())
