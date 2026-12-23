"""Read-only validation of explicit independently reviewed public identity lists."""
import pathlib
import re
import sys
from review_deps_gate import read_regular, require, sha
from emit_public_dependency_receipt import COORD, FILENAME, CONFIG


def check(root):
    require(root.is_dir() and not root.is_symlink(),'public allowlist root must be a regular directory')
    receipt=read_regular(root,'PUBLIC_INPUTS.sha256')
    pins={}
    for line in receipt.decode().splitlines():
        m=re.fullmatch(r'([a-f0-9]{64})  (\S+)',line)
        require(m and m[2] not in pins,'bad public input pin')
        pins[m[2]]=m[1]
    require(set(pins)=={'PUBLIC_ARTIFACTS.txt','PUBLIC_CONFIGS.txt'},'bad public input set')
    files={p:read_regular(root,p) for p in pins}
    require(all(sha(files[p])==v for p,v in pins.items()),'public inputs altered')
    arts=files['PUBLIC_ARTIFACTS.txt'].decode().splitlines()
    configs=files['PUBLIC_CONFIGS.txt'].decode().splitlines()
    require(bool(arts) and bool(configs) and len(arts)==len(set(arts)) and len(configs)==len(set(configs)),'empty/duplicate allowed identity')
    for line in arts:
        tokens=line.split(' ')
        require(len(tokens)==2 and COORD.fullmatch(tokens[0]) and FILENAME.fullmatch(tokens[1]),'bad public artifact identity')
    require(all(CONFIG.fullmatch(cfg) for cfg in configs),'bad configuration identity')
    return len(arts),len(configs)


if __name__=='__main__':
    try:
        if len(sys.argv)!=2:raise ValueError()
        check(pathlib.Path(sys.argv[1]))
    except Exception:
        raise SystemExit('BLOCKED_PUBLIC_INPUTS_REQUIRE_INDEPENDENT_EXACT_REVIEW')
    print('PUBLIC_INPUT_SHAPE_AND_DIGESTS_PASS_NOT_TRUST_APPROVAL')
