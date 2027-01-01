// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

// index.html sets the theme with a small inline <script> so the first paint
// doesn't wait for a request. The CSP only lets it run because its SHA-256 is
// listed in script-src, in both the <meta> CSP and public/_headers.
const html = readFileSync(resolve(process.cwd(), 'public/index.html'), 'utf8');
const headers = readFileSync(resolve(process.cwd(), 'public/_headers'), 'utf8');

const doc = new DOMParser().parseFromString(html, 'text/html');

// Executable inline scripts only: not JSON-LD, not external ones
const inlineScripts = [...doc.querySelectorAll('script:not([src])')]
    .filter((el) => !el.type || el.type === 'text/javascript')
    .map((el) => el.textContent);
const themeScript = inlineScripts.find((s) => s.includes("getItem('theme')"));

const scriptSrc = (csp) => csp.match(/script-src ([^;]*);/)[1].split(/\s+/);
const metaCsp = doc.querySelector('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
const headerCsp = headers.match(/Content-Security-Policy: (.*)/)[1];

describe('inline theme script in index.html', () => {
    it('is the only executable inline script', () => {
        expect(inlineScripts).toHaveLength(1);
        expect(themeScript).toBeDefined();
    });

    it('is allowed by its hash in both CSPs', () => {
        const hash = `'sha256-${createHash('sha256').update(themeScript, 'utf8').digest('base64')}'`;
        const hint = `The inline theme script changed: its hash is now ${hash}. Put it in script-src in both public/index.html and public/_headers.`;
        expect(scriptSrc(metaCsp), hint).toContain(hash);
        expect(scriptSrc(headerCsp), hint).toContain(hash);
    });

    it('still forbids other inline scripts (no unsafe-inline in script-src)', () => {
        expect(scriptSrc(metaCsp)).not.toContain("'unsafe-inline'");
        expect(scriptSrc(headerCsp)).not.toContain("'unsafe-inline'");
    });

    it('runs after the theme-color meta tag, and loads theme.js without blocking', () => {
        const meta = doc.querySelector('meta[name="theme-color"]');
        const script = [...doc.querySelectorAll('script:not([src])')].find((el) => el.textContent === themeScript);
        expect(meta.compareDocumentPosition(script) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        const external = doc.querySelector('script[src="/theme.js"]');
        // jsdom doesn't reflect async/defer as properties, so read the attributes
        expect(external.hasAttribute('async')).toBe(true);
        expect(external.hasAttribute('defer')).toBe(false);
    });

    describe('behaviour', () => {
        beforeEach(() => {
            document.head.innerHTML = '<meta name="theme-color" content="#e10600">';
            document.documentElement.removeAttribute('data-theme');
            localStorage.clear();
        });
        const run = () => new Function(themeScript)();
        const themeColor = () => document.head.querySelector('meta[name="theme-color"]').content;

        it('uses a saved theme', () => {
            localStorage.setItem('theme', 'dark');
            run();
            expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
            expect(themeColor()).toBe('#1e293b');

            localStorage.setItem('theme', 'light');
            run();
            expect(document.documentElement.getAttribute('data-theme')).toBe('light');
            expect(themeColor()).toBe('#e10600');
        });

        it('ignores an invalid saved value and falls back to the system preference', () => {
            localStorage.setItem('theme', '"><img src=x onerror=alert(1)>');
            window.matchMedia = (q) => ({ matches: q === '(prefers-color-scheme: dark)' });
            run();
            expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

            window.matchMedia = () => ({ matches: false });
            run();
            expect(document.documentElement.getAttribute('data-theme')).toBe('light');
        });

        it('does not throw when storage is unavailable', () => {
            const original = Object.getOwnPropertyDescriptor(window, 'localStorage');
            Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
            try {
                expect(run).not.toThrow();
            } finally {
                Object.defineProperty(window, 'localStorage', original);
            }
        });
    });
});
