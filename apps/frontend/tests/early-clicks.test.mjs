import assert from "node:assert/strict";
import test from "node:test";
// Node 22 strips the types of this dependency-free module, so the real source is under test.
import { EARLY_CLICK_ATTR, EARLY_CLICK_SCRIPT, releaseEarlyClicks, syncTypedFields } from "../src/lib/early-clicks.ts";

/** Just enough DOM for the boot script: capture listeners on document and attributes on <html>. */
class FakeElement {
  isConnected = true;
}
class FakeButton extends FakeElement {
  disabled = false;
  clicks = 0;
  closest() {
    return this;
  }
  click() {
    this.clicks++;
  }
}
class FakeForm extends FakeElement {
  submits = 0;
  requestSubmit() {
    this.submits++;
  }
}

function boot() {
  const listeners = {};
  const attrs = new Set();
  globalThis.HTMLElement = FakeElement;
  globalThis.HTMLFormElement = FakeForm;
  globalThis.window = globalThis;
  delete globalThis.__baEarlyClicks;
  globalThis.document = {
    documentElement: {
      setAttribute: (name) => attrs.add(name),
      removeAttribute: (name) => attrs.delete(name),
    },
    querySelectorAll: () => [],
    addEventListener: (type, fn, capture) => {
      assert.equal(capture, true, "listeners must run in the capture phase, before React's");
      listeners[type] = fn;
    },
  };
  new Function(EARLY_CLICK_SCRIPT)();
  const fire = (type, init) => {
    const event = { prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...init };
    listeners[type](event);
    return event;
  };
  return { fire, marked: () => attrs.has(EARLY_CLICK_ATTR) };
}

test("a tap before hydration is held, then replayed exactly once", () => {
  const { fire, marked } = boot();
  const button = new FakeButton();
  const early = fire("click", { target: button });
  assert.ok(early.prevented && early.stopped, "the early tap must not reach the not-yet-hydrated page");
  assert.ok(marked(), "<html> shows that the tap registered");
  assert.equal(button.clicks, 0);

  releaseEarlyClicks();
  assert.equal(button.clicks, 1);
  assert.equal(marked(), false);

  // After hydration clicks pass straight through, and a second release does not replay again.
  const later = fire("click", { target: button });
  assert.equal(later.prevented, false);
  releaseEarlyClicks();
  assert.equal(button.clicks, 1);
});

test("only the last early tap is replayed (no double actions)", () => {
  const { fire } = boot();
  const first = new FakeButton();
  const second = new FakeButton();
  fire("click", { target: first });
  fire("click", { target: second });
  fire("click", { target: second });
  releaseEarlyClicks();
  assert.equal(first.clicks, 0);
  assert.equal(second.clicks, 1);
});

test("an early native form submit (Enter key) is stopped and resubmitted after hydration", () => {
  const { fire } = boot();
  const form = new FakeForm();
  const submit = fire("submit", { target: form, submitter: null });
  assert.ok(submit.prevented, "the browser must not submit the form natively (it would drop ?next and the input)");
  releaseEarlyClicks();
  assert.equal(form.submits, 1);
});

test("disabled buttons, plain links and detached buttons are left alone", () => {
  const { fire } = boot();
  const disabled = Object.assign(new FakeButton(), { disabled: true });
  assert.equal(fire("click", { target: disabled }).prevented, false);
  const link = { closest: () => null };
  assert.equal(fire("click", { target: link }).prevented, false, "links already work before hydration");

  const gone = new FakeButton();
  fire("click", { target: gone });
  gone.isConnected = false;
  releaseEarlyClicks();
  assert.equal(gone.clicks, 0);
});

/** A text field as React leaves it after hydration: `value` writes on the element are tracked. */
class FakeField {
  #dom = "";
  get value() { return this.#dom; }
  set value(v) { this.#dom = String(v); }
}
function hydratedField(serverValue, typed) {
  const field = new FakeField();
  field.value = typed;
  field.defaultValue = serverValue;
  let tracked = typed; // React's tracker starts at the DOM value seen during hydration
  Object.defineProperty(field, "value", {
    configurable: true,
    get() { return Object.getOwnPropertyDescriptor(FakeField.prototype, "value").get.call(this); },
    set(v) { tracked = String(v); Object.getOwnPropertyDescriptor(FakeField.prototype, "value").set.call(this, v); },
  });
  field.events = [];
  field.dispatchEvent = (event) => field.events.push({ type: event.type, bubbles: event.bubbles, tracked, value: field.value });
  return field;
}

test("text typed before hydration is announced to React as a change", () => {
  const typed = hydratedField("", "jana@techforward.example");
  const untouched = hydratedField("", "");
  syncTypedFields({ querySelectorAll: () => [typed, untouched] });
  assert.deepEqual(typed.events, [{ type: "input", bubbles: true, tracked: "", value: "jana@techforward.example" }],
    "React must see the typed value differ from the value it tracked, or onChange would not fire");
  assert.deepEqual(untouched.events, []);
});
