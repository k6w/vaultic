const cue = String.raw`(?:verification\s+code|security\s+code|confirmation\s+code|authentication\s+code|(?:sign[ -]?in|login|log[ -]?in|access)\s+code|one[ -]time(?:\s+(?:password|code|passcode))?|your\s+(?:temporary\s+)?code|passcode|OTP|2FA\s+code)`;
const digits = String.raw`(?:\d{3}[ -]\d{3}|\d{4}[ -]\d{4}|\d{4,8})`;
const boundedCode = String.raw`(?<![\w/.-])(${digits})(?![\w/-]|\.\d)`;
const codeAfterCue = new RegExp(String.raw`\b${cue}\b[\s:=#–—-]*(?:(?:is|below)\b[\s:=#–—-]*)?${boundedCode}`, 'gi');
const codeBeforeCue = new RegExp(String.raw`${boundedCode}\s*(?:(?:(?:is|as)\s+)?(?:your\s+)?|[:–—-]\s*)\b${cue}\b`, 'gi');

export function mentionsVerificationCode(value: string): boolean {
  return new RegExp(String.raw`\b${cue}\b`, 'i').test(value.slice(0, 4000));
}

export function detectVerificationCode(...sources: string[]): string | null {
  const candidates = new Set<string>();
  for (const source of sources) {
    const text = source.slice(0, 12_000)
      .replace(/\r/g, '')
      .split(/^\s*>|^On .*wrote:|^[- ]*Original Message[- ]*$/mi)[0];
    for (const pattern of [codeAfterCue, codeBeforeCue]) {
      for (const match of text.matchAll(pattern)) candidates.add(match[1].replace(/[ -]/g, ''));
    }
  }
  return candidates.size === 1 ? [...candidates][0] : null;
}

/** Extract visible text from HTML email without rendering it or loading resources. */
export function emailHtmlText(html: string): string {
  return html.slice(0, 40_000)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(head|script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\/?(?:br|div|p|tr|li|h[1-6])\b[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:nbsp|ensp|emsp);/gi, ' ')
    .replace(/&#(x[\da-f]+|\d+);/gi, (_, value: string) => {
      const decimal = !value.toLowerCase().startsWith('x');
      const codePoint = Number.parseInt(decimal ? value : value.slice(1), decimal ? 10 : 16);
      return codePoint >= 32 && codePoint <= 126 ? String.fromCharCode(codePoint) : ' ';
    });
}
