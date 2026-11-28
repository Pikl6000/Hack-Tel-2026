import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";

process.env.SLIDES_DIR = path.resolve(import.meta.dirname, "../../frontend/public");
const { slidesText } = await import("../src/ai/slides");

describe("AI slide text from slidesUrl", () => {
  it("reads a PDF served by the frontend, one [Slide n] per page", async () => {
    const text = await slidesText("/slides/zero-trust-in-practice.pdf");
    assert.ok(text);
    assert.match(text, /^\[Slide 1\] .*Zero trust in practice/);
    assert.match(text, /\[Slide 3\] What went wrong/);
  });

  it("skips non-PDF links, missing files and paths outside the public folder", async () => {
    assert.equal(await slidesText("https://example.com/deck"), null);
    assert.equal(await slidesText("/slides/missing.pdf"), null);
    assert.equal(await slidesText("/../../package.json.pdf"), null);
    assert.equal(await slidesText(undefined), null);
  });
});
