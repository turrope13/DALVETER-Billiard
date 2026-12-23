import hashlib
import pathlib
import tempfile
import unittest
from public_inputs_gate import check
from test_public_receipt import CONFIGS


class PublicInputs(unittest.TestCase):
 def make(self,p):
  files={'PUBLIC_ARTIFACTS.txt':b'a:b:1 b-1.jar\n','PUBLIC_CONFIGS.txt':CONFIGS}
  for name,blob in files.items():(p/name).write_bytes(blob)
  (p/'PUBLIC_INPUTS.sha256').write_text(''.join(f'{hashlib.sha256(blob).hexdigest()}  {name}\n' for name,blob in files.items()))
 def test_exact_pins(self):
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d);self.make(p);self.assertEqual(check(p),(1,4))
 def test_missing_and_mutation(self):
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d)
   with self.assertRaises(ValueError):check(p)
   self.make(p);(p/'PUBLIC_ARTIFACTS.txt').write_text('a:b:1 b-2.jar\n')
   with self.assertRaises(ValueError):check(p)
 def test_symlink_root_refused(self):
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d);actual=p/'actual';actual.mkdir();self.make(actual);link=p/'link';link.symlink_to(actual,target_is_directory=True)
   with self.assertRaises(ValueError):check(link)
 def test_unexpected_and_symlink(self):
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d);self.make(p);f=p/'PUBLIC_ARTIFACTS.txt';other=p/'elsewhere';f.rename(other);f.symlink_to(other)
   with self.assertRaises(ValueError):check(p)


if __name__=='__main__':unittest.main(verbosity=2)
