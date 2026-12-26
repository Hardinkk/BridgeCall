import React from 'react';
import { Check, X } from 'lucide-react';

export const LANGUAGE_META = {
  en: { code: 'EN', label: 'English', locale: 'en-US', short: 'English' },
  ru: { code: 'RU', label: 'Russian', locale: 'ru-RU', short: 'Russian' },
};

export function makeId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function profileKey(roomId) {
  return `bridgecall:profile:${roomId}`;
}

export function readProfile(roomId) {
  try {
    const value = JSON.parse(sessionStorage.getItem(profileKey(roomId)) || 'null');
    return value?.name ? value : null;
  } catch {
    return null;
  }
}

export function saveProfile(roomId, profile) {
  try {
    sessionStorage.setItem(profileKey(roomId), JSON.stringify(profile));
    if (profile.name) localStorage.setItem('bridgecall:name', profile.name);
  } catch {
    // Storage can be unavailable in private browsing; the in-memory profile
    // still keeps the current call working.
  }
}

export function clearProfile(roomId) {
  try {
    sessionStorage.removeItem(profileKey(roomId));
  } catch {
    // no-op
  }
}

export function Logo({ compact = false, inverse = false }) {
  return (
    <div className={`brand ${compact ? 'brand-compact' : ''} ${inverse ? 'brand-inverse' : ''}`}>
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 40 40" fill="none">
          <path d="M7 10.5h15.5a6 6 0 0 1 6 6v2a6 6 0 0 1-6 6H17l-6 5v-5H7a6 6 0 0 1-6-6v-2a6 6 0 0 1 6-6Z" fill="currentColor" />
          <path d="M25 18h5a6 6 0 0 1 6 6v2a6 6 0 0 1-6 6h-1v5l-6-5h-3" fill="currentColor" opacity=".65" />
        </svg>
      </span>
      {!compact && <span className="brand-word">bridge<span>call</span></span>}
    </div>
  );
}

export function LanguagePill({ language = 'en', dark = false }) {
  const meta = LANGUAGE_META[language] || LANGUAGE_META.en;
  return (
    <span className={`language-pill ${dark ? 'language-pill-dark' : ''}`}>
      <span className="language-code">{meta.code}</span>
      <span>{meta.label}</span>
    </span>
  );
}

export function LanguageChoice({ value, onChange, label = 'Language you speak' }) {
  return (
    <div className="language-choice-wrap">
      <label className="field-label">{label}</label>
      <div className="language-choice" role="radiogroup" aria-label={label}>
        {Object.entries(LANGUAGE_META).map(([code, meta]) => (
          <button
            type="button"
            key={code}
            role="radio"
            aria-checked={value === code}
            className={`language-option ${value === code ? 'selected' : ''}`}
            onClick={() => onChange(code)}
          >
            <span className="language-option-code">{meta.code}</span>
            <span>
              <strong>{meta.label}</strong>
              <small>{code === 'en' ? 'English conversation' : 'Разговор на русском'}</small>
            </span>
            <span className="radio-dot">{value === code && <Check size={13} strokeWidth={3} />}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Avatar({ name = 'Guest', size = 'medium', className = '' }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'G';
  const palette = [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 4;
  return <span className={`avatar avatar-${size} avatar-palette-${palette} ${className}`}>{initials}</span>;
}

export function Toggle({ checked, onChange, label, description, disabled = false }) {
  return (
    <div className={`toggle-row ${disabled ? 'toggle-disabled' : ''}`}>
      <div>
        <div className="toggle-label">{label}</div>
        {description && <div className="toggle-description">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`toggle ${checked ? 'toggle-on' : ''}`}
        onClick={() => onChange(!checked)}
        disabled={disabled}
      >
        <span />
      </button>
    </div>
  );
}

export function Modal({ title, eyebrow, onClose, children, className = '' }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className={`modal ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <div>
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            <h2>{title}</h2>
          </div>
          <button className="icon-button modal-close" onClick={onClose} aria-label="Close dialog"><X size={20} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}

export function formatTime(timestamp) {
  if (!timestamp) return '';
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
