/** Login state shared by the app: null = not known yet, false = show the login form. */
class Auth {
  public loggedIn = $state<boolean | null>(null);

  public lost(): void {
    this.loggedIn = false;
  }
}

export const auth = new Auth();
