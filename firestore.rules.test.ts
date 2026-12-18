// Phase 0 Security Rule Test Specification (firestore.rules.test.ts)
// Documents expected PERMISSION_DENIED outcomes for the Dirty Dozen adversarial payloads.

export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated sheet read', collection: 'sheets', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified admin email spoof', collection: 'admins', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-tenant ownerId spoofing on sheet create', collection: 'sheets', expected: 'PERMISSION_DENIED' },
  { name: 'Orphaned entry pointing to foreign sheetId', collection: 'entries', expected: 'PERMISSION_DENIED' },
  { name: 'Shadow field injection on user profile', collection: 'users', expected: 'PERMISSION_DENIED' },
  { name: 'Non-admin self-registration in /admins', collection: 'admins', expected: 'PERMISSION_DENIED' },
  { name: 'ID poisoning with invalid characters or >128 bytes', collection: 'sheets', expected: 'PERMISSION_DENIED' },
  { name: 'Malformed sheetDate failing YYYY-MM-DD regex', collection: 'sheets', expected: 'PERMISSION_DENIED' },
  { name: 'Non-positive qty1 or qty2 in entry', collection: 'entries', expected: 'PERMISSION_DENIED' },
  { name: 'Client-forged createdAt timestamp', collection: 'entries', expected: 'PERMISSION_DENIED' },
  { name: 'Immutable ownerId mutation on update', collection: 'workers', expected: 'PERMISSION_DENIED' },
  { name: 'Unscoped blanket list query on entries', collection: 'entries', expected: 'PERMISSION_DENIED' },
] as const;
