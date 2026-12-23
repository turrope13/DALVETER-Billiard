#!/usr/bin/env python3
"""Local-only, strict-schema cycle handoff. No agents, network, or repo changes."""
import argparse, json, re
from collections import Counter
from pathlib import Path, PurePosixPath

ROLES=tuple(f"R{i:02}" for i in range(1,25))
STATUSES=("VERIFIED","PARTIAL","BLOCKED","NOT_RUN","FAIL","IN_PROGRESS")
FIELDS={"role","task","base","status","finding","evidence","checks","next"}
SHA40=re.compile(r"^[0-9a-f]{40}$")
SHA64=re.compile(r"^[0-9a-f]{64}$")
TASK=re.compile(r"^[A-Z][A-Z0-9_-]{1,39}$")
PATH=re.compile(r"^(?:docs/evidence|reports)/[A-Za-z0-9][A-Za-z0-9/_-]*\.(?:json|md|txt)$")
SENSITIVE=re.compile(
 r"-----BEGIN [^\r\n]*PRIVATE KEY|\bAuthorization\s*:|\bSet-Cookie\s*:|"
 r"\b(?:ghp_|github_pat_|AKIA|sk-[A-Za-z0-9]{12})|"
 r"\b(?:api[_-]?key|password|token|secret)\s*[:=]|https?://|"
 r"(?:^|\s)(?:/home/|/tmp/|/workspace/|[A-Za-z]:\\)",re.I)
def demand(ok,reason):
 if not ok: raise ValueError(reason)
def text(value,max_length,label):
 demand(isinstance(value,str) and 0<len(value)<=max_length and all(c.isprintable() for c in value) and not SENSITIVE.search(value),f"invalid or sensitive {label}")
 return value
def normalize(rows,base):
 demand(isinstance(base,str) and SHA40.fullmatch(base),"base must be exact 40-char SHA")
 demand(isinstance(rows,list) and len(rows)<=len(ROLES),"expected at most 24 logical role receipts")
 seen=set(); result=[]
 for row in rows:
  demand(isinstance(row,dict) and set(row)==FIELDS,"unexpected fields; do not attach raw logs")
  role=row["role"]; demand(role in ROLES and role not in seen,"unknown/duplicate logical role")
  task=row["task"]; demand(isinstance(task,str) and TASK.fullmatch(task),"invalid task identifier")
  demand(row["base"]==base,"mixed source base; separate the receipt")
  status=row["status"]; demand(status in STATUSES,"unknown evidence state")
  finding=text(row["finding"],240,"finding")
  followup=text(row["next"],160,"next")
  evidence=row["evidence"]
  if evidence is not None:
   demand(isinstance(evidence,dict) and set(evidence)=={"path","sha256"},"invalid evidence schema")
   path=evidence["path"]
   demand(isinstance(path,str) and PATH.fullmatch(path) and ".." not in PurePosixPath(path).parts and "//" not in path and len(path)<=160,"invalid evidence path")
   demand(isinstance(evidence["sha256"],str) and SHA64.fullmatch(evidence["sha256"]),"invalid evidence sha")
   evidence={"path":path,"sha256":evidence["sha256"]}
  demand(status!="VERIFIED" or evidence is not None,"VERIFIED requires reviewable evidence location/hash")
  checks=row["checks"]
  if checks is not None:
   demand(isinstance(checks,dict) and set(checks)=={"pass","fail","skip"},"invalid check counts")
   demand(all(type(n) is int and 0<=n<=100000 for n in checks.values()),"invalid check count")
   demand(status!="VERIFIED" or checks["fail"]==0,"VERIFIED implementation receipt has failing checks; use FAIL state")
   checks={k:checks[k] for k in ("pass","fail","skip")}
  result.append({"role":role,"task":task,"base":base,"status":status,"finding":finding,"evidence":evidence,"checks":checks,"next":followup})
  seen.add(role)
 return sorted(result,key=lambda r:r["role"])

def overview(rows,base):
 """A coordinator inventory, not authoritative aggregate test counts."""
 have={r["role"] for r in rows}
 counts=Counter(r["status"] for r in rows)
 return {"source_base":base,"received_roles":len(have),"logical_roles":len(ROLES),
         "missing_roles":[r for r in ROLES if r not in have],
         "status_counts":{s:counts[s] for s in STATUSES},
         "blocked_roles":[r["role"] for r in rows if r["status"] in ("BLOCKED","FAIL")],
         "role_tasks":[[r["role"],r["task"],r["status"]] for r in rows],
         "claims_verified_here":False,
         "note":"Receipt fields are agent claims until the coordinator verifies evidence; no sums across roles."}

def role_line(row):
 return "ROLE_"+row["role"]+" "+json.dumps(row,ensure_ascii=False,separators=(",",":"),sort_keys=True)
def render_cards(rows):
 return "\n".join(role_line(r) for r in rows)+("\n" if rows else "")

def main():
 p=argparse.ArgumentParser(description=__doc__)
 p.add_argument("--base",required=True)
 p.add_argument("--cards",type=Path,required=True,help="caller-redacted JSON array, not arbitrary logs")
 p.add_argument("--output",type=Path,required=True,help="new local handoff directory")
 a=p.parse_args()
 demand(a.cards.is_file() and a.cards.stat().st_size<=65536,"expected a bounded receipt file")
 rows=normalize(json.loads(a.cards.read_text(encoding="utf-8")),a.base)
 a.output.mkdir(exist_ok=False)
 (a.output/"overview.json").write_text(json.dumps(overview(rows,a.base),ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
 (a.output/"cards.log").write_text(render_cards(rows),encoding="utf-8")
 print(json.dumps({"role_count":len(rows),"overview_bytes":(a.output/"overview.json").stat().st_size,"cards_bytes":(a.output/"cards.log").stat().st_size},sort_keys=True))
if __name__=="__main__":main()
