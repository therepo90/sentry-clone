<script lang="ts">
  import { api } from '../lib/api.ts';
  import { ApiError } from '../lib/http-api.ts';
  import Torch from './Torch.svelte';

  let { onLoggedIn }: { onLoggedIn: () => void } = $props();
  let user = $state('admin');
  let password = $state('');
  let busy = $state(false);
  let error = $state('');

  async function submit(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      await api.login(user.trim(), password);
      password = '';
      onLoggedIn();
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      if (status === 401) error = 'Wrong user or password.';
      else if (status === 429) error = 'Too many failed logins. Try again in a few minutes.';
      else error = 'Cannot reach the server. Is the app running?';
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>Log in - LightyErrors</title></svelte:head>

<main class="login">
  <form class="card" onsubmit={submit}>
    <div class="brand"><Torch size={40} /><span>LightyErrors</span></div>
    <h1>Log in</h1>
    {#if error}<p class="notice bad" role="alert">{error}</p>{/if}
    <label class="field" for="login-user"><span>User</span><input id="login-user" class="input" bind:value={user} autocomplete="username" required /></label>
    <label class="field" for="login-pw">
      <span>Password</span>
      <input id="login-pw" class="input" type="password" bind:value={password} autocomplete="current-password" required />
      <span class="hint">DASHBOARD_PASSWORD, or API_SECRET when that is not set.</span>
    </label>
    <button class="btn primary wide" type="submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
  </form>
</main>

<style lang="scss">
  .login {
    min-height: 100vh;
    display: grid;
    place-items: center;
    padding: 24px 16px;
    background: radial-gradient(60% 50% at 50% 0%, var(--flame-soft), var(--paper) 70%);
  }

  .card {
    width: min(380px, 100%);
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 28px;
    box-shadow: 0 20px 50px rgba(28, 35, 51, 0.1);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 700;
    font-size: 18px;
    margin-bottom: 22px;
  }

  h1 {
    margin-bottom: 18px;
  }

  .wide {
    width: 100%;
    justify-content: center;
    padding: 10px 14px;
  }
</style>
