import { describe, it, expect } from 'vitest';
import { escapeHtml, sanitizeInput, maskIban, maskCardNumber, maskEmail } from '../utils/security';
import { encryptData, decryptData } from '../utils/crypto';

describe('Security & Sanitization Utilities', () => {
  it('escapes HTML tags to prevent XSS attacks', () => {
    const raw = '<script>alert("xss")</script>&"\'';
    const escaped = escapeHtml(raw);
    expect(escaped).not.toContain('<script>');
    expect(escaped).toContain('&lt;script&gt;');
    expect(escaped).toContain('&amp;');
    expect(escaped).toContain('&quot;');
  });

  it('sanitizes input and strips ASCII control characters', () => {
    const dangerous = 'Normal Text\x00\x08\x1F With Hidden Chars   ';
    const sanitized = sanitizeInput(dangerous, 20);
    expect(sanitized).toBe('Normal Text With Hid');
  });

  it('masks IBAN numbers according to KVKK privacy standards', () => {
    const iban = 'TR330006100519789012345678';
    const masked = maskIban(iban);
    expect(masked).toBe('TR33 **** **** **** **** 5678');
  });

  it('masks credit card numbers safely', () => {
    const card = '5428 1234 5678 9012';
    const masked = maskCardNumber(card);
    expect(masked).toBe('**** **** **** 9012');
  });

  it('masks user emails according to KVKK standards', () => {
    const email = 'ersinozbucak@gmail.com';
    const masked = maskEmail(email);
    expect(masked).toBe('er***k@gmail.com');
  });

  it('encrypts and decrypts sensitive data correctly with AES-256', () => {
    const secret = { iban: 'TR123456', note: 'Gizli Aile Notu' };
    const encrypted = encryptData(secret);
    expect(encrypted).not.toBe('');
    expect(encrypted).not.toContain('Gizli Aile Notu');

    const decrypted = decryptData(encrypted);
    expect(decrypted).toEqual(secret);
  });
});

describe('HTTP Security Headers & CORS Policy', () => {
  it('configures all required security headers and strict CORS in vercel.json', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const vercelConfig = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8')
    );

    expect(Array.isArray(vercelConfig.headers)).toBe(true);
    const rootRule = vercelConfig.headers.find((h: { source: string }) => h.source === '/(.*)');
    expect(rootRule).toBeDefined();

    const headerMap = new Map<string, string>(
      rootRule.headers.map((item: { key: string; value: string }) => [
        item.key.toLowerCase(),
        item.value,
      ])
    );

    expect(headerMap.get('strict-transport-security')).toContain('max-age=63072000');
    expect(headerMap.get('strict-transport-security')).toContain('includeSubDomains');
    expect(headerMap.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(headerMap.get('x-content-type-options')).toBe('nosniff');
    expect(headerMap.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(headerMap.get('permissions-policy')).toContain('camera=()');
    expect(headerMap.get('cross-origin-opener-policy')).toBe('same-origin-allow-popups');
    expect(headerMap.get('cross-origin-resource-policy')).toBe('same-origin');

    const csp = headerMap.get('content-security-policy') || '';
    const scriptSrc = csp.split(';').find((d) => d.trim().startsWith('script-src')) || '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");

    expect(headerMap.get('access-control-allow-origin')).toBe('https://finans.ozbucak.com.tr');
    expect(headerMap.get('access-control-allow-origin')).not.toBe('*');
  });

  it('enforces security headers and strict origin allowlist on Express API routes', async () => {
    const http = await import('node:http');
    const { default: app } = await import('../../api/index');
    const server = http.createServer(app);

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;

    try {
      const trustedRes = await fetch(`http://127.0.0.1:${port}/api/health`, {
        headers: { Origin: 'https://finans.ozbucak.com.tr' },
      });
      expect(trustedRes.status).toBe(200);
      expect(trustedRes.headers.get('x-content-type-options')).toBe('nosniff');
      expect(trustedRes.headers.get('x-frame-options')).toBe('SAMEORIGIN');
      expect(trustedRes.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
      expect(trustedRes.headers.get('permissions-policy')).toContain('camera=()');
      expect(trustedRes.headers.get('cross-origin-opener-policy')).toBe('same-origin-allow-popups');
      expect(trustedRes.headers.get('cross-origin-resource-policy')).toBe('same-origin');
      const apiCsp = trustedRes.headers.get('content-security-policy') || '';
      const apiScriptSrc = apiCsp.split(';').find((d) => d.trim().startsWith('script-src')) || '';
      expect(apiCsp).toContain("frame-ancestors 'self'");
      expect(apiCsp).not.toContain("'unsafe-eval'");
      expect(apiScriptSrc).not.toContain("'unsafe-inline'");
      expect(trustedRes.headers.get('access-control-allow-origin')).toBe('https://finans.ozbucak.com.tr');
      expect(trustedRes.headers.get('x-powered-by')).toBeNull();

      const untrustedRes = await fetch(`http://127.0.0.1:${port}/api/health`, {
        headers: { Origin: 'https://evil.example' },
      });
      expect(untrustedRes.headers.get('access-control-allow-origin')).toBeNull();

      const preflightRes = await fetch(`http://127.0.0.1:${port}/api/chat`, {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil.example' },
      });
      expect(preflightRes.status).toBe(403);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

