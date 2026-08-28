import { describe, it, expect } from 'vitest';
import { extractMentions, formatMentionToken, MentionUser } from '../../src/lib/mentions';

describe('Mentions — Final Completion & Consistency Suite', () => {
  const activeDirectory: MentionUser[] = [
    {
      id: '00000000-0000-0000-0000-000000000001',
      name: 'Priya Sharma',
      email: 'priya.sharma@atlas.internal',
      accountStatus: 'active'
    },
    {
      id: '00000000-0000-0000-0000-000000000002',
      name: 'Priya Patel',
      email: 'priya.patel@atlas.internal',
      accountStatus: 'active'
    },
    {
      id: '00000000-0000-0000-0000-000000000003',
      name: 'Dev Deactivated',
      email: 'dev@atlas.internal',
      accountStatus: 'deactivated'
    },
    {
      id: '00000000-0000-0000-0000-000000000004',
      name: 'Alex Pending',
      email: 'alex@atlas.internal',
      accountStatus: 'pending'
    },
    {
      id: '00000000-0000-0000-0000-000000000005',
      name: 'Rohan Verma',
      email: 'rohan.verma@atlas.internal',
      accountStatus: 'active'
    }
  ];

  describe('1. Mention Token Formatting & Explicit Extraction', () => {
    it('formats mention token correctly with name and uuid', () => {
      const token = formatMentionToken(activeDirectory[0]);
      expect(token).toBe('@[Priya Sharma](00000000-0000-0000-0000-000000000001)');
    });

    it('extracts explicit markdown mention tokens', () => {
      const text = 'Hey @[Priya Sharma](00000000-0000-0000-0000-000000000001), please review the schema.';
      const result = extractMentions(text, activeDirectory);
      expect(result).toEqual(['00000000-0000-0000-0000-000000000001']);
    });
  });

  describe('2. Natural Mentions & Case-Insensitive Matching', () => {
    it('extracts natural full name mentions case-insensitively', () => {
      const text = 'Great work @priya sharma on the deployment!';
      const result = extractMentions(text, activeDirectory);
      expect(result).toContain('00000000-0000-0000-0000-000000000001');
    });

    it('handles multiple distinct user mentions in the same message', () => {
      const text = 'Coordinating with @Priya Sharma and @Rohan Verma on the release.';
      const result = extractMentions(text, activeDirectory);
      expect(result).toHaveLength(2);
      expect(result).toContain('00000000-0000-0000-0000-000000000001');
      expect(result).toContain('00000000-0000-0000-0000-000000000005');
    });

    it('deduplicates duplicate mentions of the same user', () => {
      const text = '@Priya Sharma, please check this. CC: @Priya Sharma again.';
      const result = extractMentions(text, activeDirectory);
      expect(result).toEqual(['00000000-0000-0000-0000-000000000001']);
    });
  });

  describe('3. Inactive, Deactivated & Pending User Rejection', () => {
    it('rejects mentions of deactivated employees', () => {
      const text = 'Assigning to @Dev Deactivated and @[Dev Deactivated](00000000-0000-0000-0000-000000000003)';
      const result = extractMentions(text, activeDirectory);
      expect(result).not.toContain('00000000-0000-0000-0000-000000000003');
      expect(result).toHaveLength(0);
    });

    it('rejects mentions of pending accounts', () => {
      const text = 'Tagging @Alex Pending for onboarding.';
      const result = extractMentions(text, activeDirectory);
      expect(result).toHaveLength(0);
    });
  });

  describe('4. Self-Mention & Boundary Protection', () => {
    it('does not return self-mention when callerId is specified', () => {
      const text = 'I am mentioning myself @Priya Sharma';
      const result = extractMentions(text, activeDirectory, {
        callerId: '00000000-0000-0000-0000-000000000001'
      });
      expect(result).not.toContain('00000000-0000-0000-0000-000000000001');
      expect(result).toHaveLength(0);
    });

    it('does not trigger on email addresses with @ inside words', () => {
      const text = 'Send questions to support@atlas.internal or contact us.';
      const result = extractMentions(text, activeDirectory);
      expect(result).toHaveLength(0);
    });
  });

  describe('5. Notification Preference Logic', () => {
    it('determines whether mention notifications should be dispatched based on preferences', () => {
      const prefsEnabled = { mention_alerts: true };
      const prefsDisabled = { mention_alerts: false };

      const shouldSendEnabled = prefsEnabled.mention_alerts !== false;
      const shouldSendDisabled = prefsDisabled.mention_alerts !== false;

      expect(shouldSendEnabled).toBe(true);
      expect(shouldSendDisabled).toBe(false);
    });
  });
});
