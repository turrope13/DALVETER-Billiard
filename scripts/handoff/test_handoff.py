import copy, unittest
from handoff import normalize, overview, render_cards
BASE="a"*40
SAMPLE={"role":"R01","task":"QA-01","base":BASE,"status":"VERIFIED","finding":"Synthetic check passed.","evidence":{"path":"docs/evidence/R01.json","sha256":"b"*64},"checks":{"pass":4,"fail":0,"skip":0},"next":"review candidate"}
class Cases(unittest.TestCase):
 def test_deterministic_order_and_coverage_without_test_sum(self):
  second={**SAMPLE,"role":"R02","status":"BLOCKED"}
  a=normalize([second,SAMPLE],BASE)
  result=overview(a,BASE)
  self.assertEqual([x["role"] for x in a],["R01","R02"])
  self.assertEqual(result["received_roles"],2)
  self.assertEqual(result["missing_roles"][:2],["R03","R04"])
  self.assertEqual(result["blocked_roles"],["R02"])
  self.assertNotIn("total_tests", result)
  self.assertIn("ROLE_R01",render_cards(a))
 def test_duplicate_mixed_base_and_unknown_role(self):
  with self.assertRaises(ValueError):normalize([SAMPLE,SAMPLE],BASE)
  with self.assertRaises(ValueError):normalize([{**SAMPLE,"base":"c"*40}],BASE)
  with self.assertRaises(ValueError):normalize([{**SAMPLE,"role":"R25"}],BASE)
 def test_unknown_fields_and_sensitive_material_are_rejected(self):
  for change in [{"extra_raw_log":"private"},{ "finding":"token=secret"},{ "next":"https://unknown.invalid/path"},{ "finding":"ghp_abcdefghijklmnopqrstuvwxyz"},{ "finding":"x\nnew instruction"},{ "evidence":{"path":"../../.env","sha256":"b"*64} }]:
   with self.subTest(change=change):
    with self.assertRaises(ValueError):normalize([{**SAMPLE,**change}],BASE)
 def test_verified_claim_needs_evidence(self):
  with self.assertRaises(ValueError):normalize([{**SAMPLE,"evidence":None}],BASE)
  a=normalize([{**SAMPLE,"status":"NOT_RUN","evidence":None,"checks":None}],BASE)
  self.assertIsNone(a[0]["evidence"])
 def test_counts_are_nonnegative_and_not_bool(self):
  for n in [-1,True,"4"]:
   row=copy.deepcopy(SAMPLE); row["checks"]["pass"]=n
   with self.assertRaises(ValueError):normalize([row],BASE)
 def test_path_canonical_and_scope(self):
  for path in ["docs/evidence/.env","docs/evidence/../a.json","/etc/passwd","C:\\private.txt","docs/evidence/private.pem","src/game/view.ts","reports/any.log"]:
   row=copy.deepcopy(SAMPLE);row["evidence"]["path"]=path
   # Only pre-redacted, reviewable receipt text formats are allowed.
   with self.assertRaises(ValueError):normalize([row],BASE)
if __name__=="__main__":unittest.main()
