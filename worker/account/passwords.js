// Usernames and passwords.
import { ApiError, FieldError, networkOf, now, sha256 } from "./http.js";

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,29}$/i;
const MIN_LENGTH = 12;
const MAX_LENGTH = 128;
const MIN_DIFFERENT = 5;
const MAX_TRIES = 10;
// For guessing one common password on many accounts. Higher, because people can share a network.
const MAX_NETWORK_TRIES = 40;
const TRIES_WINDOW = 15 * 60;
// Checked when there is no such account or no password on it, so that answer takes as long as any other.
const NOBODY = "scrypt$32768$8$3$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

async function askHasher(env, username, body) {
  // One hasher per username, so one busy account doesn't hold up the others.
  const hasher = env.PASSWORD_HASHER.get(env.PASSWORD_HASHER.idFromName(username.toLowerCase()));
  const response = await hasher.fetch("https://hasher/", { method: "POST", body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`The password hasher answered ${response.status}`);
  return response.json();
}

export function checkUsername(typed) {
  const username = String(typed ?? "").trim();
  if (!USERNAME_PATTERN.test(username)) throw new FieldError("username", "Pick a username of 3 to 30 letters, numbers, dots, dashes or underscores.");
  return username;
}

export async function refuseTakenUsername(env, username) {
  if (await env.DB.prepare("SELECT 1 FROM users WHERE lower(name) = lower(?)").bind(username).first()) throw usernameTaken();
}
const usernameTaken = () => new FieldError("username", "That username is taken. Pick another one.");

// Runs the statements that create an account. Somebody may have taken the name since it was checked.
export async function createUser(env, { id, name }, statements) {
  try {
    await env.DB.batch([env.DB.prepare("INSERT INTO users (id, name, created_at) VALUES (?, ?, ?)").bind(id, name, now()), ...statements]);
  } catch (error) {
    if (/UNIQUE constraint failed: index 'users_by_name'/.test(error.message)) throw usernameTaken();
    throw error;
  }
}

function checkNewPassword(value, username) {
  const password = typeof value === "string" ? value : "";
  if (password.length < MIN_LENGTH) throw new FieldError("password", `Use at least ${MIN_LENGTH} characters. A few random words work well.`);
  if (password.length > MAX_LENGTH) throw new FieldError("password", `Use at most ${MAX_LENGTH} characters.`);
  if (new Set(password).size < MIN_DIFFERENT || (username.length > 2 && password.toLowerCase().includes(username.toLowerCase()))) throw new FieldError("password", "That password is easy to guess. Don't repeat characters or use your username in it.");
  return password;
}

// Returns the statement that saves the password.
export async function newPassword(env, { id, name }, typed) {
  const { hash } = await askHasher(env, name, { password: checkNewPassword(typed, name) });
  return env.DB.prepare("INSERT INTO passwords (user_id, hash, changed_at) VALUES (?1, ?2, ?3) ON CONFLICT (user_id) DO UPDATE SET hash = ?2, changed_at = ?3").bind(id, hash, now());
}

// Counts the try before checking it, so many at once can't slip past the limit.
// network is counted in the same table. No username has a colon in it.
async function countTry(env, username, network) {
  const time = now();
  const count = env.DB.prepare("INSERT INTO password_tries (username, tries, started_at) VALUES (?, 1, ?) ON CONFLICT (username) DO UPDATE SET tries = tries + 1 RETURNING tries");
  const [, countedNetwork, counted] = await env.DB.batch([
    env.DB.prepare("DELETE FROM password_tries WHERE started_at <= ?").bind(time - TRIES_WINDOW),
    count.bind(network, time),
    count.bind(username, time),
  ]);
  if (countedNetwork.results[0].tries > MAX_NETWORK_TRIES) throw new ApiError(429, "Too many wrong passwords from your network. Wait 15 minutes, or use a passkey or a backup code.");
  if (counted.results[0].tries > MAX_TRIES) throw new ApiError(429, "Too many wrong passwords. Wait 15 minutes, or use a passkey or a backup code.");
}

// Finds an account by its username, or by its email address if that is confirmed.
export function findUser(env, login) {
  const where = login.includes("@") ? "lower(email) = lower(?) AND confirmed_at IS NOT NULL" : "lower(name) = lower(?)";
  return env.DB.prepare(`SELECT id, name, CASE WHEN confirmed_at IS NOT NULL THEN email END AS email FROM users LEFT JOIN profiles ON profiles.user_id = users.id WHERE ${where}`).bind(login).first();
}

// Saves a new password, and signs out everything that got in with the old one.
export const replacePassword = (env, user, savePassword, keepSession = "") =>
  env.DB.batch([
    savePassword,
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?").bind(user.id, keepSession),
    env.DB.prepare("DELETE FROM challenges WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM reset_links WHERE user_id = ?").bind(user.id),
    env.DB.prepare("DELETE FROM password_tries WHERE username = lower(?)").bind(user.name),
  ]);

// Returns the id of the user the username (or confirmed email address) and password belong to.
export async function acceptPassword(request, env, typedUsername, typedPassword) {
  const login = String(typedUsername ?? "").trim().toLowerCase().slice(0, 254);
  const password = String(typedPassword ?? "").slice(0, MAX_LENGTH + 1);
  if (!login || !password) throw new ApiError(400, "Enter your username and password.");
  // An address nobody confirmed goes through the same steps as an unknown username.
  const username = (await findUser(env, login))?.name.toLowerCase() ?? login;
  const network = `network:${await sha256(networkOf(request))}`;
  await countTry(env, username, network);
  const saved = await env.DB.prepare("SELECT user_id, hash FROM users JOIN passwords ON passwords.user_id = users.id WHERE lower(name) = lower(?)").bind(username).first();
  const { matches } = await askHasher(env, username, { password, stored: saved?.hash ?? NOBODY });
  if (!saved || !matches) {
    // Said for every email address, so it doesn't give away which ones have an account.
    if (login.includes("@")) throw new ApiError(400, "That email address and password don't match an account. An address only works here once it is confirmed, so try your username.");
    throw new ApiError(400, "That username and password don't match an account. Check the spelling and caps lock.");
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM password_tries WHERE username = ?").bind(username),
    env.DB.prepare("UPDATE password_tries SET tries = tries - 1 WHERE username = ?").bind(network),
  ]);
  return saved.user_id;
}

export async function hasPassword(env, userId) {
  return Boolean(await env.DB.prepare("SELECT 1 FROM passwords WHERE user_id = ?").bind(userId).first());
}
