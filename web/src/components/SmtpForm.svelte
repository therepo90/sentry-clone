<script lang="ts">
  import type { SmtpInput, SmtpView } from '../lib/api.models.ts';
  import { problemsFor } from '../lib/forms.ts';
  import type { FieldProblem } from '../lib/http-api.ts';

  /**
   * The SMTP server alerts go through. An empty host = the server's own delivery (its configuration).
   * The password is never sent to the browser; an empty password field keeps the stored one, but only for the same host.
   */
  let {
    value = $bindable(),
    stored,
    problems = [],
    idPrefix,
  }: {
    value: SmtpInput;
    stored: SmtpView | null;
    problems?: FieldProblem[];
    idPrefix: string;
  } = $props();

  const err = (path: string) => problemsFor(problems, `smtp.${path}`);
  const sameHost = $derived(value.host.trim().toLowerCase() === (stored?.host ?? '').trim().toLowerCase());
  const passwordHint = $derived(!stored?.passwordSet ? '' : sameHost ? 'saved - leave empty to keep' : 'new host - enter the password again');
  const id = (name: string) => `${idPrefix}-${name}`;
</script>

<div class="grid">
  <label class="field wide" for={id('host')}>
    <span>Host</span>
    <input id={id('host')} class="input" class:invalid={err('host').length} bind:value={value.host} placeholder="smtp.example.com" autocomplete="off" />
    {#each err('host') as m (m)}<span class="error">Enter {m}.</span>{/each}
  </label>
  <label class="field" for={id('port')}>
    <span>Port</span>
    <input id={id('port')} class="input" type="number" min="1" max="65535" bind:value={value.port} />
    {#each err('port') as m (m)}<span class="error">Enter {m}.</span>{/each}
  </label>
</div>
<label class="check">
  <input type="checkbox" bind:checked={value.secure} />
  <span>TLS from the start (port 465). Leave off for 587 or 25 - STARTTLS is used when the server offers it.</span>
</label>
<div class="grid">
  <label class="field" for={id('user')}>
    <span>User</span>
    <input id={id('user')} class="input" bind:value={value.user} placeholder="empty = no login" autocomplete="off" />
  </label>
  <label class="field" for={id('pw')}>
    <span>Password</span>
    <input
      id={id('pw')}
      class="input"
      class:invalid={err('password').length}
      type="password"
      bind:value={value.password}
      placeholder={passwordHint}
      autocomplete="new-password"
    />
    {#each err('password') as m (m)}<span class="error">Enter {m}.</span>{/each}
  </label>
</div>
<label class="field" for={id('from')}>
  <span>Sender</span>
  <input id={id('from')} class="input" class:invalid={err('from').length} bind:value={value.from} placeholder="LightyErrors <errors@example.com>" />
  {#each err('from') as m (m)}<span class="error">Enter {m}.</span>{/each}
</label>

<style lang="scss">
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0 14px;

    @media (max-width: 640px) {
      grid-template-columns: 1fr;
    }
  }

  .check {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    font-size: 13.5px;
    color: var(--ink-2);
    margin: -4px 0 16px;

    input {
      margin-top: 3px;
      accent-color: var(--cobalt);
    }
  }
</style>
