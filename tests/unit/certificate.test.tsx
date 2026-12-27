import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CertificateArt } from '../../src/components/lms/CertificateArt';
import { fitText, initials, jpegToPdf } from '../../src/lib/certificate';

const base = { recipient: 'Dev Kapoor', company: 'Sahyadri Cloud Pvt. Ltd.', course: 'Protecting personal data', code: 'ATLAS-5E79949C', issuedAt: '2026-12-24' };

describe('Course certificate', () => {
  it('names the person, the company, the course, the date and the number', () => {
    const svg = renderToStaticMarkup(<CertificateArt {...base} />);
    for (const text of ['Dev Kapoor', 'Sahyadri Cloud Pvt. Ltd.', 'Protecting personal data', '24 December 2026', 'ATLAS-5E79949C', '>SC<']) expect(svg).toContain(text);
    // The customer's company gives it; our part is one line at the foot.
    expect(svg).toMatch(/Powered by<[\s\S]*>atlas</);
    expect(svg).not.toContain('hvt');
    expect(svg).not.toContain('Valid until');
    expect(renderToStaticMarkup(<CertificateArt {...base} expiresAt="2027-12-24" />)).toContain('Valid until 24 December 2027');
  });

  it('two certificates on one page do not share drawing ids', () => {
    const svg = renderToStaticMarkup(<><CertificateArt {...base} /><CertificateArt {...base} /></>);
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('takes initials from the company, not from Pvt. Ltd.', () => {
    expect(['Atlas Technologies Pvt. Ltd.', 'Zoho', 'The Bombay Store Limited', 'Pvt Ltd', 'आकाश इन्फोटेक'].map(initials)).toEqual(['AT', 'Z', 'BS', '•', 'आइ']);
  });

  it('shrinks or splits long text so it stays on the paper', () => {
    expect(fitText('Dev Kapoor', 74, 800, 1, 0.42)).toEqual({ size: 74, lines: ['Dev Kapoor'] });
    expect(fitText('A'.repeat(60), 74, 800, 1, 0.42).size).toBeLessThan(33);
    const course = fitText('Handling customer complaints and refunds in line with the Consumer Protection Act', 29, 780, 2, 0.53);
    expect(course.lines).toHaveLength(2);
    expect(course.lines.join(' ')).toBe('Handling customer complaints and refunds in line with the Consumer Protection Act');
  });

  it('writes a PDF whose table points at each part', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
    const text = new TextDecoder('latin1').decode(jpegToPdf(jpeg, 3564, 2520));
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('/Width 3564 /Height 2520');
    const at = Number(text.match(/startxref\n(\d+)/)![1]);
    expect(text.slice(at, at + 4)).toBe('xref');
    [...text.slice(at).matchAll(/(\d{10}) 00000 n/g)].forEach((m, i) => expect(text.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });
});
