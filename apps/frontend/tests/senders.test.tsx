import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/services/api', () => ({ createSender: vi.fn(), listSenders: vi.fn() }));
import { SenderPicker } from '../src/components/SenderPicker';

describe('sender selection', () => {
  it('shows an actionable empty state and sender form without fetching services', () => {
    const html = renderToStaticMarkup(createElement(SenderPicker, { senders: [], value: '', onChange: vi.fn(), onSendersChanged: vi.fn() }));
    expect(html).toContain('No senders yet. Add your first sender');
    expect(html).toContain('Save sender');
    expect(html).toContain('configured Ethereal test SMTP account');
    expect(html).toContain('id="sender-email"');
  });
  it('renders owned options and an add control for an existing list', () => {
    const html = renderToStaticMarkup(createElement(SenderPicker, { senders: [{ id: 'owned', name: 'A', email: 'a@example.com' }], value: 'owned', onChange: vi.fn(), onSendersChanged: vi.fn() }));
    expect(html).toContain('value="owned"');
    expect(html).toContain('Add sender');
    expect(html).not.toContain('No senders yet');
  });
});
