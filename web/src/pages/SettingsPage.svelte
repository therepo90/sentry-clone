<script lang="ts">
  import Crumbs from '../components/Crumbs.svelte';
  import Loading from '../components/Loading.svelte';
  import SmtpForm from '../components/SmtpForm.svelte';
  import TestMail from '../components/TestMail.svelte';
  import { api } from '../lib/api.ts';
  import type { MailSettings, SmtpInput } from '../lib/api.models.ts';
  import { errorMessage, fieldProblems, parseEmails, smtpInput } from '../lib/forms.ts';
  import { when } from '../lib/format.ts';
  import type { FieldProblem } from '../lib/http-api.ts';

  let settings = $state<MailSettings | null>(null);
  let loadError = $state<unknown>(null);
  let recipients = $state('');
  let smtp = $state<SmtpInput>(smtpInput(null));
  let prefix = $state('');
  let busy = $state(false);
  let saved = $state(false);
  let error = $state('');
  let problems = $state<FieldProblem[]>([]);

  const recipientProblems = $derived(problems.filter((p) => p.path.startsWith('recipients')));

  function fill(s: MailSettings): void {
    settings = s;
    recipients = s.recipients.join('\n');
    smtp = smtpInput(s.smtp);
    prefix = s.subjectPrefix;
  }

  $effect(() => {
    api.mailSettings().then(fill, (e: unknown) => (loadError = e));
  });

  async function save(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    busy = true;
    saved = false;
    error = '';
    problems = [];
    try {
      fill(await api.saveMailSettings({ recipients: parseEmails(recipients), smtp: { ...smtp, host: smtp.host.trim() }, subjectPrefix: prefix }));
      saved = true;
    } catch (err) {
      problems = fieldProblems(err);
      error = problems.length ? 'Some fields need attention - see below.' : errorMessage(err);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>Settings - LightyErrors</title></svelte:head>

<Crumbs items={[{ label: 'Settings' }]} />
<div class="page-head">
  <div>
    <h1>Settings</h1>
    <p class="lede">Who gets alert e-mails and how they are sent - one place for every project.</p>
  </div>
</div>

{#if !settings}
  <Loading error={loadError} />
{:else}
  <form class="stack" onsubmit={save}>
    {#if saved}<p class="notice ok" role="status">Saved. New alerts use these settings.</p>{/if}
    {#if error}<p class="notice bad" role="alert">{error}</p>{/if}

    <section class="panel">
      <h2>Alert e-mails</h2>
      <p class="sub">One e-mail per new issue of any project (and one when a resolved issue comes back). Repeats are only counted.</p>
      <label class="field" for="recipients">
        <span>Send alerts to</span>
        <textarea id="recipients" class="input" class:invalid={recipientProblems.length} rows="3" bind:value={recipients} placeholder="dev@example.com&#10;ops@example.com"></textarea>
        <span class="hint">One address per line. Empty = no e-mails.</span>
        {#each recipientProblems as p, i (i)}<span class="error">{p.message}</span>{/each}
      </label>
      <label class="field" for="subject-prefix">
        <span>Subject prefix</span>
        <input id="subject-prefix" class="input" bind:value={prefix} maxlength="60" placeholder="e.g. ACME" />
        <span class="hint">Put in front of every subject: "{prefix ? `${prefix} ` : ''}[shop] New issue: …"</span>
      </label>
    </section>

    <section class="panel">
      <h2>SMTP server</h2>
      <p class="sub">
        {#if settings.delivery === 'smtp'}
          Alerts go out through this server{settings.source === 'app' && settings.updatedAt ? ` (saved ${when(settings.updatedAt)})` : ''}.
        {:else}
          No SMTP server set here - alerts go out the way the server is configured. Fill in a host to send through your own SMTP server.
        {/if}
      </p>
      <SmtpForm bind:value={smtp} stored={settings.smtp} {problems} idPrefix="smtp" />
    </section>

    <div class="actions"><button class="btn primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></div>
  </form>

  <section class="panel test">
    <TestMail idPrefix="mail-test" send={(to) => api.testMail(to)} note="Uses the saved settings - save first." />
  </section>
{/if}

<style lang="scss">
  .stack,
  .test {
    max-width: 760px;
  }

  .stack {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .test {
    margin-top: 16px;
  }

  h2 {
    margin-bottom: 4px;
  }

  .sub {
    color: var(--muted);
    font-size: 13.5px;
    margin: 0 0 16px;
  }

  textarea {
    resize: vertical;
    font-family: inherit;
  }
</style>
