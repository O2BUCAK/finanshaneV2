import { describe, it, expect } from 'vitest';
import { parseTurkishNumber, parseTurkishDate, parseStatementFile } from '../utils/statementParser';

describe('Turkish Statement & Currency Parser', () => {
  it('correctly parses Turkish decimal formats', () => {
    const res1 = parseTurkishNumber('1.250,50 TL');
    expect(res1.amount).toBe(1250.50);
    expect(res1.isNegative).toBe(false);

    const res2 = parseTurkishNumber('- 450,25 ₺');
    expect(res2.amount).toBe(450.25);
    expect(res2.isNegative).toBe(true);

    const res3 = parseTurkishNumber('(120,00)');
    expect(res3.amount).toBe(120.00);
    expect(res3.isNegative).toBe(true);
  });

  it('correctly parses various Turkish date formats', () => {
    const d1 = parseTurkishDate('15.01.2026');
    expect(d1.getFullYear()).toBe(2026);
    expect(d1.getMonth()).toBe(0); // January
    expect(d1.getDate()).toBe(15);

    const d2 = parseTurkishDate('2026-03-20');
    expect(d2.getFullYear()).toBe(2026);
    expect(d2.getMonth()).toBe(2); // March
    expect(d2.getDate()).toBe(20);
  });

  it('parses heavily quoted CSV fields quickly without quadratic slowdown', async () => {
    // Regression payload with thousands of escaped quotes inside a quoted field
    const escapedQuotes = 'a""'.repeat(15000);
    const csvContent = `Tarih,Açıklama,Tutar\n15.01.2026,"${escapedQuotes}",-125,50\n16.01.2026,"MARKET HARCAMASI",-250,00\n`;
    const file = new File([csvContent], 'ekstre.csv', { type: 'text/csv' });

    const start = performance.now();
    const rows = await parseStatementFile(file, 'auto', 'acc-1', 'user-1', [
      { id: 'market', name: 'Market', type: 'expense', balance: 0 } as any,
    ]);
    const elapsedMs = performance.now() - start;

    expect(rows.length).toBe(2);
    expect(elapsedMs).toBeLessThan(1000);
  });

  it('parses unclosed/malformed quoted CSV without hanging', async () => {
    const malformed = 'Tarih,Açıklama,Tutar\n' + '"'.repeat(40000) + 'a';
    const file = new File([malformed], 'malformed.csv', { type: 'text/csv' });

    const start = performance.now();
    await parseStatementFile(file, 'auto', 'acc-1', 'user-1', []);
    const elapsedMs = performance.now() - start;

    expect(elapsedMs).toBeLessThan(1000);
  });

  it('rejects oversized or disallowed statement files directly in parseStatementFile', async () => {
    const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'huge.csv', { type: 'text/csv' });
    await expect(parseStatementFile(oversized, 'auto', 'acc-1', 'user-1', [])).rejects.toThrow('5 MB');

    const badExt = new File(['hello'], 'script.exe', { type: 'text/plain' });
    await expect(parseStatementFile(badExt, 'auto', 'acc-1', 'user-1', [])).rejects.toThrow('uzantısı');
  });
});
