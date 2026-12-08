import { ScrollTrigger } from "gsap/all";
import { getStoredUtms, UTM_KEYS } from "../hubspot/utm-capture.js";

// QSIM softgate — custom frontend + HubSpot Forms API.
//
// Scope: acts ONLY on  .qs-gate.is-hubspot.is-qsim  (the QSIM Magazine article
// CMS collection). On every other page it silently no-ops.
//
// RELATIONSHIP TO gate-hubspot.js  (read this before changing anything)
// ---------------------------------------------------------------------
// gate-hubspot.js is UNTOUCHED by this feature and still owns every non-QSIM
// gate. The QSIM gate carries BOTH combo classes (`is-hubspot is-qsim`), so
// gate-hubspot.js's selector `.qs-gate.is-hubspot` matches it too. Rather than
// editing that live file, this module cooperates with the guard it already has:
//
//     if (gate.dataset.qsHubspotGateBound === 'true') return;
//
// This module runs FIRST, renders the QSIM form, and only then sets that flag.
// functionHubspotGate() therefore bows out silently on QSIM pages and behaves
// exactly as it always has everywhere else. Two consequences, both deliberate:
//
//   1. If this module fails for ANY reason, it never sets the flag, so
//      gate-hubspot.js renders its own form instead. The gate degrades to the
//      old form rather than to an empty box.
//   2. The whole body is wrapped in try/catch. functionHubspotGate() is called
//      after this one in scripts.js, and the bundle is a single IIFE — an
//      uncaught throw here would stop every later init call in that list and
//      take the live Insights form down with it. It cannot now.
//
// Fields are driven entirely by the FIELDS array: markup, validation and the
// HubSpot payload are all generated from it. Internal names and the Job
// category option values were read from the live HubSpot form editor
// (NONMQL | IP | C&B | QS Midweek Brief Subscription, ef502f8c-…).
//
// Webflow hooks (ALREADY IN PLACE — no Webflow changes required):
//   gate   -> .qs-gate + combo classes .is-hubspot .is-qsim
//   mount  -> <div qs-hsform="gate"
//                  data-portal-id="26055784"
//                  data-form-id="ef502f8c-1017-42a4-80f2-4d730a76846a"
//                  data-region="eu1"
//                  data-report-name="{{ CMS Name }}"
//                  data-require-work-email="true"></div>
export function functionHubspotQsimGate() {
  try {
    runQsimGate();
  } catch (err) {
    // Never let a QSIM-only failure break the rest of the init chain.
    console.warn('[QS] QSIM softgate failed to initialise — falling back to the default gate form', err);
  }
}

function runQsimGate() {
  const GATE_SELECTOR = '.qs-gate.is-hubspot.is-qsim';
  const MOUNT_SELECTOR = '[qs-hsform="gate"]';
  const EXTRA_DOWNLOAD_SELECTOR = '[qs-gate-download]';
  const REPORT_FIELD = 'softgate_report'; // rename if Periti finalise a different internal name

  const DEFAULTS = {
    portalId: '26055784',
    formId: 'ef502f8c-1017-42a4-80f2-4d730a76846a',
    region: 'eu1',
  };

  const PROCESS_TEXT = 'By completing this form, you\'ll receive email updates with insights, advice and information from QS. You can unsubscribe at any time. Learn more in our Privacy Policy.';
  const PRIVACY_POLICY_URL = 'https://www.qs.com/our-privacy-policy-statement-get-in-touch-with-us/';

  const NAME_RE = /^[A-Za-z\s\-']+$/;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const FREE_DOMAINS = [
    'gmail.com', 'yahoo.com', 'yahoo.co.uk', 'yahoo.co.in', 'hotmail.com', 'hotmail.co.uk',
    'outlook.com', 'live.com', 'msn.com', 'aol.com', 'icloud.com', 'me.com', 'mail.com',
    'gmx.com', 'yandex.com', 'proton.me', 'protonmail.com', 'rediffmail.com', 'qq.com', '163.com',
  ];

  // hs_seniority — labels and internal values copied from the form editor.
  const JOB_CATEGORY_OPTIONS = [
    { value: 'vp',       label: 'Head of Organization' },
    { value: 'director', label: 'Senior Leadership' },
    { value: 'manager',  label: 'Middle Management' },
    { value: 'entry',    label: 'Entry Level' },
    { value: 'employee', label: 'Academic' },
    { value: 'intern',   label: 'Student' },
  ];

  const COUNTRIES = [
    'Afghanistan','Albania','Algeria','Andorra','Angola','Antigua and Barbuda','Argentina','Armenia','Australia','Austria','Azerbaijan','Bahamas','Bahrain','Bangladesh','Barbados','Belarus','Belgium','Belize','Benin','Bhutan','Bolivia','Bosnia and Herzegovina','Botswana','Brazil','Brunei','Bulgaria','Burkina Faso','Burundi','Cabo Verde','Cambodia','Cameroon','Canada','Central African Republic','Chad','Chile','China','Colombia','Comoros','Congo','Costa Rica','Croatia','Cuba','Cyprus','Czech Republic','Denmark','Djibouti','Dominica','Dominican Republic','Ecuador','Egypt','El Salvador','Equatorial Guinea','Eritrea','Estonia','Eswatini','Ethiopia','Fiji','Finland','France','Gabon','Gambia','Georgia','Germany','Ghana','Greece','Grenada','Guatemala','Guinea','Guinea-Bissau','Guyana','Haiti','Honduras','Hungary','Iceland','India','Indonesia','Iran','Iraq','Ireland','Israel','Italy','Jamaica','Japan','Jordan','Kazakhstan','Kenya','Kiribati','Kuwait','Kyrgyzstan','Laos','Latvia','Lebanon','Lesotho','Liberia','Libya','Liechtenstein','Lithuania','Luxembourg','Madagascar','Malawi','Malaysia','Maldives','Mali','Malta','Marshall Islands','Mauritania','Mauritius','Mexico','Micronesia','Moldova','Monaco','Mongolia','Montenegro','Morocco','Mozambique','Myanmar','Namibia','Nauru','Nepal','Netherlands','New Zealand','Nicaragua','Niger','Nigeria','North Korea','North Macedonia','Norway','Oman','Pakistan','Palau','Palestine','Panama','Papua New Guinea','Paraguay','Peru','Philippines','Poland','Portugal','Qatar','Romania','Russia','Rwanda','Saint Kitts and Nevis','Saint Lucia','Saint Vincent and the Grenadines','Samoa','San Marino','Sao Tome and Principe','Saudi Arabia','Senegal','Serbia','Seychelles','Sierra Leone','Singapore','Slovakia','Slovenia','Solomon Islands','Somalia','South Africa','South Korea','South Sudan','Spain','Sri Lanka','Sudan','Suriname','Sweden','Switzerland','Syria','Taiwan','Tajikistan','Tanzania','Thailand','Timor-Leste','Togo','Tonga','Trinidad and Tobago','Tunisia','Turkey','Turkmenistan','Tuvalu','Uganda','Ukraine','United Arab Emirates','United Kingdom','United States','Uruguay','Uzbekistan','Vanuatu','Vatican City','Venezuela','Vietnam','Yemen','Zambia','Zimbabwe',
  ];

  // Visible fields, in render order.
  //   name   HubSpot internal property name — must match the portal exactly
  //   type   'text' | 'email' | 'select'
  //   wide   true = spans the full grid row
  const FIELDS = [
    { name: 'firstname',   label: 'First name',         type: 'text',   autocomplete: 'given-name' },
    { name: 'lastname',    label: 'Last name',          type: 'text',   autocomplete: 'family-name' },
    { name: 'email',       label: 'Work email address', type: 'email',  autocomplete: 'email', wide: true },
    { name: 'company',     label: 'Organisation name',  type: 'text',   autocomplete: 'organization', wide: true },
    { name: 'hs_seniority',label: 'Job category',       type: 'select', options: JOB_CATEGORY_OPTIONS, wide: true },
    { name: 'jobtitle',    label: 'Job title',          type: 'text',   autocomplete: 'organization-title', wide: true },
    { name: 'country',     label: 'Country/Territory',  type: 'select', options: COUNTRIES, autocomplete: 'country-name', wide: true },
  ];

  // Hidden-field defaults.
  //
  // The HubSpot form defines several hidden fields with preset values
  // (activity_type, activity_title, interests, contact_interest_area,
  // what_qs_product_are_you_interested_in_, product_group). Those defaults are
  // applied by the hbspt.forms.create embed — they are NOT applied when posting
  // straight to the v3 submissions API, which records only what we send.
  //
  // Left EMPTY on purpose so the form ships working first. Two things to settle
  // with Periti before enabling any of them:
  //   1. The exact delimiter HubSpot expects for the multi-checkbox contact
  //      properties (`interests`, `contact_interest_area`, …) — normally a
  //      semicolon-separated string. A wrong format is rejected with a 400 and
  //      the submission is lost.
  //   2. activity_type / activity_title / product_group / utm_* are
  //      "Website_Activity" properties — a CUSTOM OBJECT, not the contact
  //      (0-1). They need that object's own objectTypeId (e.g. "2-1234567"),
  //      which only Periti can give us. Do NOT post them as 0-1.
  //
  // Enable by adding entries, e.g.:
  //   { objectTypeId: '0-1', name: 'interests', value: 'Marketing and Communications;Rankings and Ratings;Research and Insights' },
  const EXTRA_FIELDS = [];

  // ---- setup ----------------------------------------------------------------
  const gate = document.querySelector(GATE_SELECTOR);
  if (!gate) return;                                       // not a QSIM page
  if (gate.dataset.qsHubspotGateBound === 'true') return;   // already claimed
  const mount = gate.querySelector(MOUNT_SELECTOR);
  if (!mount) {
    console.warn('[QS] .qs-gate.is-hubspot.is-qsim found but no [qs-hsform="gate"] mount inside it');
    return;
  }

  const portalId = mount.getAttribute('data-portal-id') || DEFAULTS.portalId;
  const formId = mount.getAttribute('data-form-id') || DEFAULTS.formId;
  const region = mount.getAttribute('data-region') || DEFAULTS.region;
  const subscriptionTypeId = parseInt(mount.getAttribute('data-subscription-type-id'), 10);
  const requireWorkEmail = mount.getAttribute('data-require-work-email') === 'true';

  const endpoint = `https://api-${region}.hsforms.com/submissions/v3/integration/submit/${portalId}/${formId}`;

  const DEBUG = (() => {
    try {
      if (new URLSearchParams(location.search).get('qsdebug') === 'gate-qsim') return true;
      return localStorage.getItem('qs:debug:gate-qsim') === '1';
    } catch (_) { return false; }
  })();
  const log = (...a) => { if (DEBUG) console.log('%c[QS gate-hs-qsim]', 'color:#3d8de8;font-weight:600', ...a); };

  let unlocked = false;
  let submitting = false;

  // ---- markup ---------------------------------------------------------------
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const fieldMarkup = (f) => {
    const wideClass = f.wide ? ' qs-gate-hs-field--wide' : '';
    const labelHtml = `<label class="qs-gate-hs-label" for="qs-gate-hs-${f.name}">${esc(f.label)}<span class="qs-gate-hs-req">*</span></label>`;

    if (f.type === 'select') {
      const opts = (f.options || []).map((o) => {
        const value = typeof o === 'string' ? o : o.value;
        const label = typeof o === 'string' ? o : o.label;
        return `<option value="${esc(value)}">${esc(label)}</option>`;
      }).join('');
      return `
    <div class="qs-gate-hs-field${wideClass}" data-field="${f.name}">
      ${labelHtml}
      <div class="qs-gate-hs-select-wrap">
        <select class="qs-form-field-gate" id="qs-gate-hs-${f.name}" name="${f.name}" autocomplete="${f.autocomplete || ''}">
          <option value="" disabled selected>Please Select</option>
          ${opts}
        </select>
        <span class="qs-gate-hs-arrow" aria-hidden="true">&#9662;</span>
      </div>
      <span class="qs-gate-hs-error" aria-live="polite"></span>
    </div>`;
    }

    return `
    <div class="qs-gate-hs-field${wideClass}" data-field="${f.name}">
      ${labelHtml}
      <input class="qs-form-field-gate" id="qs-gate-hs-${f.name}" name="${f.name}" type="${f.type}" autocomplete="${f.autocomplete || ''}">
      <span class="qs-gate-hs-error" aria-live="polite"></span>
    </div>`;
  };

  mount.innerHTML = `
    <div class="qs-gate-hs qs-gate-hs--qsim" role="form" aria-label="Unlock the insights">
      <div class="qs-gate-hs-grid">
        ${FIELDS.map(fieldMarkup).join('')}
      </div>

      <div class="qs-gate-hs-footer">
        <p class="qs-gate-hs-consent-text">
          By completing this form, you'll receive email updates with insights, advice and information from QS. You can unsubscribe at any time. Learn more in our <a href="${PRIVACY_POLICY_URL}" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.
        </p>

        <div class="qs-gate-hs-actions">
          <button type="button" class="qs-gate-hs-submit">Submit</button>
        </div>
      </div>

      <p class="qs-gate-hs-msg" role="status" aria-live="polite"></p>
    </div>`;

  const root = mount.querySelector('.qs-gate-hs');
  if (!root) return; // injection failed — leave the flag unset so gate-hubspot.js can take over

  // Claim the gate: from here on functionHubspotGate() will see this flag and
  // return without rendering its own form over the top of ours.
  gate.dataset.qsHubspotGateBound = 'true';

  const els = {};
  FIELDS.forEach((f) => { els[f.name] = root.querySelector('#qs-gate-hs-' + f.name); });
  const button = root.querySelector('.qs-gate-hs-submit');
  const msg = root.querySelector('.qs-gate-hs-msg');

  if (!subscriptionTypeId) {
    log('data-subscription-type-id not set — sending consentToProcess only, no subscription opt-in recorded.');
  }

  // ---- validation -----------------------------------------------------------
  function setError(name, text) {
    const wrap = root.querySelector(`[data-field="${name}"]`);
    if (!wrap) return;
    wrap.classList.toggle('is-error', !!text);
    const slot = wrap.querySelector('.qs-gate-hs-error');
    if (slot) slot.textContent = text || '';
  }

  FIELDS.forEach((f) => {
    const el = els[f.name];
    if (!el) return;
    ['input', 'change'].forEach((evt) => el.addEventListener(evt, () => setError(f.name, '')));
  });

  // Flag a free email domain on blur, before the visitor reaches Submit.
  if (requireWorkEmail && els.email) {
    els.email.addEventListener('blur', () => {
      const val = els.email.value.trim();
      if (!val || !EMAIL_RE.test(val)) return; // let validate() handle empty / malformed
      const domain = val.split('@')[1];
      if (domain && FREE_DOMAINS.indexOf(domain.toLowerCase()) !== -1) {
        setError('email', 'Please use your work email address. Personal emails (Gmail, Yahoo, etc.) are not accepted.');
      }
    });
  }

  const validate = () => {
    const values = {};
    let ok = true;

    FIELDS.forEach((f) => {
      const el = els[f.name];
      const val = el ? el.value.trim() : '';
      values[f.name] = val;

      if (!val) {
        setError(f.name, f.type === 'select'
          ? `Please select your ${f.label.toLowerCase()}.`
          : `Please enter your ${f.label.toLowerCase()}.`);
        ok = false;
        return;
      }

      if (f.name === 'firstname' || f.name === 'lastname') {
        if (!NAME_RE.test(val)) { setError(f.name, 'Letters only, please.'); ok = false; }
      } else if (f.type === 'email') {
        if (!EMAIL_RE.test(val)) {
          setError(f.name, 'Please enter a valid email address.'); ok = false;
        } else if (requireWorkEmail && FREE_DOMAINS.indexOf(val.split('@')[1].toLowerCase()) !== -1) {
          setError(f.name, 'Please use your work email address. Personal emails (Gmail, Yahoo, etc.) are not accepted.'); ok = false;
        }
      }
    });

    return ok ? values : null;
  };

  // ---- touch scrolling inside the panel -------------------------------------
  // config/nativescroll.js calls ScrollTrigger.normalizeScroll(true) whenever
  // its UA test matches — which is true on real iPhone Safari, real iPhone
  // Chrome AND desktop Safari, but false in desktop Chrome's device emulator.
  // normalizeScroll intercepts touch at document level and drives the main
  // scroller itself, so a nested overflow:auto panel never receives the
  // gesture: on those browsers the form simply cannot be scrolled, which is
  // why the lower fields and Submit were unreachable on a real device while
  // emulation looked fine.
  //
  // Fix: suspend the normalizer for exactly as long as the gate is on screen,
  // then hand it straight back. Same approach gate-qsim.js already uses for
  // its own lock, and the same one scripts.js uses for the consent panel.
  let normalizerOff = null;

  const suspendNormalizer = () => {
    if (normalizerOff) return;
    try {
      const n = ScrollTrigger.normalizeScroll();
      if (n && typeof n.disable === 'function') {
        n.disable();
        normalizerOff = n;
        log('normalizeScroll suspended while the gate is open');
      }
    } catch (_) { /* GSAP absent or no normalizer active — nothing to do */ }
  };

  const restoreNormalizer = () => {
    if (!normalizerOff) return;
    try { normalizerOff.enable(); } catch (_) { /* ignore */ }
    normalizerOff = null;
    log('normalizeScroll restored');
  };

  // gate.js flips data-qs-gate-visible, and finally sets display:none on unlock.
  const gateOnScreen = () => gate.dataset.qsGateVisible === 'true' && gate.style.display !== 'none';
  const syncNormalizer = () => { if (gateOnScreen()) suspendNormalizer(); else restoreNormalizer(); };

  syncNormalizer();
  const gateObserver = new MutationObserver(syncNormalizer);
  gateObserver.observe(gate, { attributes: true, attributeFilter: ['data-qs-gate-visible', 'style'] });

  // ---- unlock ---------------------------------------------------------------
  // Hand control back to gate.js via the signal it already listens for.
  // Dispatching `submit` on a detached form fires the event WITHOUT submitting.
  const unlock = () => {
    if (unlocked) return;
    unlocked = true;
    gateObserver.disconnect();
    restoreNormalizer();
    releaseExtraDownloads();
    const dummy = document.createElement('form');
    dummy.setAttribute('qs-gate-unlock', '');
    dummy.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none;';
    document.body.appendChild(dummy);
    dummy.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    dummy.remove();
    log('unlock dispatched');
  };

  // ---- extra download blocking (additive to gate.js) ------------------------
  const getExtraDownloads = () => Array.from(document.querySelectorAll(EXTRA_DOWNLOAD_SELECTOR));
  const blockExtraClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    gate.style.display = '';
    gate.style.visibility = 'visible';
    gate.style.opacity = '1';
    gate.dataset.qsGateVisible = 'true';
    gate.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const holdExtraDownloads = () => {
    getExtraDownloads().forEach((link) => {
      link.addEventListener('click', blockExtraClick, { capture: true });
      link.style.opacity = '0.4';
      link.style.pointerEvents = 'auto';
      link.style.cursor = 'not-allowed';
      if (link.tagName === 'A') {
        link.setAttribute('target', '_blank'); // autocapture needs the click before navigation
        link.setAttribute('rel', 'noopener');
      }
    });
  };
  function releaseExtraDownloads() {
    getExtraDownloads().forEach((link) => {
      link.removeEventListener('click', blockExtraClick, { capture: true });
      link.style.opacity = '';
      link.style.cursor = '';
    });
  }
  holdExtraDownloads();

  // ---- payload --------------------------------------------------------------
  const getCookie = (name) => {
    const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  };

  const resolveReportName = () => {
    const attr = mount.getAttribute('data-report-name');
    if (attr && attr.trim() && attr.indexOf('{{') === -1) return attr.trim();
    const heading = document.querySelector('.content-insight h1, h1');
    if (heading && heading.textContent.trim()) return heading.textContent.trim();
    return (document.title || '').split('|')[0].trim();
  };

  const buildPayload = (values) => {
    const fields = FIELDS.map((f) => ({ objectTypeId: '0-1', name: f.name, value: values[f.name] }));

    EXTRA_FIELDS.forEach((f) => fields.push(f));

    const utms = getStoredUtms();
    UTM_KEYS.forEach((key) => {
      if (utms[key]) fields.push({ objectTypeId: '0-1', name: key, value: utms[key] });
    });

    const report = resolveReportName();
    if (report) fields.push({ objectTypeId: '0-1', name: REPORT_FIELD, value: report });

    const payload = {
      fields,
      context: {
        pageUri: window.location.href,
        pageName: document.title,
      },
      legalConsentOptions: {
        consent: {
          consentToProcess: true,
          text: PROCESS_TEXT,
        },
      },
    };

    // Only link this submission to a browsing history when the visitor's
    // analytics consent left the cookie in place.
    const hutk = getCookie('hubspotutk');
    if (hutk) payload.context.hutk = hutk;

    return payload;
  };

  // ---- submit ---------------------------------------------------------------
  const submit = () => {
    if (submitting || unlocked) return;
    msg.textContent = '';
    msg.className = 'qs-gate-hs-msg';

    const values = validate();
    if (!values) {
      msg.textContent = 'Please complete the highlighted fields.';
      msg.className = 'qs-gate-hs-msg is-error';
      const firstError = root.querySelector('.is-error .qs-form-field-gate, .is-error input');
      if (firstError) firstError.focus();
      return;
    }

    submitting = true;
    button.disabled = true;
    button.textContent = 'Submitting…';

    const payload = buildPayload(values);
    log('payload', payload);
    log('hutk attached?', !!payload.context.hutk);

    // Unlock first. The article never waits on HubSpot, and a failed call can
    // never withhold the content.
    unlock();

    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, status: res.status, data })))
      .then((result) => {
        if (!result.ok) {
          console.warn('[QS] HubSpot QSIM softgate submission rejected', result.status, result.data);
          log('error response', result.data);
          return;
        }
        log('submitted OK', result.data);
      })
      .catch((err) => {
        console.warn('[QS] HubSpot QSIM softgate submission failed', err);
      })
      .finally(() => {
        submitting = false;
        button.disabled = false;
        button.textContent = 'Submit';
      });
  };

  button.addEventListener('click', submit);

  // Enter-key submit. Deliberately NOT a <form>: gate.js listens for `submit`
  // in the capture phase, so a real form would unlock the gate before
  // validation ever ran.
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      e.preventDefault();
      submit();
    }
  });

  log('ready', { endpoint, subscriptionTypeId, requireWorkEmail, fields: FIELDS.map((f) => f.name) });
}