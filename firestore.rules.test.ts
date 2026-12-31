import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/**
 * Static verification harness for the Dirty Dozen security invariants in firestore.rules.
 * Confirms every security gate defined in security_spec.md is present in the deployed ruleset.
 */
const rules = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('Global default-deny catch-all rule is present', () => {
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
});

test('Email verification gate protects isSignedIn and admin checks', () => {
  assert.match(rules, /request\.auth != null && request\.auth\.token\.email_verified == true/);
  assert.match(rules, /function isAdmin\(\)[\s\S]*isSignedIn\(\)/);
});

test('ID poisoning guard and size checks are enforced', () => {
  assert.match(rules, /id\.size\(\) >= 1 && id\.size\(\) <= 128 && id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);
  assert.match(rules, /data\.text\.size\(\) <= 4000/);
  assert.match(rules, /data\.headers\.size\(\) <= 25/);
});

test('Shadow fields and self-assigned admin escalation are blocked', () => {
  assert.match(rules, /match \/admins\/\{adminId\}[\s\S]*allow create, update, delete: if false;/);
  assert.match(rules, /isAdmin\(\) \|\| incoming\(\)\.role == 'Staff'/);
  assert.match(rules, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
});

test('PII is isolated to member_private owner/admin reads only', () => {
  assert.match(rules, /match \/member_private\/\{memberId\}[\s\S]*allow get: if isValidId\(workspaceId\) && isValidId\(memberId\) && \(isOwner\(memberId\) \|\| isAdmin\(\)\);/);
});

test('Server timestamps and URL scheme validation are enforced', () => {
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rules, /data\[key\]\.matches\('\^https\?:\/\/\.\*'\)/);
});

test('Shared workspace settings enforce URL bounds, refresh enum, and immutable ownerId', () => {
  assert.match(rules, /function isValidWorkspaceSetting\(data\)/);
  assert.match(rules, /data\.sourceUrl\.size\(\) <= 1024/);
  assert.match(rules, /data\.autoRefreshSec in \[0, 10, 30, 60, 300\]/);
  assert.match(rules, /match \/settings\/\{settingId\}/);
  assert.match(rules, /allow delete: if isValidId\(workspaceId\) && isValidId\(settingId\) && isAdmin\(\);/);
});

test('Direct messages are strictly isolated to the two participants or admin', () => {
  assert.match(rules, /function isValidDmThread\(data\)/);
  assert.match(rules, /data\.participantIds\.size\(\) == 2/);
  assert.match(rules, /function isDmParticipant\(workspaceId, dmId\)/);
  assert.match(rules, /match \/dms\/\{dmId\}[\s\S]*request\.auth\.uid in existing\(\)\.participantIds/);
});

test('Notifications are scoped to recipient, sender, or admin only', () => {
  assert.match(rules, /function isValidNotification\(data\)/);
  assert.match(rules, /match \/notifications\/\{notifId\}[\s\S]*existing\(\)\.toUserId == request\.auth\.uid/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['read', 'updatedAt'\]\)/);
});

test('Reactions and On Duty rows enforce strict field bounds', () => {
  assert.match(rules, /isValidOptionalString\(data, 'reactionsJson', 1500\)/);
  assert.match(rules, /function isValidOnDutyAgent\(data\)/);
  assert.match(rules, /match \/on_duty_agents\/\{agentId\}/);
});

