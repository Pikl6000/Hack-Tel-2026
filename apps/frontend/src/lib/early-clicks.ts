/**
 * Clicks made before React has hydrated the page (issue #76).
 *
 * The server sends finished HTML, so a button is visible before its JavaScript runs. Until
 * hydration a tap on a client button does nothing, and a tap on a form's submit button makes the
 * browser submit the form natively (a GET to the same page that drops `?next` and what was typed).
 * In `next dev` this window lasts seconds (each page compiles on first visit); on a slow phone it
 * also happens in the production build.
 *
 * EARLY_CLICK_SCRIPT runs in <head>, before any React code. While the page is not hydrated it holds
 * back the last tapped button (or submitted form) and marks <html data-early-click> for feedback.
 * releaseEarlyClicks() runs once React has hydrated (an effect in the root layout), hands text typed
 * before hydration to React (syncTypedFields) and replays the held tap exactly once, so the user's
 * single click still does its job.
 *
 * Only <html> is marked: it already has suppressHydrationWarning, while changing a button's own
 * attributes before hydration would cause a hydration mismatch. Kept dependency-free so the Node
 * test can import it directly.
 */

export const EARLY_CLICK_ATTR = "data-early-click";

type EarlyClickState = { ready: boolean; held: Element | null };
type EarlyClickWindow = Window & { __baEarlyClicks?: EarlyClickState };

export const EARLY_CLICK_SCRIPT = `(function(){try{var w=window,d=document;if(w.__baEarlyClicks)return;var s=w.__baEarlyClicks={ready:false,held:null};function hold(e,el){if(s.ready||!el)return;e.preventDefault();e.stopImmediatePropagation();s.held=el;d.documentElement.setAttribute("${EARLY_CLICK_ATTR}","")}d.addEventListener("click",function(e){var t=e.target,b=t&&t.closest?t.closest("button,input[type=submit]"):null;if(b&&!b.disabled)hold(e,b)},true);d.addEventListener("submit",function(e){hold(e,e.submitter||e.target)},true)}catch(e){}})();`;

/** Text fields whose value React would not know about if typed before hydration. */
const TYPED_FIELDS = "input:not([type]),input[type=text],input[type=email],input[type=search],input[type=tel],input[type=url],input[type=number],textarea";

/**
 * React hydrates a controlled field keeping what the user already typed in the DOM, but its state
 * stays at the server value and no onChange fires, so the form would submit an empty value.
 * Re-announce the typed text as a regular `input` event so onChange updates the state.
 */
export function syncTypedFields(root: ParentNode = document) {
  for (const field of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(TYPED_FIELDS)) {
    const typed = field.value;
    if (typed === field.defaultValue) continue;
    // React watches `value` writes on the element itself; reset what it saw to the server value,
    // then put the typed text back with the prototype setter so React sees a real change.
    field.value = field.defaultValue;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")?.set?.call(field, typed);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

/** Called once the app has hydrated: stop holding taps and replay the one that came too early. */
export function releaseEarlyClicks() {
  const state = (window as EarlyClickWindow).__baEarlyClicks;
  document.documentElement.removeAttribute(EARLY_CLICK_ATTR);
  if (!state || state.ready) return;
  state.ready = true;
  syncTypedFields();
  const held = state.held;
  state.held = null;
  if (!held || !held.isConnected) return;
  if (held instanceof HTMLFormElement) held.requestSubmit();
  else if (held instanceof HTMLElement) held.click();
}
