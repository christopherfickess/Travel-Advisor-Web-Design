// One-time recovery codes: the spare key for when every passkey is lost.
// Each code has 80 random bits, so it can't be guessed and needs no username.
import { ApiError, now, sha256 } from "./http.js";

const CODES = 10;
const LENGTH = 16;
// No I, L, O or U, which are easy to misread.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function newCode() {
  const letters = [...crypto.getRandomValues(new Uint8Array(LENGTH))].map((byte) => ALPHABET[byte % ALPHABET.length]).join("");
  return letters.match(/.{4}/g).join("-");
}

// Accepts a code however it was typed: lower case, with spaces, or O for 0.
export function normalizeCode(typed) {
  return String(typed ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "").replaceAll("O", "0").replace(/[IL]/g, "1");
}

// Returns the codes, which are shown once, and the statements that save their hashes.
export async function newRecoveryCodes(env, userId) {
  const codes = Array.from({ length: CODES }, newCode);
  const hashes = await Promise.all(codes.map((code) => sha256(normalizeCode(code))));
  const inserts = hashes.map((hash) => env.DB.prepare("INSERT INTO recovery_codes (code_hash, user_id) VALUES (?, ?)").bind(hash, userId));
  return { codes, inserts };
}

// Uses up a code and returns the id of the user it belongs to.
export async function useRecoveryCode(env, typed) {
  const used = await env.DB.prepare("UPDATE recovery_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL RETURNING user_id")
    .bind(now(), await sha256(normalizeCode(typed)))
    .first();
  if (!used) throw new ApiError(400, "That code isn't right, or it has been used already.");
  return used.user_id;
}
