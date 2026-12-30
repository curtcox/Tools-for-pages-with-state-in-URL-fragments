// Data-only reference for the draft in spec/export-bundle.md.
import { bytes, text } from '../../src/core/bytes.js';
import { cidLength, isCID } from '../../src/core/cid.js';
import { KIB } from '../../src/core/limits.js';
import { MEDIA, VERB, SpecError, exactKeys } from './deep-links.mjs';

const MAX_MANIFEST_BYTES = 64 * KIB;
const MAX_EXPORTS = 256;

export function parseExportBundle(input) {
  if (typeof input !== 'string' && !(input instanceof Uint8Array)) {
    throw new SpecError('encoding', 'Expected a UTF-8 manifest.');
  }
  if (input.length > MAX_MANIFEST_BYTES) throw new SpecError('size', 'Manifest too large.');
  const raw = typeof input === 'string' ? bytes(input) : input;
  if (raw.byteLength > MAX_MANIFEST_BYTES) throw new SpecError('size', 'Manifest too large.');

  let manifest;
  try {
    manifest = JSON.parse(text(raw));
  } catch {
    throw new SpecError('encoding', 'Manifest is not UTF-8 JSON.');
  }

  exactKeys(manifest, ['format', 'version', 'exports'], [], 'manifest');
  if (manifest.format !== '256t-export-bundle') throw new SpecError('format', 'Unknown export bundle format.');
  if (manifest.version !== 1) throw new SpecError('version', 'Unsupported export bundle version.');
  if (!Array.isArray(manifest.exports) || !manifest.exports.length || manifest.exports.length > MAX_EXPORTS) {
    throw new SpecError('exports', 'A bundle must have 1 to 256 exports.');
  }

  const seen = new Set();
  for (const entry of manifest.exports) {
    exactKeys(entry, ['service', 'mediaType', 'cid', 'access'], [], 'entry');
    if (typeof entry.service !== 'string' || !VERB.test(entry.service)) throw new SpecError('service', 'Invalid service identifier.');
    if (typeof entry.mediaType !== 'string' || !MEDIA.test(entry.mediaType)) throw new SpecError('media', 'Invalid export media type.');
    if (!isCID(entry.cid) || cidLength(entry.cid) === 0) throw new SpecError('cid', 'Expected the CID of a nonempty export.');
    if (entry.access !== 'public' && entry.access !== 'sealed') throw new SpecError('access', 'Unknown export access mode.');

    const key = `${entry.service}:${entry.cid}`;
    if (seen.has(key)) throw new SpecError('duplicate', 'Repeated service and CID.');
    seen.add(key);
  }
  return manifest;
}
