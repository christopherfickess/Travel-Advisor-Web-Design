// Says what is wrong with a form's fields in plain words, right under each one.
// The server checks everything again (worker/account/): this only answers sooner.
const EMAIL_PATTERN = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const EMPTY = {
  username: "Enter your username.",
  email: "Enter your email address.",
  password: "Enter your password.",
  code: "Enter the code.",
};

const isNew = (input) => input.autocomplete === "new-password";

// Each returns a message, or nothing when the value is fine.
const CHECKS = {
  username(value, { form }) {
    const signingUp = form.dataset.form === "sign-up";
    if (value.includes("@")) return signingUp ? "A username can't have an @ in it. Your email address goes in the next field." : "Sign in with your username, not your email address.";
    if (!signingUp) return;
    if (value.length < 3) return "Use at least 3 characters.";
    if (/\s/.test(value)) return "A username can't have spaces. Try a dot, dash or underscore instead.";
    if (/[^a-z0-9._-]/i.test(value)) return "Use only letters without accents, numbers, dots, dashes and underscores.";
    if (/^[._-]/.test(value)) return "Start with a letter or a number.";
  },
  email(value) {
    if (!value.includes("@")) return "An email address needs an @, like name@example.com.";
    if (!EMAIL_PATTERN.test(value)) return "That email address isn't complete. It should look like name@example.com.";
  },
  password(value, input) {
    if (!isNew(input)) return;
    if (value.length < 12) return `Use at least 12 characters. This has ${value.length}.`;
    if (new Set(value).size < 5) return "That password repeats the same few characters, so it is easy to guess.";
    const username = input.form.elements.username?.value.trim().toLowerCase();
    if (username?.length > 2 && value.toLowerCase().includes(username)) return "Don't use your username in your password.";
  },
  passwordAgain(value, { form }) {
    if (value !== form.elements.password.value) return "The two passwords are different. Type the same one twice.";
  },
};

function explain(input) {
  const { name, value, validity, type } = input;
  if (type === "checkbox") return validity.valueMissing ? "Tick this box first." : "";
  if (!value) {
    if (!input.required) return "";
    if (name === "passwordAgain") return "Type the password a second time.";
    return name === "password" && isNew(input) ? "Choose a password." : EMPTY[name] || "Fill this in.";
  }
  return CHECKS[name]?.(value, input) || (validity.valid ? "" : input.title || input.validationMessage);
}

// An empty message takes the error away.
export function showFieldError(input, message) {
  const id = `${input.form.dataset.form}-${input.name || "check"}-error`;
  const described = (input.getAttribute("aria-describedby") || "").split(" ").filter((other) => other && other !== id);
  let line = document.getElementById(id);
  if (message) {
    if (!line) {
      line = document.createElement("p");
      line.id = id;
      line.className = "field-error";
      (input.closest(".password-box") ?? input.closest("label")).after(line);
    }
    line.textContent = message;
    input.setAttribute("aria-invalid", "true");
    described.unshift(id);
  } else {
    line?.remove();
    input.removeAttribute("aria-invalid");
  }
  if (described.length) input.setAttribute("aria-describedby", described.join(" "));
  else input.removeAttribute("aria-describedby");
}

function check(input) {
  // Phone keyboards add a space after a suggested word.
  if (input.type === "text" && !input.closest(".password-box") && input.value !== input.value.trim()) input.value = input.value.trim();
  const message = explain(input);
  showFieldError(input, message);
  return !message;
}

// Marks every field that has a problem and goes to the first. Returns whether all are fine.
export function checkFields(inputs) {
  const wrong = [...inputs].filter((input) => input.matches("input, textarea") && !check(input));
  wrong[0]?.focus();
  return !wrong.length;
}

// Checks a field when the visitor moves on to the next one, and again while they correct it.
export function watchFields(form) {
  form.noValidate = true;
  form.addEventListener("focusout", ({ target, relatedTarget }) => {
    // Not on the way to a button: the new line would move the button away from under the finger.
    if (target.value && target.type !== "checkbox" && relatedTarget?.matches("input, textarea")) check(target);
  });
  form.addEventListener("input", ({ target }) => {
    const again = target.name === "password" && form.elements.passwordAgain;
    for (const input of [target, again]) if (input && input.hasAttribute("aria-invalid")) showFieldError(input, explain(input));
  });
}
