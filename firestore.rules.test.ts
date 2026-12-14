/**
 * Security Rules Verification Suite (Dirty Dozen Reference Spec)
 * Can be executed against Firebase Emulator using @firebase/rules-unit-testing.
 */
export const dirtyDozenCases = [
  { id: 1, name: 'Self-Privilege Escalation on Create', path: 'users/op1', method: 'create', role: 'operator', expect: 'PERMISSION_DENIED' },
  { id: 2, name: 'Self-Privilege Escalation on Update', path: 'users/op1', method: 'update', role: 'operator', expect: 'PERMISSION_DENIED' },
  { id: 3, name: 'Email Spoofing (email_verified: false)', path: 'machines/m1', method: 'create', emailVerified: false, expect: 'PERMISSION_DENIED' },
  { id: 4, name: 'PII Scraping by Non-Owner', path: 'users/otherUid/private/info', method: 'get', role: 'operator', expect: 'PERMISSION_DENIED' },
  { id: 5, name: 'Orphaned Damage Report', path: 'damageReports/r1', method: 'create', machineExists: false, expect: 'PERMISSION_DENIED' },
  { id: 6, name: 'Author Spoofing on Damage Report', path: 'damageReports/r1', method: 'create', reporterIdMismatch: true, expect: 'PERMISSION_DENIED' },
  { id: 7, name: 'Shadow Field Injection', path: 'machines/m1', method: 'update', extraField: 'isBackdoor', expect: 'PERMISSION_DENIED' },
  { id: 8, name: 'Value Poisoning on Status', path: 'damageReports/r1', method: 'update', invalidType: true, expect: 'PERMISSION_DENIED' },
  { id: 9, name: 'ID Poisoning (>128 chars)', path: 'machines/' + 'a'.repeat(200), method: 'create', expect: 'PERMISSION_DENIED' },
  { id: 10, name: 'Terminal State Bypass (closed report)', path: 'damageReports/r1', method: 'update', role: 'technician', expect: 'PERMISSION_DENIED' },
  { id: 11, name: 'Timestamp Forgery', path: 'telemetryLogs/t1', method: 'create', clientTimestamp: true, expect: 'PERMISSION_DENIED' },
  { id: 12, name: 'Unauthenticated List Query', path: 'damageReports', method: 'list', unauthenticated: true, expect: 'PERMISSION_DENIED' },
  { id: 13, name: 'Unauthorized PR Approval by Staff', path: 'purchaseRequests/pr1', method: 'update', role: 'staff', targetStatus: 'approved', expect: 'PERMISSION_DENIED' },
  { id: 14, name: 'Released LOTO Modification by Technician', path: 'lotoRecords/l1', method: 'update', role: 'technician', existingStatus: 'released', expect: 'PERMISSION_DENIED' }
];

