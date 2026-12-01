/**
 * Veltrion's adapter around the vendored libcurl.js transport.
 *
 * Two mismatches with bare-mux 2.x are fixed here so the vendored bundle stays
 * byte-identical to the npm release:
 *
 *  • request headers arrive as a plain object, but the transport iterates them
 *    as pairs (`for (const [k, v] of headers)`), which throws
 *    "headers is not iterable" and kills every request.
 *  • response headers come back as an array of pairs, while bare-mux/scramjet
 *    expect a plain object — an array turns into {"0": "Server", "1": "Date"},
 *    the content type is lost and pages render as plain text.
 */
import { LibcurlClient } from "./index.mjs";

function toPairs(headers) {
  if (!headers) return [];
  if (typeof headers[Symbol.iterator] === "function") return [...headers];
  return Object.entries(headers);
}

function toRecord(headers) {
  if (!headers) return {};
  if (typeof headers[Symbol.iterator] !== "function") return headers;
  const record = {};
  for (const [name, value] of headers) record[name] = Array.isArray(value) ? value.join(", ") : value;
  return record;
}

export class VeltrionLibcurlClient extends LibcurlClient {
  async request(remote, method, body, headers, signal) {
    const response = await super.request(remote, method, body, toPairs(headers), signal);
    return { ...response, headers: toRecord(response.headers) };
  }
}

export default VeltrionLibcurlClient;
