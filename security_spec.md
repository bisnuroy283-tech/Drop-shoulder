# Brick Kiln Ledger — Firestore Security Specification

## 1. Data Invariants
1. **Master Gate**: Every `LedgerEntry` document MUST belong to an existing `TallySheet` document whose `ownerId == request.auth.uid`.
2. **Owner Isolation**: Users can only read, list, create, update, or delete their own `users`, `sheets`, `workers`, and `entries` documents (`ownerId == request.auth.uid`), unless verified as an Admin.
3. **Verified Identity**: All write operations require `request.auth != null` and `request.auth.token.email_verified == true`.
4. **Immutable Fields**: `id`, `ownerId`, `createdAt`, `sheetId`, `workerKey` (on workers), and `orderIndex` (on entries) cannot be altered after creation.
5. **Temporal Integrity**: `createdAt` and `updatedAt` MUST equal `request.time` on creation and `updatedAt` MUST equal `request.time` on update.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated read/write to `/sheets/{sheetId}` -> DENIED.
2. Unverified email (`email_verified: false`) pretending to be bootstrapped admin -> DENIED.
3. Cross-user `ownerId` spoofing on `/sheets/s1` creation -> DENIED.
4. Orphaned entry creation referencing nonexistent or foreign `sheetId` -> DENIED.
5. Shadow field injection (`isAdmin: true`, `verified: true`) on `/users/{uid}` -> DENIED.
6. Self-escalation writing to `/admins/{uid}` by non-admin -> DENIED.
7. Oversized string ID (> 128 chars) or invalid characters in document path -> DENIED.
8. Invalid date format (`sheetDate: "2026/12/17"`) on sheet or entry -> DENIED.
9. Negative or zero `qty1` / `qty2` on `/entries/{entryId}` -> DENIED.
10. Client-forged `createdAt` / `updatedAt` timestamp mismatching `request.time` -> DENIED.
11. Mutating immutable `ownerId` or `sheetId` during update -> DENIED.
12. Blanket list query without `ownerId == request.auth.uid` filter -> DENIED.
