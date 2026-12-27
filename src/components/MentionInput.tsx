import React, { useState, useEffect, useRef, useCallback } from 'react';
import { usersService } from '../services/usersService';
import { Person } from '../data/atlasData';
import { User, AtSign } from 'lucide-react';
import { MentionUser, extractMentions, formatMentionToken, MentionText } from '../lib/mentions';

export type { MentionUser };
export { extractMentions, formatMentionToken, MentionText };

export interface MentionInputProps {
  value: string;
  onChange: (val: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  disabled?: boolean;
  rows?: number;
  className?: string;
  style?: React.CSSProperties;
  /** Offer only these people. Without it, everyone in the company. */
  people?: MentionUser[];
}

export const MentionInput: React.FC<MentionInputProps> = ({
  value,
  onChange,
  onSubmit,
  placeholder = 'Write a comment… type @ to mention colleagues',
  disabled = false,
  rows = 3,
  className = 'form-input',
  style,
  people
}) => {
  const [directory, setDirectory] = useState<MentionUser[]>([]);
  const users = people ?? directory;
  const useDirectory = !people;
  const [filteredUsers, setFilteredUsers] = useState<MentionUser[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [dropdownIndex, setDropdownIndex] = useState(0);
  const [mentionQuery, setMentionQuery] = useState('');
  const [cursorPos, setCursorPos] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Load directory of active users once
  useEffect(() => {
    if (!useDirectory) return;
    let mounted = true;
    usersService.getPeopleDirectory()
      .then((list) => {
        if (mounted) {
          setDirectory((list || []).map((p: Person) => ({
            id: p.id,
            name: p.name,
            email: p.email,
            avatar: p.avatar,
            role: p.role
          })));
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [useDirectory]);

  // Detect @ mention trigger as user types
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const pos = e.target.selectionStart || 0;
    setCursorPos(pos);
    onChange(val);

    // Look back from cursor to see if we are in an @mention query
    const textBeforeCursor = val.slice(0, pos);
    const lastAtIndex = textBeforeCursor.lastIndexOf('@');

    if (lastAtIndex !== -1) {
      const charBeforeAt = lastAtIndex > 0 ? textBeforeCursor[lastAtIndex - 1] : ' ';
      // Ensure @ is at start of line or preceded by whitespace
      if (/[\s\n(]/.test(charBeforeAt) || lastAtIndex === 0) {
        const query = textBeforeCursor.slice(lastAtIndex + 1);
        // Only trigger if query doesn't contain spaces or newlines
        if (!/[\s\n]/.test(query)) {
          setMentionQuery(query.toLowerCase());
          const matches = users.filter((u) =>
            u.name.toLowerCase().includes(query.toLowerCase()) ||
            (u.email && u.email.toLowerCase().includes(query.toLowerCase()))
          ).slice(0, 6);

          setFilteredUsers(matches);
          setShowDropdown(matches.length > 0);
          setDropdownIndex(0);
          return;
        }
      }
    }

    setShowDropdown(false);
  };

  const insertMention = useCallback((user: MentionUser) => {
    const textBeforeCursor = value.slice(0, cursorPos);
    const lastAtIndex = textBeforeCursor.lastIndexOf('@');
    if (lastAtIndex === -1) return;

    const before = value.slice(0, lastAtIndex);
    const after = value.slice(cursorPos);
    const inserted = `@[${user.name}](${user.id}) `;
    const newVal = `${before}${inserted}${after}`;

    onChange(newVal);
    setShowDropdown(false);

    // Set cursor position after the inserted mention
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        const nextPos = before.length + inserted.length;
        textareaRef.current.setSelectionRange(nextPos, nextPos);
      }
    }, 0);
  }, [value, cursorPos, onChange]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showDropdown && filteredUsers.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setDropdownIndex((prev) => (prev + 1) % filteredUsers.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setDropdownIndex((prev) => (prev - 1 + filteredUsers.length) % filteredUsers.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const target = filteredUsers[dropdownIndex];
        if (target) insertMention(target);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowDropdown(false);
        return;
      }
    }

    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && onSubmit) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <textarea
        ref={textareaRef}
        value={value}
        onChange={handleInputChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        disabled={disabled}
        rows={rows}
        className={`atlas-textarea ${className || ''}`}
        style={{ width: '100%', resize: 'vertical', minHeight: 72, fontSize: 13.5, lineHeight: 1.5, ...style }}
      />

      {/* Autocomplete Mention Popover */}
      {showDropdown && filteredUsers.length > 0 && (
        <div
          ref={dropdownRef}
          className="atlas-card"
          style={{
            position: 'absolute',
            bottom: '100%',
            left: 0,
            marginBottom: 6,
            width: '100%',
            maxWidth: 320,
            maxHeight: 220,
            overflowY: 'auto',
            zIndex: 100,
            padding: '6px 0',
            boxShadow: '0 10px 25px rgba(0,0,0,0.15)',
            border: '1px solid var(--atlas-grey)',
            background: 'var(--atlas-white)'
          }}
        >
          <div style={{ padding: '4px 12px 6px', fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--atlas-text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
            <AtSign size={12} />
            <span>Mention colleague</span>
          </div>
          {filteredUsers.map((u, i) => (
            <div
              key={u.id}
              onClick={() => insertMention(u)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '7px 12px',
                cursor: 'pointer',
                background: i === dropdownIndex ? 'color-mix(in oklab, var(--accent-gold-bright) 12%, transparent)' : 'transparent',
                transition: 'background 0.15s ease'
              }}
              onMouseEnter={() => setDropdownIndex(i)}
            >
              {u.avatar ? (
                <img
                  src={u.avatar}
                  alt={u.name}
                  style={{ width: 24, height: 24, borderRadius: '50%', objectFit: 'cover' }}
                />
              ) : (
                <div style={{ width: 24, height: 24, borderRadius: '50%', background: 'var(--atlas-navy)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--atlas-white)' }}>
                  <User size={12} />
                </div>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {u.name}
                </div>
                {u.role && (
                  <div style={{ fontSize: 10.5, color: 'var(--atlas-text-secondary)', textTransform: 'capitalize' }}>
                    {u.role.replace('_', ' ')}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
