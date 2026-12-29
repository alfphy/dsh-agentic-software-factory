/**
 * Factory page styles.
 *
 * The `--sf-*` aliases map the UI's surfaces and status colours onto DSH's
 * semantic tokens. DSH swaps the token values for light and dark appearance;
 * the factory has no theme toggle and never chooses a literal colour.
 */
export const factoryCss = `
.sf-root,
.sf-modal-backdrop {
  --sf-bg: var(--dsw-alias-bg-base);
  --sf-panel: var(--dsw-alias-bg-layer-1);
  --sf-panel-2: var(--dsw-alias-bg-layer-2);
  --sf-panel-3: var(--dsw-alias-bg-layer-3);
  --sf-border: var(--dsw-alias-border-l1);
  --sf-border-strong: var(--dsw-alias-border-l2);
  --sf-border-stronger: var(--dsw-alias-border-l3);
  --sf-border-input: var(--dsw-alias-border-l3);
  --sf-text: var(--dsw-alias-label-primary);
  --sf-text-2: var(--dsw-alias-label-secondary);
  --sf-text-3: var(--dsw-alias-label-tertiary);
  --sf-text-4: var(--dsw-alias-label-caption);
  --sf-accent: var(--dsw-alias-brand-primary);
  --sf-primary-fill: var(--dsw-alias-button-primary-fill);
  --sf-primary-hover: var(--dsw-alias-button-primary-hover);
  --sf-on-primary: var(--dsw-alias-label-primary-foreground);
  --sf-focus: var(--dsw-alias-state-business-primary);
  --sf-topbar: var(--dsw-specific-sidebar-fill);
  --sf-mask: var(--dsw-alias-bg-mask-1);
  --sf-status-running: var(--dsw-alias-state-business-primary);
  --sf-status-awaiting: var(--dsw-alias-state-warn-primary);
  --sf-status-done: var(--dsw-alias-state-success-primary);
  --sf-status-failed: var(--dsw-alias-state-error-primary);
  --sf-mono: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace);
}

.sf-root {
  box-sizing: border-box;
  height: 100%;
  min-height: 100%;
  overflow: hidden;
  background: var(--sf-bg);
  color: var(--sf-text);
  font-family: inherit;
  container-type: inline-size;
}

.sf-root *,
.sf-root *::before,
.sf-root *::after { box-sizing: border-box; }

.sf-shell {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 100%;
}

.sf-topbar {
  display: flex;
  align-items: center;
  gap: 20px;
  flex: none;
  padding: 10px 24px;
  border-bottom: 1px solid var(--sf-border);
  background: var(--sf-topbar);
}

[data-platform=darwin] .sf-topbar {
  padding-top: calc(10px + var(--dsh-frame-top-clearance, 0px));
}

.sf-topbar-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
  min-width: 0;
  padding: 2px 4px;
}

.sf-topbar-actions {
  flex: none;
  width: 240px;
  min-width: 0;
  margin-left: auto;
}

.sf-topbar .sf-select {
  min-height: 48px;
  padding: 6px 10px;
}

.sf-topbar .sf-select-mark {
  width: 32px;
  height: 32px;
  border-radius: 9px;
}

.sf-brand-name {
  overflow: hidden;
  color: var(--sf-text);
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
}

.sf-page {
  width: 100%;
  max-width: 1240px;
  min-height: 100%;
  margin: 0 auto;
  padding: 28px 32px 32px;
  display: flex;
  flex-direction: column;
}

.sf-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px 24px;
}

.sf-header-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
}

.sf-heading { min-width: 0; }

.sf-brand-mark {
  display: inline-flex;
  flex: none;
  color: var(--sf-accent);
}

.sf-title {
  margin: 0;
  color: var(--sf-text);
  font-size: 32px;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: -0.035em;
}

.sf-subtitle {
  max-width: 60ch;
  margin: 8px 0 0;
  color: var(--sf-text-2);
  font-size: 14px;
  line-height: 1.5;
}

.sf-body { margin-top: 22px; }

.sf-panel,
.sf-empty {
  border: 1px solid var(--sf-border);
  border-radius: 18px;
  background: var(--sf-panel);
}

.sf-panel {
  min-width: 0;
  padding: 24px;
}

.sf-panel-state { max-width: 760px; }

.sf-panel-title-block { min-width: 0; }

.sf-panel-label {
  display: block;
  margin-bottom: 6px;
  color: var(--sf-text-2);
  font-size: 12px;
  font-weight: 500;
  line-height: 16px;
}

.sf-panel-title {
  margin: 0;
  color: var(--sf-text);
  font-size: 21px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.sf-panel-text {
  max-width: 60ch;
  margin: 14px 0 0;
  color: var(--sf-text-2);
  font-size: 13px;
  line-height: 1.55;
}

.sf-empty {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  max-width: 760px;
  padding: 22px 24px;
}

.sf-empty-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 44px;
  height: 44px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel-2);
  color: var(--sf-text-2);
}

.sf-empty-copy { min-width: 0; }

.sf-empty-title {
  margin: 0;
  color: var(--sf-text);
  font-size: 16px;
  font-weight: 600;
  line-height: 1.35;
}

.sf-empty-text {
  max-width: 56ch;
  margin: 6px 0 0;
  color: var(--sf-text-2);
  font-size: 13px;
  line-height: 1.55;
}

.sf-select-wrap {
  position: relative;
  width: 100%;
}

.sf-select {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 56px;
  padding: 8px 12px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel);
  color: var(--sf-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.sf-select:hover {
  border-color: var(--sf-border-strong);
  background: var(--sf-panel-2);
}

.sf-select:focus-visible {
  outline: 2px solid var(--sf-accent);
  outline-offset: 2px;
}

.sf-select-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 34px;
  height: 34px;
  border: 1px solid var(--sf-border);
  border-radius: 10px;
  background: var(--sf-panel-2);
  color: var(--sf-text-2);
}

.sf-select-copy {
  display: flex;
  flex-direction: column;
  flex: 1;
  gap: 2px;
  min-width: 0;
}

.sf-select-label {
  color: var(--sf-text-2);
  font-size: 11.5px;
  font-weight: 500;
  line-height: 15px;
}

.sf-select-value {
  overflow: hidden;
  color: var(--sf-text);
  font-size: 14px;
  font-weight: 500;
  line-height: 19px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.sf-select-chevron {
  display: inline-flex;
  flex: none;
  color: var(--sf-text-2);
}

.sf-nav {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.sf-nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
  height: 40px;
  padding: 0 14px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--sf-text-2);
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  text-align: center;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease;
}

.sf-nav-item:hover {
  background: var(--sf-panel-2);
  color: var(--sf-text);
}

.sf-nav-item.is-active {
  background: var(--sf-panel-2);
  color: var(--sf-text);
}

.sf-nav-item:focus-visible {
  outline: 2px solid var(--sf-accent);
  outline-offset: 2px;
}

.sf-nav-icon {
  display: inline-flex;
  flex: none;
  color: var(--sf-text-2);
}

.sf-nav-item.is-active .sf-nav-icon { color: var(--sf-accent); }

.sf-nav-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-layout {
  display: grid;
  grid-template-columns: minmax(280px, 320px) minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}

.sf-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.sf-rail-heading {
  margin: 0;
  color: var(--sf-text);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.sf-card {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  width: 100%;
  padding: 16px;
  border: 1px solid var(--sf-border);
  border-radius: 16px;
  background: var(--sf-panel);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.sf-card:hover {
  border-color: var(--sf-border-strong);
  background: var(--sf-panel-2);
}

.sf-card.is-selected {
  border-color: var(--sf-border-stronger);
  background: var(--sf-panel-2);
}

.sf-card:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.sf-card-ref {
  color: var(--sf-text-3);
  font-family: var(--sf-mono);
  font-size: 11.5px;
  letter-spacing: 0.01em;
  white-space: nowrap;
}

.sf-card-title {
  color: var(--sf-text);
  font-size: 15px;
  font-weight: 550;
  line-height: 1.35;
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
}

.sf-card-title-line {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.sf-card-title-text {
  color: var(--sf-text);
  font-size: 15px;
  font-weight: 550;
  line-height: 1.35;
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
}

.sf-meta-sep { color: var(--sf-text-4); }

.sf-card-desc {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: var(--sf-text-2);
  font-size: 13px;
  line-height: 1.5;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.sf-card-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
  color: var(--sf-text-3);
  font-size: 12.5px;
  line-height: 1.4;
}

.sf-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 24px;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--sf-panel-2);
  color: var(--sf-text-2);
  font-size: 12px;
  font-weight: 550;
  line-height: 1.2;
  white-space: nowrap;
}

.sf-status::before {
  content: "";
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: currentColor;
}

.sf-status.is-queued { color: var(--sf-text-2); }

.sf-status.is-running {
  color: var(--sf-status-running);
  background: color-mix(in srgb, var(--sf-status-running) 14%, transparent);
}

.sf-status.is-awaiting {
  color: var(--sf-status-awaiting);
  background: color-mix(in srgb, var(--sf-status-awaiting) 14%, transparent);
}

.sf-status.is-done {
  color: var(--sf-status-done);
  background: color-mix(in srgb, var(--sf-status-done) 14%, transparent);
}

.sf-status.is-failed,
.sf-status.is-cancelled {
  color: var(--sf-status-failed);
  background: color-mix(in srgb, var(--sf-status-failed) 12%, transparent);
}

.sf-status.is-blocked {
  color: var(--sf-status-failed);
  background: color-mix(in srgb, var(--sf-status-failed) 8%, transparent);
}

.sf-status.is-running::before,
.sf-status.is-awaiting::before { animation: sf-breathe 1.9s ease-in-out infinite; }

.sf-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 36px;
  padding: 0 14px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: transparent;
  color: var(--sf-text);
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}

.sf-btn:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.sf-btn-primary {
  background: var(--sf-primary-fill);
  color: var(--sf-on-primary);
}

.sf-btn-primary:hover:not(:disabled) { background: var(--sf-primary-hover); }

.sf-btn-secondary {
  border-color: var(--sf-border);
  background: var(--sf-panel-2);
  color: var(--sf-text);
}

.sf-btn-secondary:hover:not(:disabled) {
  border-color: var(--sf-border-strong);
  background: var(--sf-panel-3);
}

.sf-btn-block { width: 100%; }

.sf-kicker {
  margin: 0;
  color: var(--sf-text-3);
  font-size: 12.5px;
  line-height: 1.4;
}

.sf-mono { font-family: var(--sf-mono); }

.sf-detail-head { min-width: 0; }

.sf-detail-title {
  margin: 5px 0 0;
  color: var(--sf-text);
  font-size: 21px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.sf-detail-body { padding-top: 16px; }

.sf-work-item-desc {
  margin: 0;
  color: var(--sf-text-2);
  font-size: 14px;
  line-height: 1.65;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.sf-panel-foot {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--sf-border);
}

.sf-hint {
  margin: 8px 0 0;
  color: var(--sf-text-3);
  font-size: 12.5px;
  line-height: 1.5;
}

.sf-error {
  margin: 8px 0 0;
  color: var(--sf-status-failed);
  font-size: 12.5px;
  line-height: 1.5;
}

.sf-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 24px;
  background: var(--sf-mask);
}

.sf-modal-backdrop *,
.sf-modal-backdrop *::before,
.sf-modal-backdrop *::after { box-sizing: border-box; }

.sf-modal {
  width: min(720px, 100%);
  max-height: 100%;
  overflow-y: auto;
  padding: 24px;
  box-shadow: 0 24px 80px color-mix(in srgb, var(--sf-text) 18%, transparent);
}

.sf-modal-sm { width: min(560px, 100%); }

.sf-modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--sf-border);
}

.sf-modal-head > div { min-width: 0; }

.sf-modal-head-copy { min-width: 0; }

.sf-modal-head-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
}

.sf-modal-title {
  margin: 0;
  color: var(--sf-text);
  font-size: 21px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.02em;
}

.sf-modal-sub {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  margin: 4px 0 0;
  color: var(--sf-text-2);
  font-size: 13px;
  line-height: 1.45;
}

.sf-modal-sub-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-modal-close {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex: none;
  border: 1px solid var(--sf-border);
  border-radius: 8px;
  background: var(--sf-panel-2);
  color: var(--sf-text-2);
  cursor: pointer;
  transition: border-color 0.16s ease, color 0.16s ease, background-color 0.16s ease;
}

.sf-modal-close:hover {
  border-color: var(--sf-border-strong);
  background: var(--sf-panel-3);
  color: var(--sf-text);
}

.sf-modal-close:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-modal-close svg {
  display: block;
  width: 14px;
  height: 14px;
}

.sf-run-chip {
  display: inline-flex;
  align-items: center;
  flex: none;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--sf-border);
  border-radius: 999px;
  background: var(--sf-panel-2);
  color: var(--sf-text-2);
  font-size: 12px;
  white-space: nowrap;
}

.sf-modal-hint { margin-top: 14px; }

.sf-modal-foot {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.sf-form-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-top: 18px;
}

.sf-field { min-width: 0; }

.sf-field-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}

.sf-field-label {
  margin: 0;
  color: var(--sf-text-2);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
}

.sf-field > .sf-field-label {
  display: block;
  margin-bottom: 8px;
}

.sf-field-hint {
  color: var(--sf-text-3);
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
}

.sf-field-help {
  margin: 8px 0 0;
  color: var(--sf-text-3);
  font-size: 12.5px;
  line-height: 1.5;
}

.sf-template-confirm {
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel-2);
}

.sf-template-confirm-text {
  margin: 0;
  color: var(--sf-text-2);
  font-size: 12.5px;
  line-height: 1.5;
}

.sf-template-confirm-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 10px;
}

.sf-input {
  width: 100%;
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--sf-border-input);
  border-radius: 12px;
  outline: none;
  background: var(--sf-panel-3);
  color: var(--sf-text);
  font: inherit;
  font-size: 14px;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.sf-input::placeholder { color: var(--sf-text-3); }

.sf-input:hover { border-color: var(--sf-border-strong); }

.sf-input:focus {
  border-color: var(--sf-focus);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--sf-focus) 28%, transparent);
}

.sf-textarea {
  height: auto;
  min-height: 84px;
  padding: 8px 12px;
  line-height: 22px;
  resize: vertical;
}

.sf-session-dropdown { position: relative; }

.sf-session-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  min-height: 42px;
  padding: 8px 12px;
  border: 1px solid var(--sf-border-input);
  border-radius: 12px;
  background: var(--sf-panel-3);
  color: var(--sf-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.16s ease, background-color 0.16s ease;
}

.sf-session-trigger:hover { border-color: var(--sf-border-strong); }

.sf-session-trigger:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-session-trigger.is-open { border-color: var(--sf-border-strong); }

.sf-session-trigger.is-invalid { border-color: var(--sf-status-failed); }

.sf-session-trigger-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.sf-session-trigger-value {
  overflow: hidden;
  color: var(--sf-text);
  font-size: 14px;
  line-height: 19px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-session-trigger-chevron {
  display: inline-flex;
  flex: none;
  color: var(--sf-text-2);
  transition: transform 0.16s ease;
}

.sf-session-trigger.is-open .sf-session-trigger-chevron { transform: rotate(180deg); }

.sf-session-menu {
  position: absolute;
  z-index: 4;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: min(300px, 50vh);
  padding: 8px;
  border: 1px solid var(--sf-border-strong);
  border-radius: 12px;
  background: var(--sf-panel-2);
  box-shadow: 0 14px 36px color-mix(in srgb, var(--sf-text) 14%, transparent);
  overflow-y: auto;
}

.sf-session-search { margin-bottom: 0; }

.sf-session-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sf-session-menu-note {
  margin: 0;
  padding: 2px 4px;
  color: var(--sf-text-3);
  font-size: 12px;
  line-height: 1.5;
}

.sf-session-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-height: 34px;
  padding: 6px 10px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--sf-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.sf-session-option:hover:not(:disabled) { background: var(--sf-panel-3); }

.sf-session-option[aria-selected="true"] {
  border-color: var(--sf-border-strong);
  background: var(--sf-panel-3);
}

.sf-session-option:disabled {
  cursor: not-allowed;
  opacity: 0.68;
}

.sf-session-option:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-session-option-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.sf-session-option-title {
  overflow: hidden;
  color: inherit;
  font-size: 13.5px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-session-option-meta {
  flex: none;
  color: var(--sf-text-3);
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
}

.sf-session-badge {
  flex: none;
  padding: 1px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--sf-status-running) 14%, transparent);
  color: var(--sf-status-running);
  font-size: 11px;
  line-height: 1.5;
  white-space: nowrap;
}

.sf-template-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.sf-template-option {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-height: 60px;
  padding: 10px 12px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel-2);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.sf-template-option:hover {
  border-color: var(--sf-border-strong);
  background: var(--sf-panel-3);
}

.sf-template-option[aria-pressed="true"] {
  border-color: var(--sf-border-stronger);
  background: var(--sf-panel-3);
}
}

.sf-template-option:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-template-name {
  color: var(--sf-text);
  font-size: 14px;
  font-weight: 550;
  line-height: 1.3;
}

.sf-template-meta {
  color: var(--sf-text-3);
  font-size: 12px;
  line-height: 1.4;
}

.sf-template-option[aria-pressed="true"] .sf-template-meta { color: var(--sf-text-2); }

.sf-template-check {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 16px;
  height: 16px;
  color: var(--sf-accent);
  opacity: 0;
  transition: opacity 0.16s ease;
}

.sf-template-check svg {
  display: block;
  width: 100%;
  height: 100%;
}

.sf-template-option[aria-pressed="true"] .sf-template-check { opacity: 1; }

.sf-stage-path {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-top: 10px;
  color: var(--sf-text-3);
  font-size: 12px;
  line-height: 1.5;
}

.sf-stage-path-arrow { color: var(--sf-text-4); }

.sf-segmented {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: color-mix(in srgb, var(--sf-text) 6%, transparent);
}

.sf-seg {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--sf-text-2);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease;
}

.sf-seg:hover:not(:disabled):not([aria-pressed="true"]) {
  background: color-mix(in srgb, var(--sf-text) 8%, transparent);
  color: var(--sf-text);
}

.sf-seg[aria-pressed="true"] {
  border-color: var(--sf-primary-fill);
  background: var(--sf-primary-fill);
  color: var(--sf-on-primary);
  font-weight: 600;
  box-shadow: 0 1px 2px color-mix(in srgb, var(--sf-text) 20%, transparent);
}

.sf-seg-check {
  display: inline-flex;
  flex: none;
  width: 14px;
  height: 14px;
  opacity: 0;
  transition: opacity 0.16s ease;
}

.sf-seg-check svg {
  display: block;
  width: 100%;
  height: 100%;
}

.sf-seg[aria-pressed="true"] .sf-seg-check { opacity: 1; }

.sf-seg:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-run-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--sf-border);
}

.sf-run-head-copy { min-width: 0; }

.sf-run-heading {
  margin: 5px 0 0;
  color: var(--sf-text);
  font-size: 21px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.sf-run-head-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}

.sf-pipeline-block { padding-top: 18px; }

.sf-block-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.sf-block-title {
  margin: 0;
  color: var(--sf-text-2);
  font-size: 13px;
  font-weight: 500;
}

.sf-block-meta {
  color: var(--sf-text-3);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}

.sf-pipeline {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-top: 12px;
  padding: 4px;
  border-radius: 12px;
  background: var(--sf-panel-2);
}

.sf-stage-step {
  flex: 1 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 38px;
  padding: 0 10px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--sf-text-2);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease;
}

.sf-stage-step:hover {
  background: color-mix(in srgb, var(--sf-text) 8%, transparent);
  color: var(--sf-text);
}

.sf-stage-step[aria-pressed="true"] {
  background: var(--sf-panel-3);
  color: var(--sf-text);
}

.sf-stage-step:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-step-mark {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  flex: none;
  border: 1.5px solid var(--sf-border-strong);
  border-radius: 50%;
  color: var(--sf-text-3);
}

.sf-step-mark svg {
  display: block;
  width: 10px;
  height: 10px;
}

.sf-stage-step.is-done .sf-step-mark {
  color: var(--sf-status-done);
  border-color: color-mix(in srgb, var(--sf-status-done) 45%, transparent);
  background: color-mix(in srgb, var(--sf-status-done) 14%, transparent);
}

.sf-stage-step.is-running .sf-step-mark {
  border-color: color-mix(in srgb, var(--sf-status-running) 45%, transparent);
}

.sf-stage-step.is-running .sf-step-mark::after {
  content: "";
  display: block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--sf-status-running);
  animation: sf-breathe 1.7s ease-in-out infinite;
}

.sf-stage-step.is-awaiting .sf-step-mark {
  border-color: color-mix(in srgb, var(--sf-status-awaiting) 45%, transparent);
  background: color-mix(in srgb, var(--sf-status-awaiting) 14%, transparent);
}

.sf-stage-step.is-awaiting .sf-step-mark::after {
  content: "";
  display: block;
  width: 5px;
  height: 5px;
  border-radius: 1px;
  background: var(--sf-status-awaiting);
}

.sf-stage-step.is-queued { color: var(--sf-text-3); }

.sf-stage-step.is-queued .sf-step-mark::after {
  content: "";
  display: block;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--sf-text-4);
}

.sf-stage-step.is-failed .sf-step-mark,
.sf-stage-step.is-cancelled .sf-step-mark,
.sf-stage-step.is-blocked .sf-step-mark {
  color: var(--sf-status-failed);
  border-color: color-mix(in srgb, var(--sf-status-failed) 45%, transparent);
}

.sf-stage-area {
  margin-top: 18px;
  padding-top: 18px;
  border-top: 1px solid var(--sf-border);
}

.sf-stage-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.sf-stage-head-copy { min-width: 0; }

.sf-stage-head > .sf-status {
  flex: none;
  margin-top: 2px;
}

.sf-stage-title {
  margin: 5px 0 0;
  color: var(--sf-text);
  font-size: 20px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.025em;
}

.sf-stage-desc {
  max-width: 68ch;
  margin: 8px 0 0;
  color: var(--sf-text-2);
  font-size: 13.5px;
  line-height: 1.55;
}

.sf-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 16px;
  margin: 18px 0 0;
  padding: 14px 0;
  border-top: 1px solid var(--sf-border);
  border-bottom: 1px solid var(--sf-border);
}

.sf-session-fact {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-top: 18px;
  padding: 12px 14px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel-2);
}

.sf-session-fact-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.sf-session-fact-label {
  color: var(--sf-text-3);
  font-size: 11.5px;
  line-height: 1.4;
}

.sf-session-fact-title {
  overflow-wrap: anywhere;
  color: var(--sf-text);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.45;
}

.sf-session-fact-title.is-unavailable { color: var(--sf-text-3); }

.sf-session-fact-id {
  overflow-wrap: anywhere;
  color: var(--sf-text-3);
  font-size: 11.5px;
  line-height: 1.4;
}

.sf-session-open { flex: none; }

.sf-fact { min-width: 0; }

.sf-fact dt {
  margin: 0;
  color: var(--sf-text-3);
  font-size: 11.5px;
  line-height: 1.4;
}

.sf-fact dd {
  margin: 3px 0 0;
  overflow: hidden;
  color: var(--sf-text);
  font-size: 13.5px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-fact dd.sf-mono {
  font-family: var(--sf-mono);
  font-size: 12px;
  color: var(--sf-text-2);
}

.sf-note {
  margin: 18px 0 0;
  padding: 12px 14px;
  border: 1px dashed var(--sf-border-strong);
  border-radius: 12px;
  color: var(--sf-text-3);
  font-size: 12.5px;
  line-height: 1.5;
}

.sf-blocked {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
  padding: 10px 12px;
  border: 1px solid var(--sf-border-strong);
  border-radius: 12px;
  background: var(--sf-panel-2);
}

.sf-blocked-message {
  overflow-wrap: anywhere;
  color: var(--sf-text-2);
  font-size: 13px;
  line-height: 1.5;
}

.sf-run-detail {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.sf-section-title {
  margin: 0 0 10px;
  color: var(--sf-text-2);
  font-size: 13px;
  font-weight: 500;
}

.sf-attempts {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--sf-border);
}

.sf-attempt {
  padding: 12px 14px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel-2);
}

.sf-attempt + .sf-attempt { margin-top: 10px; }

.sf-attempt-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.sf-attempt-ref {
  color: var(--sf-text-3);
  font-size: 12px;
  line-height: 1.4;
}

.sf-attempt-failure {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.sf-failure-code { font-weight: 600; }

.sf-gates {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--sf-border);
}

.sf-gates-title {
  margin: 0 0 8px;
  color: var(--sf-text-3);
  font-size: 11.5px;
  font-weight: 500;
}

.sf-gate + .sf-gate { margin-top: 8px; }

.sf-gate-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.sf-gate-id {
  color: var(--sf-text-2);
  font-size: 12px;
  line-height: 1.4;
}

.sf-gate-type {
  color: var(--sf-text-3);
  font-size: 12px;
  line-height: 1.4;
}

.sf-gate-reasons {
  margin: 6px 0 0;
  padding-left: 18px;
  color: var(--sf-status-failed);
  font-size: 12.5px;
  line-height: 1.5;
}

.sf-artifacts {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--sf-border);
}

.sf-artifact-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.sf-artifact {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel-2);
}

.sf-artifact-name {
  color: var(--sf-text);
  font-size: 13px;
  line-height: 1.4;
}

.sf-artifact-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin: 0;
}

.sf-runs-view {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
}

.sf-runs-view > .sf-note,
.sf-runs-view > .sf-banner {
  margin: 0;
}

.sf-legacy-notice {
  margin: 0;
}

.sf-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border: 1px solid var(--sf-border-strong);
  border-radius: 12px;
  background: var(--sf-panel-2);
  color: var(--sf-text-2);
  font-size: 12.5px;
  line-height: 1.5;
}

@keyframes sf-breathe {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.38; }
}

/* Plan approval, task and role presentation. Required approval data must wrap,
   never ellipsize; the plan panel owns its own select sizing. */
.sf-plan-approval {
  margin-top: 16px;
  padding: 18px;
  border: 1px solid var(--sf-border);
  border-radius: 14px;
  background: var(--sf-panel-2);
}

.sf-plan-approval .sf-fact dd,
.sf-fact-wrap dd {
  overflow: visible;
  text-overflow: clip;
  white-space: normal;
  overflow-wrap: anywhere;
}

.sf-plan-tasks { margin-top: 14px; }

.sf-plan-role-list {
  display: grid;
  gap: 10px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.sf-plan-role {
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--sf-border);
  border-radius: 12px;
  background: var(--sf-panel);
}

.sf-plan-role-row {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 12px;
}

.sf-plan-role-name { font-weight: 600; }

.sf-plan-model {
  display: grid;
  flex: 1 1 220px;
  gap: 4px;
  min-width: 0;
}

.sf-plan-model .sf-select {
  width: 100%;
  height: auto;
  min-height: 34px;
  padding: 6px 30px 6px 10px;
}

.sf-plan-role-details { margin-top: 8px; }

.sf-plan-instructions-body {
  max-height: 280px;
  margin: 6px 0 0;
  padding: 10px;
  overflow: auto;
  border: 1px solid var(--sf-border);
  border-radius: 10px;
  background: var(--sf-panel-2);
  font: inherit;
  font-size: 12.5px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.sf-plan-role-error { margin: 8px 0 0; }
.sf-plan-acceptance { margin-top: 8px; }

.sf-plan-disapprove {
  display: grid;
  gap: 8px;
  margin-top: 12px;
}

.sf-attempts,
.sf-plan-tasks .sf-gate-reasons {
  margin: 0;
  padding-left: 0;
  list-style: none;
}

.sf-plan-progress-task .sf-facts { margin-top: 8px; }

.sf-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 12px 0;
  border-bottom: 1px solid var(--sf-border);
}

.sf-tab {
  padding: 8px 12px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  color: var(--sf-text-2);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.sf-tab:hover { color: var(--sf-text); }

.sf-tab.is-selected {
  border-bottom-color: var(--sf-accent);
  color: var(--sf-text);
  font-weight: 600;
}

.sf-tab:focus-visible {
  outline: 2px solid var(--sf-focus);
  outline-offset: 2px;
}

.sf-delivery-draft {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}

.sf-model-selector .sf-input { width: 100%; }

@container (max-width: 1040px) {
  .sf-layout { grid-template-columns: minmax(0, 1fr); }
}

@container (max-width: 820px) {
  .sf-topbar {
    flex-wrap: wrap;
    gap: 10px 16px;
    padding: 10px 20px;
  }
  .sf-main { flex: 1; }
  .sf-page { padding: 22px 20px 28px; }
  .sf-title { font-size: 28px; }
}

@container (max-width: 640px) {
  .sf-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: 12px;
  }
  .sf-run-head { flex-wrap: wrap; }
  .sf-run-head-actions { justify-content: flex-start; }
  .sf-modal-head { flex-wrap: wrap; }
}

@container (max-width: 560px) {
  .sf-topbar {
    gap: 10px;
    padding: 10px 16px;
  }
  .sf-nav {
    width: 100%;
  }
  .sf-nav-item {
    flex: 1;
    justify-content: center;
  }
  .sf-topbar-actions {
    width: 100%;
    margin-left: 0;
  }
  .sf-page { padding: 18px 16px 24px; }
  .sf-panel,
  .sf-empty { border-radius: 16px; }
  .sf-panel { padding: 18px; }
  .sf-empty { flex-direction: column; padding: 18px; }
  .sf-modal-backdrop { padding: 16px; }
  .sf-modal { padding: 18px; border-radius: 16px; }
  .sf-template-options { gap: 8px; }
  .sf-template-option { padding: 10px; }
  .sf-template-check { top: 8px; right: 8px; }
  .sf-stage-title { font-size: 19px; }
  .sf-session-fact { flex-wrap: wrap; }
  .sf-header-actions { width: 100%; }
  .sf-header-actions .sf-btn { width: 100%; }
}

@container (max-width: 360px) {
  .sf-brand-name { display: none; }
}

@media (prefers-reduced-motion: reduce) {
  .sf-select,
  .sf-nav-item,
  .sf-card,
  .sf-btn,
  .sf-template-option,
  .sf-seg,
  .sf-seg-check,
  .sf-stage-step,
  .sf-modal-close,
  .sf-session-option,
  .sf-session-trigger,
  .sf-session-trigger-chevron,
  .sf-input { transition: none; }
  .sf-status.is-running::before,
  .sf-status.is-awaiting::before,
  .sf-stage-step.is-running .sf-step-mark::after { animation: none; }
}

.sf-github-code {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 10px 0;
}

.sf-github-code code {
  font-family: var(--sf-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 20px;
  letter-spacing: 0.08em;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid var(--sf-border);
  background: var(--sf-panel-2);
  color: var(--sf-text);
}

.sf-github-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 280px;
  overflow-y: auto;
  margin: 8px 0;
}

.sf-github-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px;
  border-radius: 8px;
  border: 1px solid transparent;
  cursor: pointer;
}

.sf-github-row:hover { background: var(--sf-panel-2); }

.sf-github-row.is-selected {
  border-color: var(--sf-focus);
  background: var(--sf-panel-2);
}

.sf-github-row-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.sf-github-row-meta {
  color: var(--sf-text-3);
  font-size: 12px;
}

.sf-github-create,
.sf-github-confirm {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  margin-top: 8px;
  border: 1px solid var(--sf-border);
  border-radius: 10px;
  background: var(--sf-panel-2);
}
`
