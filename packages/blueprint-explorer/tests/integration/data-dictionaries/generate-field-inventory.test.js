/**
 * Tests for generate-field-inventory.mjs
 *
 * Exercises the script via subprocess so the full pipeline
 * (spec loading, dereference, schema walking, output) is covered.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(__dirname, '..', '..', '..', 'src', 'data-dictionaries', 'generate-field-inventory.mjs');
const FIXTURE_DIR = join(__dirname, 'fixtures');
const FIXTURE_SPEC = join(FIXTURE_DIR, 'test-openapi.yaml');

const OUT_DIR = join(tmpdir(), `fi-tests-${Date.now()}`);
mkdirSync(OUT_DIR, { recursive: true });

function run(args) {
  return execFileSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}

function parseInventory(content) {
  const result = {};
  for (const line of content.split('\n')) {
    if (!/^[a-z]/.test(line)) continue;
    const idx = line.indexOf(': ');
    if (idx === -1) continue;
    result[line.slice(0, idx)] = line.slice(idx + 2);
  }
  return result;
}

// ── Baseline fixture ──────────────────────────────────────────────────────────

test('scalar field types are emitted correctly', () => {
  const out = join(OUT_DIR, 'baseline.yaml');
  run([`--spec=${FIXTURE_SPEC}`, `--out=${out}`]);
  const inv = parseInventory(readFileSync(out, 'utf8'));

  assert.match(inv['application.referenceNumber'], /type: string/);
  assert.match(inv['application.submittedAt'],     /type: datetime/);
  assert.match(inv['application.interviewDate'],   /type: date/);
  assert.match(inv['application.contactEmail'],    /type: email/);
  assert.match(inv['application.isExpedited'],     /type: boolean/);
  assert.match(inv['application.householdSize'],   /type: integer/);
  assert.match(inv['application.monthlyIncome'],   /type: number/);
});

test('enum fields include values array', () => {
  const out = join(OUT_DIR, 'baseline.yaml');
  const inv = parseInventory(readFileSync(out, 'utf8'));

  assert.match(inv['application.channel'], /type: enum/);
  assert.match(inv['application.channel'], /online/);
  assert.match(inv['application.channel'], /mail/);
  assert.match(inv['application.status'],  /type: enum/);
  assert.match(inv['application.status'],  /draft/);
});

test('uuid field with x-relationship emits relationship', () => {
  const out = join(OUT_DIR, 'baseline.yaml');
  const inv = parseInventory(readFileSync(out, 'utf8'));

  assert.match(inv['application.caseWorkerId'], /type: uuid/);
  assert.match(inv['application.caseWorkerId'], /relationship: CaseWorker/);
});

test('array of enum scalars emits [] key', () => {
  const out = join(OUT_DIR, 'baseline.yaml');
  const inv = parseInventory(readFileSync(out, 'utf8'));

  assert.ok('application.programsAppliedFor[]' in inv);
  assert.match(inv['application.programsAppliedFor[]'], /type: enum/);
  assert.match(inv['application.programsAppliedFor[]'], /snap/);
});

test('nested object emits type header and sub-fields', () => {
  const out = join(OUT_DIR, 'baseline.yaml');
  const inv = parseInventory(readFileSync(out, 'utf8'));

  assert.match(inv['application.contact'],               /type: ContactInfo/);
  assert.match(inv['application.contact.name'],          /type: Name/);
  assert.match(inv['application.contact.name.firstName'], /type: string/);
  assert.match(inv['application.contact.address'],       /type: Address/);
  assert.match(inv['application.contact.address.zip'],   /type: string/);
});

test('discriminated oneOf emits shared fields and variant-specific appliesWhen', () => {
  const out = join(OUT_DIR, 'baseline.yaml');
  const inv = parseInventory(readFileSync(out, 'utf8'));

  // Shared base fields — no appliesWhen
  assert.ok('application.primaryIncome.type' in inv);
  assert.ok(!inv['application.primaryIncome.type'].includes('appliesWhen'));
  assert.ok('application.primaryIncome.monthlyAmount' in inv);

  // Variant-specific fields — annotated with appliesWhen
  assert.match(inv['application.primaryIncome.employerName'],    /appliesWhen.*employment/);
  assert.match(inv['application.primaryIncome.hoursPerWeek'],    /appliesWhen.*employment/);
  assert.match(inv['application.primaryIncome.businessName'],    /appliesWhen.*self_employment/);
  assert.match(inv['application.primaryIncome.benefitType'],     /appliesWhen.*benefit/);
  assert.match(inv['application.primaryIncome.agencyName'],      /appliesWhen.*benefit/);
});

test('sub-resource detected from path and emitted as list section', () => {
  const out = join(OUT_DIR, 'baseline.yaml');
  const inv = parseInventory(readFileSync(out, 'utf8'));

  assert.match(inv['application.members[]'], /list\(Member\)/);
  assert.match(inv['application.members[].id'],          /type: uuid/);
  assert.match(inv['application.members[].personId'],    /relationship: Person/);
  assert.match(inv['application.members[].roles\[\]'],   /type: enum/);
  assert.match(inv['application.members[].dateOfBirth'], /type: date/);
});

test('uuid fields are hoisted before other fields within their parent', () => {
  const out = join(OUT_DIR, 'baseline.yaml');
  const keys = Object.keys(parseInventory(readFileSync(out, 'utf8')));

  const idIdx       = keys.indexOf('application.members[].id');
  const personIdIdx = keys.indexOf('application.members[].personId');
  const rolesIdx    = keys.indexOf('application.members[].roles[]');

  assert.ok(idIdx < rolesIdx,       'id before roles[]');
  assert.ok(personIdIdx < rolesIdx, 'personId before roles[]');
});

test('infra fields createdAt and updatedAt are omitted', () => {
  const out = join(OUT_DIR, 'baseline.yaml');
  const inv = parseInventory(readFileSync(out, 'utf8'));

  assert.ok(!('application.createdAt' in inv));
  assert.ok(!('application.updatedAt' in inv));
  assert.ok(!('application.members[].createdAt' in inv));
});


// ── $defs regression ──────────────────────────────────────────────────────────

test('resolves external $defs with internal #/$defs/ self-references', () => {
  // Regression: when passing a parsed schema object to $RefParser.dereference,
  // external files that use internal #/$defs/ self-references must resolve those
  // refs relative to the external file, not the root spec.
  // externalContact in the fixture uses ./schemas/domain.yaml#/$defs/ContactDetails,
  // which internally references #/$defs/PhoneNumber.
  const out = join(OUT_DIR, 'baseline.yaml');
  const inv = parseInventory(readFileSync(out, 'utf8'));

  assert.match(inv['application.externalContact'], /type: ContactDetails/);
  assert.match(inv['application.externalContact.phone'], /type: PhoneNumber/);
});

// ── Domain-based output naming ─────────────────────────────────────────────────

test('output filename is derived from x-domain, not spec filename', () => {
  // Fixture has x-domain: test-domain; output should be test-domain-field-inventory.yaml
  const outDir = join(OUT_DIR, 'domain-naming');
  mkdirSync(outDir, { recursive: true });
  run([`--spec=${FIXTURE_SPEC}`, `--out=${outDir}`]);
  assert.ok(existsSync(join(outDir, 'test-domain-field-inventory.yaml')), 'file named after x-domain should exist');
  assert.ok(!existsSync(join(outDir, 'test-openapi-field-inventory.yaml')), 'file named after spec filename should not exist');
});

test('output header uses x-domain value', () => {
  const out = join(OUT_DIR, 'domain-naming', 'test-domain-field-inventory.yaml');
  const content = readFileSync(out, 'utf8');
  assert.ok(content.startsWith('# test-domain field inventory'), 'header should use x-domain');
});

// ── Append / merge logic ───────────────────────────────────────────────────────

test('running twice on same output appends without duplicating sections', () => {
  const outDir = join(OUT_DIR, 'append-test');
  mkdirSync(outDir, { recursive: true });
  run([`--spec=${FIXTURE_SPEC}`, `--out=${outDir}`]);
  run([`--spec=${FIXTURE_SPEC}`, `--out=${outDir}`]);
  const content = readFileSync(join(outDir, 'test-domain-field-inventory.yaml'), 'utf8');
  // Section headers should appear exactly once each
  const applicationSections = (content.match(/# ── Application/g) || []).length;
  assert.strictEqual(applicationSections, 1, 'application section should appear exactly once after two runs');
});

// ── Required args ──────────────────────────────────────────────────────────────

test('exits with error when --spec is missing', () => {
  const result = spawnSync(process.execPath, [SCRIPT, `--out=${OUT_DIR}`], { encoding: 'utf8' });
  assert.notStrictEqual(result.status, 0, 'should exit non-zero');
  assert.match(result.stderr, /--spec/);
});

test('exits with error when --out is missing', () => {
  const result = spawnSync(process.execPath, [SCRIPT, `--spec=${FIXTURE_SPEC}`], { encoding: 'utf8' });
  assert.notStrictEqual(result.status, 0, 'should exit non-zero');
  assert.match(result.stderr, /--out/);
});

// ── Read-only resources ────────────────────────────────────────────────────────

test('a resource with no update operation is still documented, from what it returns', () => {
  const outDir = join(OUT_DIR, 'read-only');
  mkdirSync(outDir, { recursive: true });
  run([`--spec=${join(FIXTURE_DIR, 'read-only-openapi.yaml')}`, `--out=${outDir}`]);
  const fields = parseInventory(readFileSync(join(outDir, 'read-only-domain-field-inventory.yaml'), 'utf8'));
  assert.equal(fields['record.status'], '{ type: enum, values: [open, closed] }');
});

test('a record that is one of several kinds lists each kind\'s fields, with the kind they apply to', () => {
  const outDir = join(OUT_DIR, 'kinds');
  mkdirSync(outDir, { recursive: true });
  run([`--spec=${join(FIXTURE_DIR, 'kinds-openapi.yaml')}`, `--out=${outDir}`]);
  const fields = parseInventory(readFileSync(join(outDir, 'kinds-domain-field-inventory.yaml'), 'utf8'));
  assert.equal(fields['notice.sentAt'], '{ type: datetime }');
  assert.equal(fields['notice.kind'], '{ type: enum, values: [letter, text] }');
  assert.match(fields['notice.mailingAddress'], /appliesWhen: 'kind = letter'/);
  assert.match(fields['notice.phone'], /appliesWhen: 'kind = text'/);
});

test('a GET answering with a page of records is a list, not a resource', () => {
  const content = readFileSync(join(OUT_DIR, 'read-only', 'read-only-domain-field-inventory.yaml'), 'utf8');
  assert.doesNotMatch(content, /LookupList|^kind\./m);
});
