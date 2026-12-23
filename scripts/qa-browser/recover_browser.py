#!/usr/bin/env python3
"""Verify Debian snapshot metadata and extract pinned Chromium without installation."""
import argparse
import hashlib
import json
import lzma
from pathlib import Path
import platform
import subprocess
import tempfile

PIN = Path(__file__).with_name("browser-pin.json")
KEYRING = Path("/usr/share/keyrings/debian-archive-keyring.pgp")


def sha256(path):
    h = hashlib.sha256()
    with Path(path).open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def verify_blob(path, spec):
    path = Path(path)
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"Missing/nonregular pinned artifact: {path.name}")
    if path.stat().st_size != spec["bytes"] or sha256(path) != spec["sha256"]:
        raise ValueError(f"Size or SHA-256 mismatch: {path.name}")


def verify_package_records(index, expected):
    indexed = {}
    with lzma.open(index, "rt", encoding="utf-8") as stream:
        record = {}
        for line in stream:
            if line == "\n":
                key = (record.get("Package"), record.get("Version"), record.get("Architecture"))
                if key[0] in {entry["package"] for entry in expected}:
                    indexed[key] = record
                record = {}
            elif not line.startswith(" ") and ": " in line:
                key, value = line.rstrip("\n").split(": ", 1)
                record[key] = value
        if record:
            key = (record.get("Package"), record.get("Version"), record.get("Architecture"))
            indexed[key] = record
    for spec in expected:
        key = (spec["package"], spec["version"], spec["architecture"])
        row = indexed.get(key, {})
        if (row.get("Filename"), row.get("Size"), row.get("SHA256")) != (
            spec["path"], str(spec["bytes"]), spec["sha256"]
        ):
            raise ValueError(f"Signed package metadata mismatch: {spec['package']}")


def verify_runtime(root, expected):
    root = Path(root)
    if root.is_symlink() or not root.is_dir():
        raise ValueError("Missing or symlinked browser runtime")
    files = set()
    for path in root.rglob("*"):
        if path.is_symlink() or not (path.is_dir() or path.is_file()):
            raise ValueError(f"Unexpected runtime entry: {path.name}")
        if path.is_file():
            files.add(path.relative_to(root).as_posix())
    if files != set(expected):
        raise ValueError("Unexpected or missing browser runtime files")
    for name, spec in expected.items():
        verify_blob(root / name, spec)


def get_verified(cache, spec, snapshot, offline):
    target = cache / spec["filename"]
    if target.exists() or target.is_symlink():
        verify_blob(target, spec)
        return target
    if offline:
        raise ValueError(f"Offline cache miss: {target.name}")
    with tempfile.TemporaryDirectory(dir=cache) as tmp:
        download = Path(tmp) / "download"
        url = snapshot + spec["path"]
        subprocess.run(["curl","--fail","--silent","--show-error","--location",
                        "--proto","=https","--proto-redir","=https","--max-time","240",
                        "--output",str(download),url], check=True)
        verify_blob(download, spec)
        if target.exists():
            raise ValueError("Concurrent writer to browser cache")
        download.rename(target)
    return target


def check_release_index(release, index):
    in_sha = False
    expected = (index["sha256"], str(index["bytes"]), index["release_path"])
    for line in release.read_text().splitlines():
        if line == "SHA256:":
            in_sha = True
        elif in_sha and not line.startswith(" "):
            in_sha = False
        elif in_sha and tuple(line.split()) == expected:
            return
    raise ValueError("Signed release lacks exact index digest")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache",required=True,type=Path,help="Directory for verified Debian package downloads")
    parser.add_argument("--output",required=True,type=Path,help="New directory for extracted browser and receipt")
    parser.add_argument("--offline",action="store_true",help="Require all pinned downloads to exist")
    parser.add_argument("--keyring",type=Path,default=KEYRING,help="Installed trusted Debian archive keyring")
    args = parser.parse_args()
    pin = json.loads(PIN.read_text())
    if platform.system()!="Linux" or platform.machine() not in ("x86_64","amd64"):
        raise ValueError("This pin is Linux x86_64 only")
    if args.output.exists() or args.output.is_symlink():
        raise ValueError("Output must be a new directory")
    args.cache.mkdir(parents=True,exist_ok=True)
    release = get_verified(args.cache,pin["release"],pin["snapshot"],args.offline)
    with tempfile.TemporaryDirectory(dir=args.cache) as tmp:
        authenticated = Path(tmp)/"Release"
        result = subprocess.run(["sqv","--keyring",str(args.keyring),"--cleartext",
                    "--output",str(authenticated),str(release)],check=True,text=True,capture_output=True)
        signers = result.stdout.split()
        if not set(pin["signers"]).issubset(set(signers)):
            raise ValueError("Unexpected Debian signature fingerprints")
        verify_blob(authenticated,pin["verified_release"])
        check_release_index(authenticated,pin["index"])
    index = get_verified(args.cache,pin["index"],pin["snapshot"],args.offline)
    verify_package_records(index,pin["packages"])
    packages = [get_verified(args.cache,p,pin["snapshot"],args.offline) for p in pin["packages"]]
    args.output.mkdir(parents=True)
    for deb in packages:
        subprocess.run(["dpkg-deb","-x",str(deb),str(args.output)],check=True)
    root = args.output/"usr/lib/chromium"
    verify_runtime(root,pin["runtime"])
    binary = root/"chromium-headless-shell"
    linkage = subprocess.run(["ldd",str(binary)],check=True,text=True,capture_output=True).stdout
    if "not found" in linkage:
        raise ValueError("Missing runtime libraries")
    version = subprocess.run([str(binary),"--version"],check=True,text=True,capture_output=True).stdout.strip()
    if version != f"Chromium {pin['browser_version']}":
        raise ValueError("Unexpected Chromium version")
    receipt = {"status":"PASS","snapshot":pin["snapshot"],"architecture":pin["architecture"],
               "browser":version,"signers":signers,"release_sha256":pin["release"]["sha256"],
               "index_sha256":pin["index"]["sha256"],
               "packages":[{k:p[k] for k in ("package","version","architecture","bytes","sha256")} for p in pin["packages"]],
               "runtime_sha256_entries":len(pin["runtime"]),"binary_sha256":pin["runtime"]["chromium-headless-shell"]["sha256"]}
    (args.output/"browser-recovery-receipt.json").write_text(json.dumps(receipt,indent=2)+"\n")
    print(json.dumps(receipt,indent=2))


if __name__=="__main__":
    main()
