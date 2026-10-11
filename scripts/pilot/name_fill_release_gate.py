#!/usr/bin/env python3
"""Georgia-only admission gate, called BEFORE the immutable release symlink changes.
The one pinned previous release is admitted for safe code-only rollback. Forward
releases require exact-build browser receipts; manifest flags alone are not proof.
"""
import hashlib
import json
import pathlib

ROLLBACK_COMMIT = '2e2561b376f958eed399d9006e22c5b39a99e2c8'
REQUIRED_SUITES = {'review', 'owner-yong', 'owner-juan', 'photos', 'cleanup'}
REQUIRED_ANCESTORS = ['130af24', '099851f', '42d162b']

def validate_release(target):
    target = pathlib.Path(target)
    manifest = json.loads((target / 'RELEASE-MANIFEST.json').read_text())
    backend_path = 'artifacts/api-server/dist/pilot-index.mjs'
    backend = (target / backend_path).read_text()
    frontend_paths = sorted(p for p in manifest['files'] if p.startswith('artifacts/sales-outreach/dist/public/') and p.endswith('.js'))
    frontend = '\n'.join((target / p).read_text() for p in frontend_paths)
    for marker in ['ownerNameReviewAllowed', 'ownerPersonOptions']:
        assert marker in backend, 'Missing backend name-filling capability: ' + marker
    for marker in ['I spoke with ', 'Review recorded name', 'Use reviewed name', 'Name confirmed at the door']:
        assert marker in frontend, 'Missing frontend name-filling capability: ' + marker
    for key, flag in [('manualOwnerNameReview', 'explicitAtDoorReviewedSplit'), ('separateOwnerLines', 'legacyCacheReinterpreted')]:
        assert manifest.get(key, {}).get(flag) is True, 'Missing preserved name feature: ' + key
    if manifest['commit'] == ROLLBACK_COMMIT:
        return {'status': 'PASS', 'mode': 'pinned-previous-release-rollback'}
    assert 'Fill contact name' in frontend, 'Missing always-visible name-filling section'
    contract = manifest['nameFillContract']
    assert contract['version'] == 1 and contract['commit'] == manifest['commit']
    assert contract['buildId'] == manifest['fieldBuildId']
    assert contract['ancestorsVerified'] == REQUIRED_ANCESTORS
    covered = {backend_path, *frontend_paths}
    assert covered <= set(contract['artifactSha256']), 'Receipts must bind both API and frontend'
    for name, digest in contract['artifactSha256'].items():
        p = target / name
        assert p.resolve().is_relative_to(target.resolve()) and not p.is_symlink()
        assert hashlib.sha256(p.read_bytes()).hexdigest() == digest == manifest['files'][name], 'Tested artifact drift: ' + name
    assert set(contract['receipts']) == REQUIRED_SUITES
    for suite, name in contract['receipts'].items():
        p = target / name
        assert p.resolve().is_relative_to(target.resolve()) and not p.is_symlink()
        assert hashlib.sha256(p.read_bytes()).hexdigest() == manifest['files'][name]
        proof = json.loads(p.read_text())
        assert proof['status'] == 'PASS' and not proof['errors'] and proof['checks'], 'Failed browser suite: ' + suite
        assert proof['buildId'] == manifest['fieldBuildId'], 'Wrong tested build: ' + suite
    return {'status': 'PASS', 'mode': 'exact-build-name-fill-contract'}

if __name__ == '__main__':
    import sys
    print(json.dumps(validate_release(sys.argv[1])))
