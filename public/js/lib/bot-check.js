// Shows Cloudflare Turnstile, which checks that a person is signing up. Most people
// never see it: it only appears when it wants a click.
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const BLOCKED = "The check that you're a person couldn't load. Turn off any ad blocker for this page, reload it, and try again.";
const PATIENCE = 60000;
let loading;

function loadTurnstile() {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error(BLOCKED));
    };
    document.head.append(script);
  });
  return loading;
}

// Returns a function that waits for a token. Each token works once, so every call gets a new one.
export function startBotCheck(container, sitekey) {
  let waiting;
  let used = false;
  const begin = () => {
    waiting = Promise.withResolvers();
    waiting.promise.catch(() => {}); // Reported when the form is sent, not before.
  };
  begin();
  const ready = loadTurnstile().then((turnstile) => ({
    turnstile,
    id: turnstile.render(container, {
      sitekey,
      action: "sign-up",
      appearance: "interaction-only",
      size: "flexible",
      "response-field": false,
      callback: (token) => waiting.resolve(token),
      "expired-callback": begin,
      "error-callback": () => {
        waiting.reject(new Error(BLOCKED));
        return true;
      },
    }),
  }));
  ready.catch(() => {});
  return async () => {
    const { turnstile, id } = await ready;
    if (used) {
      begin();
      turnstile.reset(id);
    }
    used = true;
    let timer;
    const tooLong = new Promise((_, reject) => (timer = setTimeout(() => reject(new Error(BLOCKED)), PATIENCE)));
    return Promise.race([waiting.promise, tooLong]).finally(() => clearTimeout(timer));
  };
}
