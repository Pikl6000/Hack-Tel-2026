import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chunkText } from "../src/ai/chunking";

describe("AI slide chunking", () => {
  it("keeps whole slides together and respects the size limit", () => {
    const text = Array.from({ length: 12 }, (_, i) => `[Slide ${i + 1}] ${"word ".repeat(40)}`).join("\n");
    const chunks = chunkText(text, 500);
    assert.ok(chunks.length > 1);
    for (const c of chunks) {
      assert.ok(c.length <= 500, `chunk too long: ${c.length}`);
      assert.match(c, /^\[Slide \d+\]/);
    }
    assert.equal(chunks.join("\n").match(/\[Slide /g)?.length, 12);
  });

  it("cuts a single huge slide and splits plain text on paragraphs", () => {
    assert.ok(chunkText(`[Slide 1] ${"x".repeat(2500)}`, 1000).every((c) => c.length <= 1000));
    assert.deepEqual(chunkText("first\n\nsecond", 8), ["first", "second"]);
    assert.deepEqual(chunkText("   "), []);
  });
});
