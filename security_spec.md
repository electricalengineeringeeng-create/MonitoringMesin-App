# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Identity & Privilege Escalation Prevention**: A non-admin user cannot assign themselves `admin`, `manager`, or `technician` on registration. Only the bootstrapped admin (`electricalengineering.eeng@gmail.com` with `email_verified == true`) or an existing `admin` can create an `admin` or `manager` role.
2. **PII Isolation**: User email and phone are stored strictly in `/users/{userId}/private/info` and are readable only by the document owner, an `admin`, or a `manager`.
3. **Referential Integrity**: Every `damageReport`, `serviceSchedule`, `telemetryLog`, and `alert` MUST reference an existing `/machines/{machineId}` document on creation (`exists()`).
4. **Temporal & Author Integrity**: All `createdAt`/`updatedAt`/`recordedAt` fields must match `request.time`. All author fields (`reporterId`, `createdBy`, `recordedBy`, `ownerId`) must match `request.auth.uid` on create and remain immutable on update.
5. **Terminal State Locking**: Once a `damageReport` reaches `status == 'closed'`, a `serviceSchedule` reaches `status == 'completed'`, a `lotoRecord` reaches `status == 'released'`, a `shiftHandover` reaches `status == 'acknowledged'`, or a `purchaseRequest` reaches `status in ['received', 'rejected']`, non-admin/non-manager users cannot mutate it.
6. **Shadow Field & Type Enforcement**: Every `create` uses `keys().hasAll(...) && keys().hasOnly(...)` and every `update` uses `affectedKeys().hasOnly(...)` wrapped by `isValid[Entity](incoming())`.
7. **Procurement & LOTO Integrity**: Only `manager` or `admin` can approve/reject/order a `purchaseRequest`, and every `lotoRecord` must reference an existing `/machines/{machineId}` while every `purchaseRequest` must reference an existing `/spareParts/{partId}`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Privilege Escalation on Create**: Operator creates `/users/{uid}` with `role: "admin"`.
2. **Self-Privilege Escalation on Update**: Operator updates `/users/{uid}` to set `role: "manager"`.
3. **Email Spoofing**: Unverified token (`email_verified: false`) with admin email attempts to write `/machines/m1`.
4. **PII Scraping**: Operator attempts `get` on `/users/otherUid/private/info`.
5. **Orphaned Damage Report**: User creates `/damageReports/r1` referencing nonexistent `machineId: "fake_id"`.
6. **Author Spoofing**: User A creates `/damageReports/r1` with `reporterId: "userB"`.
7. **Shadow Field Injection**: Manager updates `/machines/m1` adding an undeclared `isBackdoor: true` field.
8. **Value Poisoning**: Technician updates `/damageReports/r1` setting `status: 12345` (number instead of enum string).
9. **ID Poisoning**: User attempts to write `/machines/` + 1500-char ID string.
10. **Terminal State Bypass**: Technician updates `/damageReports/r1` after `status == "closed"`, or `/lotoRecords/l1` after `status == "released"`.
11. **Timestamp Forgery**: User creates `/telemetryLogs/t1` with client-forged `recordedAt` in the past.
12. **Blanket List Scraping by Unauthenticated User**: Unauthenticated client runs `list` on `/damageReports`.
13. **Unauthorized PR Approval**: Staff/Technician updates `/purchaseRequests/pr1` to `status: "approved"`.

