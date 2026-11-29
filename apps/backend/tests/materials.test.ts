import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { strToU8, zipSync } from "fflate";
import { authenticatedCookie } from "./helpers/auth";
import { readSeedFile } from "../src/data/seed-photos";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-materials-"));
process.env.DATA_DIR = dir;
delete process.env.DEMO_NOW;

let app: (typeof import("../src/app"))["app"];
before(async () => {
  ({ app } = await import("../src/app"));
});
after(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
/** A tiny PDF and the real seeded PowerPoint package. */
const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
const pptxBytes = readSeedFile("materials/ev-techforward-2027/mat-2.pptx")!;

async function upload(cookie: string | undefined, body: Buffer, name: string, type: string, fields: Record<string, string> = {}) {
  const form = new FormData();
  form.set("file", new File([new Uint8Array(body)], name, { type }));
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return app.request("/api/events/tech-forward/materials", {
    method: "POST",
    headers: cookie ? { cookie } : {},
    body: form,
  });
}

type MaterialsBody = { materials: { id: string; title: string; url: string; fileName: string; contentType: string; sizeBytes: number; sessionId?: string }[] };

test("the seeded presentation is listed and downloadable", async () => {
  const res = await app.request("/api/events/tech-forward/materials");
  assert.equal(res.status, 200);
  const { materials } = (await res.json()) as MaterialsBody;
  const seeded = materials.find((m) => m.id === "mat-2");
  assert.ok(seeded, "seeded material mat-2 is listed");
  assert.equal(seeded.fileName, "cats-in-english.pptx");
  assert.equal(seeded.contentType, PPTX);
  assert.ok(seeded.sizeBytes > 1000);
  assert.equal(seeded.url, "/api/materials/mat-2/file");
  // The storage path stays on the server.
  assert.equal("storageKey" in seeded, false);

  const file = await app.request(seeded.url);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("content-type"), PPTX);
  assert.match(file.headers.get("content-disposition") ?? "", /attachment; filename="cats-in-english\.pptx"/);
  assert.ok((await file.arrayBuffer()).byteLength > 1000);
});

test("the organizer uploads a PPTX for a session; attendees download it", async () => {
  const petra = await authenticatedCookie("petra@techforward.example");
  const res = await upload(petra, pptxBytes, "opening-keynote.pptx", PPTX, {
    title: "Opening keynote",
    description: "Slides from the main stage",
    sessionId: "s-3",
  });
  assert.equal(res.status, 201);
  const { material } = (await res.json()) as { material: MaterialsBody["materials"][number] };
  assert.equal(material.title, "Opening keynote");
  assert.equal(material.sessionId, "s-3");
  assert.equal(material.sizeBytes, pptxBytes.byteLength);
  assert.equal(material.url, `/api/materials/${material.id}/file`);

  // Stored next to the other materials, in the data volume (not the seed folder).
  const stored = path.join(dir, "files/materials/ev-techforward-2027", `${material.id}.pptx`);
  assert.deepEqual(fs.readFileSync(stored), pptxBytes);

  // Listed for the session filter and downloadable without a session.
  const forSession = (await (await app.request("/api/events/tech-forward/materials?sessionId=s-3")).json()) as MaterialsBody;
  assert.deepEqual(
    forSession.materials.map((m) => m.id),
    [material.id],
  );
  const anonymous = await app.request(material.url);
  assert.equal(anonymous.status, 200);
  assert.deepEqual(Buffer.from(await anonymous.arrayBuffer()), pptxBytes);
});

test("title defaults to the file name and a PDF is accepted", async () => {
  const petra = await authenticatedCookie("petra@techforward.example");
  const res = await upload(petra, pdfBytes, "cats-handout.pdf", "application/pdf");
  assert.equal(res.status, 201);
  const { material } = (await res.json()) as { material: MaterialsBody["materials"][number] };
  assert.equal(material.title, "cats-handout");
  assert.equal(material.contentType, "application/pdf");
  assert.equal(material.sessionId, undefined);
  const file = await app.request(material.url);
  assert.equal(file.headers.get("content-type"), "application/pdf");
});

test("non-PDF/PPTX and empty files are refused with 400", async () => {
  const petra = await authenticatedCookie("petra@techforward.example");
  const text = await upload(petra, Buffer.from("just text"), "notes.txt", "text/plain");
  assert.equal(text.status, 400);

  // A real image renamed to .pdf must fail the magic-byte check.
  const png = await upload(petra, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]), "fake.pdf", "application/pdf");
  assert.equal(png.status, 400);

  const empty = await upload(petra, Buffer.alloc(0), "empty.pdf", "application/pdf");
  assert.equal(empty.status, 400);
});

test("ZIPs, DOCX and broken PowerPoint packages are rejected even with a PPTX name and MIME type", async () => {
  const petra = await authenticatedCookie("petra@techforward.example");
  const mainType = "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml";
  const override = `<Override PartName="/ppt/presentation.xml" ContentType="${mainType}"/>`;
  const fixtures = {
    "ordinary ZIP": zipSync({ "notes.txt": strToU8("This is not a presentation") }),
    DOCX: zipSync({
      "[Content_Types].xml": strToU8('<Types><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
      "word/document.xml": strToU8("<document/>"),
    }),
    "truncated ZIP": Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    "missing presentation part": zipSync({ "[Content_Types].xml": strToU8(`<Types>${override}</Types>`) }),
    "content type only in an XML comment": zipSync({
      "[Content_Types].xml": strToU8(`<Types><!--${override}--></Types>`),
      "ppt/presentation.xml": strToU8("<presentation/>"),
    }),
  };
  for (const [name, bytes] of Object.entries(fixtures)) {
    const res = await upload(petra, Buffer.from(bytes), "renamed.pptx", PPTX);
    assert.equal(res.status, 400, name);
  }
  const generic = await upload(petra, Buffer.from(fixtures["ordinary ZIP"]), "archive.zip", "application/octet-stream");
  assert.equal(generic.status, 400);
});

test("a file above the 50 MB limit is refused with 413", async () => {
  const petra = await authenticatedCookie("petra@techforward.example");
  // 50 MB + 1 byte, with a valid PDF header so only the size check can reject it.
  const tooBig = Buffer.concat([pdfBytes, Buffer.alloc(50 * 1024 * 1024)]);
  const res = await upload(petra, tooBig, "huge.pdf", "application/pdf");
  assert.equal(res.status, 413);
});

test("only the organizer of that event uploads and deletes", async () => {
  const jana = await authenticatedCookie("jana@techforward.example");
  const anonymous = await upload(undefined, pdfBytes, "slides.pdf", "application/pdf");
  assert.ok(anonymous.status === 401 || anonymous.status === 403);

  const attendee = await upload(jana, pdfBytes, "slides.pdf", "application/pdf");
  assert.equal(attendee.status, 403);

  const petra = await authenticatedCookie("petra@techforward.example");
  const created = await upload(petra, pdfBytes, "delete-me.pdf", "application/pdf");
  assert.equal(created.status, 201);
  const { material } = (await created.json()) as { material: MaterialsBody["materials"][number] };

  const attendeeDelete = await app.request(`/api/materials/${material.id}`, { method: "DELETE", headers: { cookie: jana } });
  assert.equal(attendeeDelete.status, 403);
  assert.equal(fs.existsSync(path.join(dir, "files/materials/ev-techforward-2027", `${material.id}.pdf`)), true);

  const organizerDelete = await app.request(`/api/materials/${material.id}`, { method: "DELETE", headers: { cookie: petra } });
  assert.equal(organizerDelete.status, 200);
  assert.equal(fs.existsSync(path.join(dir, "files/materials/ev-techforward-2027", `${material.id}.pdf`)), false);
  assert.equal((await app.request(`/api/materials/${material.id}/file`)).status, 404);
});

test("an unknown material and a session of another event are 404 / 422", async () => {
  assert.equal((await app.request("/api/materials/mat-does-not-exist/file")).status, 404);
  const petra = await authenticatedCookie("petra@techforward.example");
  assert.equal((await app.request("/api/materials/mat-does-not-exist", { method: "DELETE", headers: { cookie: petra } })).status, 404);

  const wrongSession = await upload(petra, pdfBytes, "slides.pdf", "application/pdf", { sessionId: "s-unknown" });
  assert.equal(wrongSession.status, 422);
});

test("the seeded file survives a demo reset", async () => {
  const petra = await authenticatedCookie("petra@techforward.example");
  const res = await app.request("/api/demo/reset", { method: "POST", headers: { cookie: petra } });
  assert.ok(res.status === 200 || res.status === 204);
  const { materials } = (await (await app.request("/api/events/tech-forward/materials")).json()) as MaterialsBody;
  assert.ok(materials.some((m) => m.id === "mat-2"));
  assert.equal((await app.request("/api/materials/mat-2/file")).status, 200);
});
