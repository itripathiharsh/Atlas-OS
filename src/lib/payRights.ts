/** Who pays people in this company. The database applies the same rule (migration 079). */
export interface PayRights {
  is_finance: boolean;
  /** May run payroll and pay the whole company. */
  can_pay: boolean;
  finance: { id: string; name: string }[];
}

export const NO_PAY_RIGHTS: PayRights = { is_finance: false, can_pay: false, finance: [] };

const HR_ROLES = ['super_admin', 'admin', 'hr'];
type Me = { id?: string; role?: string } | null | undefined;

/** May I set this person's salary or pay their claim? Finance does it for everyone else; HR steps in when no other finance person can. */
export function canPayPerson(rights: PayRights, me: Me, personId: string): boolean {
  if (!me?.id) return false;
  if (rights.is_finance && personId !== me.id) return true;
  return HR_ROLES.includes(me.role || '') && rights.finance.every((f) => f.id === personId);
}

/** "Rohan Agarwal (Finance)", or "HR" when nobody else in finance can do it. */
export function payerFor(rights: PayRights, personId?: string): string {
  const names = rights.finance.filter((f) => f.id !== personId).map((f) => f.name);
  if (!names.length) return 'HR';
  return `${names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}` : names[0]} (Finance)`;
}
