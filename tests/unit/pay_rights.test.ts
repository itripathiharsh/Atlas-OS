import { describe, expect, it } from 'vitest';
import { canPayPerson, NO_PAY_RIGHTS, payerFor, type PayRights } from '../../src/lib/payRights';
import { canOpenPage, showInMenu } from '../../src/lib/pageAccess';

const rohan = { id: 'fin', name: 'Rohan' };
const seenByFinance: PayRights = { is_finance: true, can_pay: true, finance: [rohan] };
const seenByOthers: PayRights = { is_finance: false, can_pay: false, finance: [rohan] };
const fin = { id: 'fin', role: 'employee' };
const hr = { id: 'hr', role: 'hr' };

describe('who pays people', () => {
  it('finance pays everyone but themselves, and HR only pays finance', () => {
    expect(canPayPerson(seenByFinance, fin, 'emp')).toBe(true);
    expect(canPayPerson(seenByFinance, fin, 'fin')).toBe(false);
    expect(canPayPerson(seenByOthers, hr, 'emp')).toBe(false);
    expect(canPayPerson(seenByOthers, hr, 'fin')).toBe(true);
    expect(canPayPerson(seenByOthers, { id: 'emp', role: 'employee' }, 'fin')).toBe(false);
  });

  it('HR pays when nobody is in finance', () => {
    expect(canPayPerson(NO_PAY_RIGHTS, hr, 'emp')).toBe(true);
    expect(canPayPerson(NO_PAY_RIGHTS, { id: 'm', role: 'manager' }, 'emp')).toBe(false);
  });

  it('names who pays', () => {
    expect(payerFor(seenByOthers)).toBe('Rohan (Finance)');
    expect(payerFor(seenByOthers, 'fin')).toBe('HR');
    expect(payerFor({ ...seenByOthers, finance: [rohan, { id: 'b', name: 'Bina' }] })).toBe('Rohan or Bina (Finance)');
    expect(payerFor(NO_PAY_RIGHTS)).toBe('HR');
  });

  it('gives finance the money pages and nothing else of HR’s', () => {
    const viewer = { role: 'employee', is_finance: true };
    for (const p of ['/approvals', '/reports', '/payroll-intel']) {
      expect(showInMenu(viewer, p)).toBe(true);
      expect(showInMenu({ role: 'employee' }, p)).toBe(false);
    }
    for (const p of ['/people/hr', '/admin', '/executive', '/people-intel', '/import-export', '/integrations', '/insights']) expect(canOpenPage(viewer, p)).toBe(false);
  });
});
