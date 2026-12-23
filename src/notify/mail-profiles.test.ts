import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MailProfiles } from './mail-profiles.ts';
import type { SmtpMailProfile, SmtpSettingsInput } from './notify.models.ts';

const stored: SmtpMailProfile = { host: 'smtp.example.com', port: 587, secure: false, user: 'bot', password: 'stored', from: 'Bot <bot@example.com>' };
const input = (changes: Partial<SmtpSettingsInput>): SmtpSettingsInput => {
  const { password: _password, ...rest } = stored;
  return { ...rest, ...changes };
};

describe('MailProfiles', () => {
  it('keeps the stored password when the host stays the same', () => {
    assert.equal(MailProfiles.mergeSmtp(input({ port: 465, host: 'SMTP.example.com' }), stored).password, 'stored');
  });

  it('never sends the stored password to a new host', () => {
    const merged = MailProfiles.mergeSmtp(input({ host: 'smtp.attacker.example' }), stored);
    assert.equal(merged.password, '');
    assert.deepEqual(MailProfiles.smtpProblems(merged).map((p) => p.path), ['smtp.password']);
  });

  it('takes the password entered for a new host', () => {
    assert.equal(MailProfiles.mergeSmtp(input({ host: 'smtp.new.example', password: 'fresh' }), stored).password, 'fresh');
  });
});
