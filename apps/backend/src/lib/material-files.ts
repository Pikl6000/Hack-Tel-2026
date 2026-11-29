import { unzipSync } from "fflate";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { MATERIAL_PDF, MATERIAL_PPTX } from "@hacktel/shared";

const PRESENTATION_PART = "ppt/presentation.xml";
const PRESENTATION_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml";
// Inspect only the package manifest; never inflate all slides, media, or an unbounded XML entry.
const MAX_MANIFEST_BYTES = 1024 * 1024;
const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, processEntities: false });

/** A ZIP signature also matches DOCX/XLSX and ordinary archives. Check the OOXML package type. */
export function materialFileType(raw: Buffer): string | undefined {
  if (raw.subarray(0, 5).toString("latin1") === "%PDF-") return MATERIAL_PDF;
  if (raw[0] !== 0x50 || raw[1] !== 0x4b || raw[2] !== 0x03 || raw[3] !== 0x04) return undefined;

  try {
    let hasPresentation = false;
    const entries = unzipSync(raw, {
      filter: (file) => {
        if (file.name === PRESENTATION_PART && file.originalSize > 0) hasPresentation = true;
        return file.name === "[Content_Types].xml" && file.originalSize <= MAX_MANIFEST_BYTES;
      },
    });
    const manifest = entries["[Content_Types].xml"];
    if (!hasPresentation || !manifest) return undefined;
    const xml = Buffer.from(manifest).toString("utf8");
    if (XMLValidator.validate(xml) !== true) return undefined;
    const overrides = parser.parse(xml)?.Types?.Override;
    const parts = Array.isArray(overrides) ? overrides : [overrides];
    if (parts.some((part) => part?.["@_PartName"] === `/${PRESENTATION_PART}` && part?.["@_ContentType"] === PRESENTATION_TYPE)) {
      return MATERIAL_PPTX;
    }
  } catch {
    // Truncated ZIPs, invalid compressed data and malformed manifests are unsupported files.
  }
  return undefined;
}
