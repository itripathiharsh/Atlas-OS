import type { IntelReimbursementDetail, PayrollExpenseIntelV2Dashboard } from './types';

export const AGEING_ORDER = ['0–7 days', '8–15 days', '16–30 days', '30+ days'];

export const expenseAnalysisService = {
  orderedAgeingBuckets(buckets: PayrollExpenseIntelV2Dashboard['reimbursement_ageing']) {
    const map = new Map(buckets.map((b) => [b.bucket, b]));
    return AGEING_ORDER.map((label) => ({
      bucket: label,
      claims: Number(map.get(label)?.claims || 0),
      amount: Number(map.get(label)?.amount || 0),
    }));
  },

  /**
   * Truthful payment verification: NEVER treats a reimbursement as paid
   * unless Core records confirm paid_at or a non-empty UTR reference.
   */
  isConfirmedPaid(claim: IntelReimbursementDetail): boolean {
    return (
      claim.reimbursement_status === 'paid' &&
      Boolean(claim.paid_at || (claim.utr_reference && claim.utr_reference.trim() !== ''))
    );
  },

  summarizeReimbursements(details: IntelReimbursementDetail[], overdueDays: number) {
    const approvedUnpaid = details.filter((d) => d.status === 'approved' && !this.isConfirmedPaid(d));
    const overdue = approvedUnpaid.filter((d) => Number(d.age_days || 0) > overdueDays);
    const missingReceipt = details.filter((d) => !d.receipt_file_id && !(d.receipt_ref && d.receipt_ref.trim()));
    return {
      approvedUnpaid,
      overdue,
      missingReceipt,
      confirmedPaid: details.filter((d) => this.isConfirmedPaid(d)),
    };
  },
};
