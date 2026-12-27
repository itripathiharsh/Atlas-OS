import { describe, expect, it } from 'vitest';
import { hasSomethingToRead, isWaiting, type ReadingItem } from '../../src/lib/reading';

const item = (over: Partial<ReadingItem>): ReadingItem => ({ key: 'a', title: 'A', mustConfirm: true, confirmed: false, body: 'Text', ...over });

describe('what counts as a document to read', () => {
  it('a summary alone is not something to read', () => {
    expect(hasSomethingToRead({ body: null, fileId: null })).toBe(false);
    expect(hasSomethingToRead({ body: '   ' })).toBe(false);
    expect(hasSomethingToRead({ body: 'Text' })).toBe(true);
    expect(hasSomethingToRead({ fileId: 'f1' })).toBe(true);
  });
  it('only unread must-read documents with text or a file are on the to-do', () => {
    expect(isWaiting(item({}))).toBe(true);
    expect(isWaiting(item({ confirmed: true }))).toBe(false);
    expect(isWaiting(item({ mustConfirm: false }))).toBe(false);
    expect(isWaiting(item({ body: null, summary: 'Short' }))).toBe(false);
  });
});
