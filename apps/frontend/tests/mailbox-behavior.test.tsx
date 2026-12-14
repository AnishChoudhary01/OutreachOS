import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { parseRecipients } from '../src/utils/recipients';
import { EmailTable } from '../src/components/EmailTable';
import { StatusBadge } from '../src/components/ui';
describe('recipient lists and accessible mailbox states', () => {
  it('handles BOM, quoted commas, header names, case and duplicate email addresses', () => { expect(parseRecipients('\uFEFFName,Email Address\r\n"Brown, Oliver",ONE@example.test\r\nSarah,two@example.test\r\nDuplicate,one@example.test')).toMatchObject({ valid: ['one@example.test', 'two@example.test'], invalid: [], duplicates: 1, malformed: false }); });
  it('handles quoted multiline fields and escaped quotes outside the recipient column', () => { expect(parseRecipients('Name,Email\n"Oliver\n""Brown""",oliver@example.test')).toMatchObject({ valid: ['oliver@example.test'], invalid: [], malformed: false }); });
  it('reports unclosed CSV quotes and invalid addresses without scheduling them', () => { expect(parseRecipients('Email\n"broken')).toMatchObject({ malformed: true, valid: [] }); expect(parseRecipients('valid@example.test;invalid;valid@example.test')).toMatchObject({ valid: ['valid@example.test'], invalid: ['invalid'], duplicates: 1 }); });
  it('supports an empty list and text files with whitespace', () => { expect(parseRecipients('')).toMatchObject({ valid: [], invalid: [] }); expect(parseRecipients(' ONE@example.test\n two@example.test ')).toMatchObject({ valid: ['one@example.test', 'two@example.test'] }); });
  it('reports CSV records with a missing email column instead of silently dropping them', () => { const parsed = parseRecipients('Name,Email\nMissing\nEmpty,\nValid,valid@example.test'); expect(parsed.valid).toEqual(['valid@example.test']); expect(parsed.invalid).toEqual(['Missing email in row 2', 'Missing email in row 3']); });
  it('keeps uncertain, failed and successful delivery labels distinct', () => { const values = ['uncertain','failed','sent'].map((status)=>renderToStaticMarkup(createElement(StatusBadge,{status}))); expect(values[0]).toContain('Uncertain - review required'); expect(values[1]).toContain('Failed'); expect(values[2]).toContain('Sent'); });
  it('labels a deferred scheduled row without classifying it as failed', () => { const html = renderToStaticMarkup(createElement(EmailTable,{ items:[{id:'one',recipientEmail:'owner@example.test',subject:'Subject',scheduledTime:'2026-12-13T10:00:00Z',nextAttemptAt:'2026-12-13T12:00:00Z',status:'scheduled'}], loading:false,error:null })); expect(html).toContain('Deferred'); expect(html).toContain('2026-12-13T12:00:00Z'); expect(html).not.toContain('Failed'); });
  it('distinguishes empty folders, empty search and unavailable service', () => { const state = (props: object) => renderToStaticMarkup(createElement(EmailTable,{items:[],loading:false,error:null,...props})); expect(state({})).toContain('Nothing scheduled yet'); expect(state({searching:true})).toContain('No matching emails'); expect(state({error:'Search unavailable'})).toContain('role="alert"'); });
});
