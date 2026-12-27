export interface ReadingItem {
  key: string;
  title: string;
  subtitle?: string;
  summary?: string | null;
  body?: string | null;
  fileId?: string | null;
  mustConfirm: boolean;
  confirmed: boolean;
  confirmedAt?: string | null;
}

/** A line or two of summary is not the document. There has to be text or a file before anyone can say they read it. */
export const hasSomethingToRead = (d: { body?: string | null; fileId?: string | null }): boolean => Boolean(d.body?.trim() || d.fileId);
export const isWaiting = (d: ReadingItem): boolean => d.mustConfirm && !d.confirmed && hasSomethingToRead(d);
