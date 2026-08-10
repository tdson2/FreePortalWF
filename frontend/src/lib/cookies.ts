import { parseRawDumpBytes } from "./format";

/** Unlike extractPrintablePayload, this keeps CR/LF as real line breaks
 * (everything else non-printable is dropped) so header lines stay separable
 * — needed to anchor a regex on "Cookie:"/"Set-Cookie:" at line start. */
function reconstructText(rawDump: string): string {
  return parseRawDumpBytes(rawDump)
    .map((b) => {
      if (b === 0x0d) return "\r";
      if (b === 0x0a) return "\n";
      if (b >= 0x20 && b <= 0x7e) return String.fromCharCode(b);
      return "";
    })
    .join("");
}

export interface Cookie {
  name: string;
  value: string;
  source: "Cookie" | "Set-Cookie";
}

function splitPairs(raw: string, source: Cookie["source"]): Cookie[] {
  return raw
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((pair) => {
      const eq = pair.indexOf("=");
      return eq === -1
        ? { name: pair, value: "", source }
        : { name: pair.slice(0, eq).trim(), value: pair.slice(eq + 1).trim(), source };
    });
}

/** Pulls cookie name/value pairs out of a packet's "Cookie:" request header
 * and/or "Set-Cookie:" response header(s) — only possible at all because
 * this is plaintext HTTP; on TLS/HTTPS traffic the header bytes are
 * ciphertext and this will always come back empty. */
export function extractCookies(rawDump: string): Cookie[] {
  const text = reconstructText(rawDump);
  const cookies: Cookie[] = [];

  const cookieHeader = text.match(/^cookie:[ \t]*(.+)$/im);
  if (cookieHeader) cookies.push(...splitPairs(cookieHeader[1], "Cookie"));

  const setCookieRe = /^set-cookie:[ \t]*(.+)$/gim;
  let match: RegExpExecArray | null;
  while ((match = setCookieRe.exec(text))) {
    cookies.push(...splitPairs(match[1].split(";")[0], "Set-Cookie"));
  }

  return cookies;
}
