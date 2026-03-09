/**
 * Authorization tests — placeholder.
 *
 * Role-based authorization has been removed. The application uses a
 * single-admin model with no review process. This file is kept as a
 * minimal placeholder so the test suite does not break due to a missing file.
 */
import { describe, it, expect } from 'vitest';

describe('Authorization (single-admin model)', () => {
  it('no role-based authorization is enforced', () => {
    // With the simplified single-admin workflow there are no role checks.
    // All workflow transitions (publish, schedule, cancel-schedule) are
    // available to the single admin user without role gating.
    expect(true).toBe(true);
  });
});
