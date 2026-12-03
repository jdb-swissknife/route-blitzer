import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import ts from 'typescript';

// Explicit revision mode exercises an existing tree in memory; never checks it out.
const revision = process.argv.find(arg => arg.startsWith('--revision='))?.slice('--revision='.length);
const directory = 'artifacts/sales-outreach/src/components/';
function source(name) {
  const path = `${directory}${name}.tsx`;
  return revision ? execFileSync('git', ['show', `${revision}:${path}`], { encoding: 'utf8' }) : readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
}
function parse(name) {
  const file = ts.createSourceFile(`${name}.tsx`, source(name), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.equal(file.parseDiagnostics.length, 0, `${name} must parse without merge markers`);
  return file;
}
function nodes(root, predicate) {
  const found = [];
  function visit(node) { if (predicate(node)) found.push(node); ts.forEachChild(node, visit); }
  visit(root);
  return found;
}
const file = parse('visit-form');
const form = nodes(file, n => ts.isFunctionDeclaration(n) && n.name?.text === 'VisitLogForm')[0];
assert.ok(form, 'real VisitLogForm export exists');
function declaration(name, root = form) {
  return nodes(root, n => ts.isVariableDeclaration(n) && n.name.getText(file) === name)[0];
}
function jsx(root, tag) {
  return nodes(root, n => (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && n.tagName.getText() === tag);
}
function attribute(node, name) {
  return node.attributes.properties.find(p => ts.isJsxAttribute(p) && p.name.text === name)?.initializer;
}
function expression(node, name) { return attribute(node, name)?.expression?.getText(); }
function hasGuard(node, guard) {
  function containsConjunct(expression) {
    if (expression.getText() === guard) return true;
    return ts.isBinaryExpression(expression) && expression.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
      (containsConjunct(expression.left) || containsConjunct(expression.right));
  }
  for (let ancestor = node.parent; ancestor && ancestor !== form; ancestor = ancestor.parent) {
    if (ts.isBinaryExpression(ancestor) && ancestor.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && containsConjunct(ancestor.left)) return true;
  }
  return false;
}
function runExpression(node, bindings) {
  const js = ts.transpileModule(`globalThis.result = (${node.getText(file)});`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
  const context = vm.createContext({ ...bindings });
  vm.runInContext(js, context);
  return context.result;
}

// This contract is intentionally one preservation slice: the compact field/pilot UI.
test('Field and pilot use the compact form with exactly four wired topic checkboxes', () => {
  const simple = declaration('simpleVisit');
  assert.ok(simple, 'compact field/pilot predicate must survive main merge');
  for (const [fieldCapture, pilotMode, expected] of [[true, false, true], [false, true, true], [false, false, false]]) {
    assert.equal(runExpression(simple.initializer, { fieldCapture, session: { pilotMode } }), expected);
  }
  const topics = jsx(form, 'fieldset').find(n => attribute(n, 'aria-label')?.text === 'Products discussed');
  assert.ok(topics, 'compact topic fieldset mounted');
  assert.ok(hasGuard(topics, 'simpleVisit'));
  const group = topics.parent;
  const codes = nodes(group, ts.isArrayLiteralExpression).find(n => n.elements.length === 4);
  assert.deepEqual(codes?.elements.map(n => n.text), ['solar', 'hvac', 'roof', 'water_filtration']);
  const checkbox = jsx(group, 'input').find(n => attribute(n, 'type')?.text === 'checkbox');
  assert.ok(expression(checkbox, 'checked').includes('productInterests[product.id]'));
  assert.ok(expression(checkbox, 'onChange').includes('toggleProductInterest(product.id)'));
  const qualifications = jsx(form, 'Card').filter(n => attribute(n, 'className')?.text.includes('border-amber'));
  assert.equal(qualifications.length, 1);
  assert.ok(hasGuard(qualifications[0], '!simpleVisit'), 'advanced qualification excluded from compact UI');
});

test('pre-save photo picker is wired under Notes and has real camera and gallery inputs', () => {
  const picker = jsx(form, 'VisitPhotoPicker')[0];
  assert.ok(picker, 'pre-save picker must be mounted, not just imported');
  assert.ok(hasGuard(picker, 'simpleVisit'));
  assert.equal(expression(picker, 'photos'), 'pendingPhotos');
  assert.equal(expression(picker, 'onChange'), 'setPendingPhotos');
  assert.ok(expression(picker, 'onPreparing').includes('setPreparingPhotos'));
  assert.ok(expression(picker, 'disabled').includes('submissionLocked'));
  const notesContainer = picker.parent.parent.parent;
  assert.ok(jsx(notesContainer, 'Textarea').some(n => expression(n, 'value') === 'notes'));
  const photos = parse('visit-photos');
  const component = nodes(photos, n => ts.isFunctionDeclaration(n) && n.name?.text === 'VisitPhotoPicker')[0];
  const inputs = jsx(component, 'input');
  const camera = inputs.find(n => expression(n, 'ref') === 'camera');
  const gallery = inputs.find(n => expression(n, 'ref') === 'gallery');
  assert.equal(attribute(camera, 'capture')?.text, 'environment');
  assert.equal(attribute(camera, 'accept')?.text, 'image/*');
  assert.ok(gallery.attributes.properties.some(n => n.name?.text === 'multiple'));
  for (const ref of ['camera', 'gallery']) assert.ok(jsx(component, 'Button').some(n => expression(n, 'onClick') === `() => ${ref}.current?.click()`));
});

test('optional homeowner email remains a labeled email input normalized into the payload', () => {
  const email = jsx(form, 'Input').find(n => expression(n, 'value') === 'contactEmail');
  assert.ok(email);
  assert.equal(attribute(email, 'type')?.text, 'email');
  assert.equal(attribute(email, 'aria-label')?.text, 'Homeowner email (optional)');
  assert.equal(attribute(email, 'required'), undefined);
  assert.equal(expression(email, 'onChange'), '(event) => setContactEmail(event.target.value)');
  const submit = declaration('handleSubmit').initializer;
  assert.ok(nodes(submit, ts.isCallExpression).some(n => n.expression.getText() === 'normalizeVisitEmail' && n.arguments[0].getText() === 'contactEmail'));
  const payload = declaration('payload', submit).initializer;
  assert.equal(payload.properties.find(p => p.name?.getText() === 'contactEmail').initializer.getText(), 'normalizedEmail');
});

function submissionHarness(overrides = {}) {
  const writes = [], sent = [], paused = [], toasts = [];
  const bindings = {
    submitLock: { current: false }, createMutation: { isPending: false, mutate: payload => sent.push(payload) }, draftLoaded: true,
    submissionRef: { current: null }, submissionLocked: false, onPauseBlockedChange: value => paused.push(value),
    outcome: 'book', preparingPhotos: false, conversationRecording: false, pendingConversation: null, recordingConsentConfirmed: false,
    requireRoofParcel: true, parcelSelection: { parcelId: 'fictional-parcel', proof: { signature: 'fictional-signed-proof', issuedAt: 123 } }, parcelMode: 'tap', parcelBlocked: false,
    ownerContactChoice: null, restoreOwnerContactChoice: x => x, fieldCapture: true, hasSelectedDoorLocation: true, readOnly: false,
    address: '1 Fictional Door', normalizeVisitEmail: value => value.trim().toLowerCase() || null, contactEmail: 'TEST@EXAMPLE.INVALID', nextActionDate: '2026-12-01T10:00',
    wallClockToIso: () => '2026-12-01T15:00:00.000Z', neighborhoodId: 11, clientRequestIdRef: { current: '00000000-0000-4000-8000-000000000001' },
    contactFirstName: '', contactLastName: '', normalizePhone: x => x, contactPhone: '', productContext: 'solar', simpleVisit: true,
    solarDisposition: '', doorContactObservation: '', solarPitchStatus: '', hoaStatus: 'unknown', financingReadiness: 'unknown', shadeConcern: 'unknown', propertyType: 'detached_residential',
    hvacAge: '', hvacCondition: '', roofCondition: '', hasGas: '', heareEligible: 'unknown', initialLat: 32, initialLng: -81, homeId: 22, notes: 'Original note',
    productInterests: { 1: { productId: 1, interestLevel: 'high' } }, selectedCampaignId: 33, session: { userId: 44 }, closerChoice: 'user:55', closersData: { currentUserId: 44 },
    draftKey: 'fictional-draft', window: { localStorage: { setItem: (key, value) => writes.push([key, JSON.parse(value)]) } },
    audioRef: { current: null }, photosRef: { current: [] }, pendingPhotos: [],
    setSubmissionLocked: () => {}, toast: value => toasts.push(value), ...overrides,
  };
  return { bindings, writes, sent, paused, toasts, submit: runExpression(declaration('handleSubmit').initializer, bindings) };
}

test('lost-response retry resends the exact frozen UUID, signed roof proof, email and closer receipt', () => {
  const h = submissionHarness();
  h.submit();
  assert.equal(h.sent.length, 1);
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0][1].closerUserId, 55);
  assert.equal(h.writes[0][1].closerChoice, 'user:55');
  const original = JSON.stringify(h.sent[0]);
  const receipt = h.bindings.submissionRef.current;
  const retry = submissionHarness({ submissionRef: { current: receipt }, submissionLocked: true, parcelSelection: null, ownerContactChoice: { invalid: true }, address: 'Changed door', contactEmail: 'bad email', closerChoice: 'manager', nextActionDate: '', outcome: null, preparingPhotos: true });
  retry.submit();
  assert.equal(JSON.stringify(retry.sent[0]), original);
  assert.equal(retry.sent[0], receipt.payload);
  assert.equal(retry.sent[0].contactEmail, 'test@example.invalid');
  assert.equal(retry.sent[0].parcelSelection.proof.signature, 'fictional-signed-proof');
  assert.equal(retry.writes.length, 0, 'retry must not rebuild or replace receipt');
  assert.equal(receipt.closerUserId, 55);
  assert.equal(receipt.payload.productInterests[0].interestLevel, undefined, 'compact saves topic-only interest');
});

test('storage failure sends nothing and photo preparation prevents the first save', () => {
  const failedStorage = submissionHarness({ window: { localStorage: { setItem: () => { throw Error('unavailable'); } } } });
  failedStorage.submit();
  assert.equal(failedStorage.sent.length, 0);
  assert.equal(failedStorage.bindings.submissionRef.current, null);
  const preparing = submissionHarness({ preparingPhotos: true });
  preparing.submit();
  assert.equal(preparing.sent.length, 0, 'photo preparation cannot race first save');
});

test('original photo selection is frozen alongside the retry receipt before sending', () => {
  const pendingPhotos = [{ id: 'fictional-photo', base64: 'fictional-image', filename: 'visit-photo.jpg', mimeType: 'image/jpeg' }];
  const h = submissionHarness({ pendingPhotos });
  h.submit();
  assert.equal(h.writes[0][1].photosPending, true);
  assert.equal(h.bindings.photosRef.current.length, 1);
  pendingPhotos[0].base64 = 'changed';
  assert.equal(h.bindings.photosRef.current[0].base64, 'fictional-image', 'freeze values, not mutable picker references');
  assert.equal(h.writes[0][1].payload.photosPending, undefined, 'media receipt metadata is not sent to createVisit');
});

test('calendar handoff uses frozen closer and missing original photos block completion', async () => {
  const mutation = declaration('createMutation').initializer.arguments[0];
  const success = mutation.properties.find(p => p.name?.getText() === 'onSuccess').initializer;
  const appointments = [], errors = [], completed = [];
  const submission = { payload: {}, closerUserId: 55, closerChoice: 'user:55', audioPending: false, consentConfirmed: false, photosPending: true };
  const successBindings = {
    onVisitSaved: () => {}, setHandoffError: value => errors.push(value), queryClient: { invalidateQueries: () => {} }, neighborhoodId: 11,
    submissionRef: { current: submission }, photosRef: { current: [] }, audioRef: { current: null }, autoSaveQuick: false,
    api: { createAppointment: async value => appointments.push(value) }, setCreatedVisitId: () => completed.push(true), onVisitCompleted: () => completed.push(true),
    closerChoice: 'manager', draftKey: 'fictional-draft', toast: () => {},
  };
  await runExpression(success, successBindings)({ id: 22, outcome: 'book', nextActionDate: '2026-12-01T15:00:00.000Z' });
  assert.equal(appointments.length, 0, 'missing original photos must not silently complete the appointment handoff');
  assert.equal(completed.length, 0);
  assert.ok(errors.some(value => typeof value === 'string' && value.includes('original photos')));
  submission.photosPending = false;
  await runExpression(success, { ...successBindings, window: { localStorage: { removeItem: () => {} } } })({ id: 22, outcome: 'book', nextActionDate: '2026-12-01T15:00:00.000Z' });
  assert.equal(appointments[0].closerUserId, 55);
});

test('photo upload failure preserves frozen selection and retry completes only after verified upload', async () => {
  const mutation = declaration('createMutation').initializer.arguments[0];
  const success = mutation.properties.find(p => p.name?.getText() === 'onSuccess').initializer;
  const photo = { id: 'fictional-photo', base64: 'original-image', filename: 'visit-photo.jpg', mimeType: 'image/jpeg' };
  const submission = { payload: {}, closerUserId: 55, closerChoice: 'user:55', audioPending: false, consentConfirmed: false, photosPending: true };
  const photosRef = { current: [photo] }, writes = [], appointments = [], completed = [], attempts = [];
  let failUpload = true;
  const onSuccess = runExpression(success, {
    onVisitSaved: () => {}, setHandoffError: () => {}, queryClient: { invalidateQueries: async () => {} }, neighborhoodId: 11,
    submissionRef: { current: submission }, photosRef, audioRef: { current: null }, autoSaveQuick: false,
    uploadVisitPhotos: async (visitId, photos) => { attempts.push({ visitId, photos }); if (failUpload) throw Error('not verified'); },
    setPendingPhotos: () => {}, api: { createAppointment: async value => appointments.push(value) },
    setCreatedVisitId: value => completed.push(value), onVisitCompleted: () => {}, closerChoice: 'manager',
    draftKey: 'fictional-draft', toast: () => {}, window: { localStorage: { setItem: (key, value) => writes.push(JSON.parse(value)), removeItem: () => {} } },
  });
  const visit = { id: 22, outcome: 'book', nextActionDate: '2026-12-01T15:00:00.000Z' };
  await onSuccess(visit);
  assert.equal(attempts.length, 1, 'pre-save selection must be uploaded after createVisit');
  assert.equal(submission.photosPending, true);
  assert.equal(photosRef.current[0], photo);
  assert.equal(appointments.length, 0);
  assert.equal(completed.length, 0);
  failUpload = false;
  await onSuccess(visit);
  assert.equal(attempts.length, 2);
  assert.equal(attempts[1].photos, attempts[0].photos, 'retry uploads original snapshot, not picker state');
  assert.equal(submission.photosPending, false);
  assert.equal(writes[0].photosPending, false);
  assert.equal(photosRef.current.length, 0);
  assert.equal(appointments[0].closerUserId, 55);
  assert.equal(completed[0], 22);
});

test('saved visit photos and county-name guidance remain mounted in their actual components', () => {
  const notes = parse('field-home-notes');
  assert.ok(jsx(notes, 'SavedVisitPhotos').length >= 2, 'history and editable saved-visit photo controls retained');
  const editable = jsx(notes, 'SavedVisitPhotos').find(n => n.attributes.properties.some(p => p.name?.text === 'editable'));
  assert.equal(expression(editable, 'onBlocked'), 'setPhotoBlocked');
  assert.equal(expression(editable, 'onDirty'), 'setPhotoDirty');
  const parcel = parse('parcel-prefill-panel');
  assert.ok(jsx(parcel, 'div').some(n => attribute(n, 'aria-label')?.text === 'Name filling'));
  assert.ok(jsx(form, 'SavedVisitPhotos').some(n => expression(n, 'visitId') === 'createdVisitId'));
});
