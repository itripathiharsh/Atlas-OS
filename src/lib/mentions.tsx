import React from 'react';

export interface MentionUser {
  id: string;
  name: string;
  email?: string;
  avatar?: string;
  role?: string;
  accountStatus?: string;
}

/**
 * Robust extraction of mentioned user IDs from a string.
 * Supports:
 *   1. Explicit markdown tokens: "@[Display Name](uuid)"
 *   2. Natural text mentions: "@Full Name", "@FirstName", or "@username"
 * Filters out inactive users and self-mentions when callerId is provided.
 */
export function extractMentions(
  text: string,
  activeUsers: MentionUser[],
  options?: { callerId?: string }
): string[] {
  if (!text || !activeUsers || activeUsers.length === 0) return [];
  const mentionedIds = new Set<string>();

  // Filter only active users
  const eligibleUsers = activeUsers.filter(u => !u.accountStatus || u.accountStatus === 'active');
  const userById = new Map<string, MentionUser>();
  const userByName = new Map<string, MentionUser>();
  for (const u of eligibleUsers) {
    if (u.id) userById.set(u.id, u);
    if (u.name) userByName.set(u.name.toLowerCase(), u);
  }

  // 1. Explicit tokens: @[Name](uuid)
  const tokenRegex = /@\[([^\]]+)\]\(([0-9a-f-]{1,64}|[0-9a-zA-Z_-]+)\)/gi;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(text)) !== null) {
    const rawName = match[1];
    const rawId = match[2];
    const matchedUser = userById.get(rawId) || userByName.get(rawName.toLowerCase());
    if (matchedUser) {
      if (!options?.callerId || matchedUser.id !== options.callerId) {
        mentionedIds.add(rawId || matchedUser.id);
      }
    }
  }

  // 2. Natural text matching: match @Name with word boundaries
  // Sort users by name length descending so multi-word full names match before first names
  const sortedUsers = [...eligibleUsers].sort((a, b) => (b.name?.length || 0) - (a.name?.length || 0));

  for (const user of sortedUsers) {
    if (!user.name || !user.id) continue;
    if (options?.callerId && user.id === options.callerId) continue;

    // Check full name e.g. @Priya Sharma
    const escapedFullName = user.name.replace(/[-[\]/{}()*+?.\\^$|]/g, '\\$&');
    const fullNameRegex = new RegExp(`(?:^|\\s)@${escapedFullName}(?=$|[\\s.,!?:;)'"\\]])`, 'i');
    if (fullNameRegex.test(text)) {
      mentionedIds.add(user.id);
      continue;
    }

    // Check email handle e.g. @priya from priya@example.com
    if (user.email) {
      const handle = user.email.split('@')[0];
      if (handle && handle.length >= 3) {
        const escapedHandle = handle.replace(/[-[\]/{}()*+?.\\^$|]/g, '\\$&');
        const handleRegex = new RegExp(`(?:^|\\s)@${escapedHandle}(?=$|[\\s.,!?:;)'"\\]])`, 'i');
        if (handleRegex.test(text)) {
          mentionedIds.add(user.id);
        }
      }
    }
  }

  return Array.from(mentionedIds);
}

/**
 * Formats a selected user into an explicit, durable mention token for storage.
 */
export function formatMentionToken(user: MentionUser): string {
  return `@[${user.name}](${user.id})`;
}

/**
 * Reusable React component that visually renders text containing mentions
 * without exposing internal UUIDs and preserving markdown elements.
 */
export const MentionText: React.FC<{
  text: string;
  style?: React.CSSProperties;
  className?: string;
  onMentionClick?: (name: string, userId?: string) => void;
}> = ({ text, style, className = '', onMentionClick }) => {
  if (!text) return null;

  // Pattern matches explicit tokens @[Name](uuid) or @Word mentions
  const pattern = /@\[([^\]]+)\]\(([0-9a-f-]{36})\)|(?:^|(?<=[\s(]))@([A-Za-z0-9_]+(?:\s+[A-Za-z0-9_]+)?)/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIndex = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    if (match[1] && match[2]) {
      // Explicit @[Name](uuid) token
      const name = match[1];
      const uuid = match[2];
      nodes.push(
        <span
          key={`m-${keyIndex++}`}
          onClick={onMentionClick ? () => onMentionClick(name, uuid) : undefined}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 2,
            background: 'color-mix(in oklab, var(--accent-gold-bright) 15%, transparent)',
            color: 'var(--atlas-navy)',
            fontWeight: 700,
            padding: '1px 6px',
            borderRadius: 4,
            border: '1px solid color-mix(in oklab, var(--accent-gold-bright) 30%, transparent)',
            cursor: onMentionClick ? 'pointer' : 'default',
            margin: '0 2px'
          }}
          title={`User Mention: ${name}`}
        >
          @{name}
        </span>
      );
    } else if (match[3]) {
      // Natural @Name match
      const name = match[3];
      nodes.push(
        <span
          key={`m-${keyIndex++}`}
          onClick={onMentionClick ? () => onMentionClick(name) : undefined}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 2,
            background: 'color-mix(in oklab, var(--accent-gold-bright) 15%, transparent)',
            color: 'var(--atlas-navy)',
            fontWeight: 700,
            padding: '1px 6px',
            borderRadius: 4,
            border: '1px solid color-mix(in oklab, var(--accent-gold-bright) 30%, transparent)',
            cursor: onMentionClick ? 'pointer' : 'default',
            margin: '0 2px'
          }}
        >
          @{name}
        </span>
      );
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return (
    <span className={`mention-rendered-text ${className}`} style={{ whiteSpace: 'pre-wrap', ...style }}>
      {nodes}
    </span>
  );
};
