import { html } from "../core.js";

// The email address and optional details, for the sign-up form and the account page.
export const emailField = (email = "") =>
  html`<label class="field"><span>Email</span><input name="email" type="email" value="${email}" required maxlength="254" autocomplete="email" /></label>`;

export const optionalFields = ({ fullName = "", phone = "", city = "", airport = "" } = {}) => html`
  <fieldset class="account-optional">
    <legend>About you <span>(all optional)</span></legend>
    <label class="field"><span>Full name</span><input name="fullName" value="${fullName}" maxlength="100" autocomplete="name" /></label>
    <label class="field"><span>Phone</span><input name="phone" type="tel" value="${phone}" maxlength="25" pattern="\\+?[0-9 \\(\\)\\.\\-]{7,24}" title="Digits, spaces, dots, dashes and brackets, like +1 555 010 0199" autocomplete="tel" /></label>
    <label class="field"><span>Home city</span><input name="city" value="${city}" maxlength="100" autocomplete="address-level2" /></label>
    <label class="field"><span>Preferred airport</span><input name="airport" value="${airport}" maxlength="100" autocomplete="off" placeholder="Name or code, like DEN" /></label>
  </fieldset>
`;

export const typedProfile = ({ email, fullName, phone, city, airport }) => ({ email: email.value, fullName: fullName.value, phone: phone.value, city: city.value, airport: airport.value });
