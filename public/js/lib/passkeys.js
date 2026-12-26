// The browser's side of passkeys (WebAuthn). The server speaks JSON and the
// browser speaks bytes, so this translates between the two. It does so by hand
// because the built-in JSON helpers are missing from older browsers.

const toBytes = (text) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0));
const toText = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const withBytes = (credentials = []) => credentials.map((credential) => ({ ...credential, id: toBytes(credential.id) }));

export const passkeysWork = () => Boolean(window.PublicKeyCredential && navigator.credentials);

// Asks the device for a new passkey, with the options from the server.
export async function createPasskey(options) {
  const credential = await ask(() =>
    navigator.credentials.create({
      publicKey: { ...options, challenge: toBytes(options.challenge), user: { ...options.user, id: toBytes(options.user.id) }, excludeCredentials: withBytes(options.excludeCredentials) },
    })
  );
  return describe(credential, {
    attestationObject: toText(credential.response.attestationObject),
    transports: credential.response.getTransports?.() ?? [],
  });
}

// Asks the device to sign in with a passkey it already has.
export async function usePasskey(options) {
  const credential = await ask(() =>
    navigator.credentials.get({ publicKey: { ...options, challenge: toBytes(options.challenge), allowCredentials: withBytes(options.allowCredentials) } })
  );
  const { authenticatorData, signature, userHandle } = credential.response;
  return describe(credential, {
    authenticatorData: toText(authenticatorData),
    signature: toText(signature),
    userHandle: userHandle ? toText(userHandle) : undefined,
  });
}

function describe(credential, response) {
  return {
    id: credential.id,
    rawId: toText(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    clientExtensionResults: credential.getClientExtensionResults(),
    response: { clientDataJSON: toText(credential.response.clientDataJSON), ...response },
  };
}

async function ask(request) {
  try {
    return await request();
  } catch (error) {
    if (error.name === "InvalidStateError") throw new Error("This device already has a passkey for this account.");
    // Browsers don't say whether it was cancelled, timed out, or no passkey was found.
    if (error.name === "NotAllowedError") throw new Error("No passkey was used. It may have been cancelled, or this device may not have one for this site.");
    throw new Error("This device couldn't use a passkey. Try another browser or device.");
  }
}
