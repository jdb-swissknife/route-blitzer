#!/usr/bin/env python3
"""Synthetic unit fixtures only; these are NOT release acceptance receipts."""
import hashlib, importlib.util, json, pathlib, tempfile, unittest
spec = importlib.util.spec_from_file_location('gate', pathlib.Path(__file__).with_name('name_fill_release_gate.py'))
assert spec is not None and spec.loader is not None
gate = importlib.util.module_from_spec(spec); spec.loader.exec_module(gate)

class ReleaseGateTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.root = pathlib.Path(self.temp.name)
        self.api = 'artifacts/api-server/dist/pilot-index.mjs'
        self.ui = 'artifacts/sales-outreach/dist/public/assets/fixture.js'
        self.put(self.api, 'ownerNameReviewAllowed ownerPersonOptions')
        self.put(self.ui, 'Fill contact name I spoke with Review recorded name Use reviewed name Name confirmed at the door')
        self.manifest = {'commit':'synthetic-fixture-commit', 'fieldBuildId':'synthetic-fixture-build', 'manualOwnerNameReview':{'explicitAtDoorReviewedSplit':True}, 'separateOwnerLines':{'legacyCacheReinterpreted':True}, 'files':{self.api:self.digest(self.api),self.ui:self.digest(self.ui)}}
        receipts = {}
        for suite in gate.REQUIRED_SUITES:
            name = 'evidence/'+suite+'.json'; receipts[suite] = name
            self.put(name, json.dumps({'status':'PASS','buildId':'synthetic-fixture-build','errors':[],'checks':['synthetic unit-test fixture']}))
            self.manifest['files'][name] = self.digest(name)
        self.manifest['nameFillContract'] = {'version':1,'commit':self.manifest['commit'],'buildId':self.manifest['fieldBuildId'],'ancestorsVerified':gate.REQUIRED_ANCESTORS,'artifactSha256':{self.api:self.digest(self.api),self.ui:self.digest(self.ui)},'receipts':receipts}
    def tearDown(self): self.temp.cleanup()
    def put(self,name,text):
        p=self.root/name; p.parent.mkdir(parents=True,exist_ok=True); p.write_text(text)
    def digest(self,name): return hashlib.sha256((self.root/name).read_bytes()).hexdigest()
    def run_gate(self):
        self.put('RELEASE-MANIFEST.json',json.dumps(self.manifest)); return gate.validate_release(self.root)
    def test_accept_exact_receipts(self): self.assertEqual(self.run_gate()['status'],'PASS')
    def test_reject_missing_contract(self):
        del self.manifest['nameFillContract']
        with self.assertRaises(KeyError): self.run_gate()
    def test_reject_lost_review(self):
        self.put(self.ui,'Fill contact name I spoke with Name confirmed at the door')
        with self.assertRaises(AssertionError): self.run_gate()
    def test_reject_wrong_build(self):
        name=self.manifest['nameFillContract']['receipts']['review']
        self.put(name,json.dumps({'status':'PASS','buildId':'old-build','errors':[],'checks':['fixture']})); self.manifest['files'][name]=self.digest(name)
        with self.assertRaises(AssertionError): self.run_gate()
    def test_reject_failed_suite(self):
        name=self.manifest['nameFillContract']['receipts']['review']
        self.put(name,json.dumps({'status':'FAIL','buildId':'synthetic-fixture-build','errors':[],'checks':['fixture']})); self.manifest['files'][name]=self.digest(name)
        with self.assertRaises(AssertionError): self.run_gate()
    def test_reject_tested_byte_drift(self):
        self.put(self.ui,(self.root/self.ui).read_text()+' changed'); self.manifest['files'][self.ui]=self.digest(self.ui)
        with self.assertRaises(AssertionError): self.run_gate()
    def test_reject_missing_person_suite(self):
        del self.manifest['nameFillContract']['receipts']['owner-juan']
        with self.assertRaises(AssertionError): self.run_gate()
    def test_allow_only_pinned_rollback_without_receipts(self):
        self.manifest['commit']=gate.ROLLBACK_COMMIT; del self.manifest['nameFillContract']
        self.assertEqual(self.run_gate()['mode'],'pinned-previous-release-rollback')
    def test_pinned_rollback_cannot_drop_feature(self):
        self.manifest['commit']=gate.ROLLBACK_COMMIT; self.put(self.api,'missing functions')
        with self.assertRaises(AssertionError): self.run_gate()

if __name__ == '__main__': unittest.main()
