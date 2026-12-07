// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { loadScript, loadStylesheet, whenIdleAfterLoad } from '../public/src/utils/loadScript.js';

describe('loadScript', () => {
    afterEach(() => {
        document.head.innerHTML = '';
        document.body.innerHTML = '';
    });

    it('adds the script with its integrity hash and attributes, and resolves once it loads', async () => {
        const parent = document.createElement('div');
        const promise = loadScript('/lib.js', { integrity: 'sha384-abc', attributes: { 'data-name': 'x' }, parent });

        const script = parent.querySelector('script');
        expect(script.getAttribute('src')).toBe('/lib.js');
        expect(script.integrity).toBe('sha384-abc');
        expect(script.crossOrigin).toBe('anonymous');
        expect(script.getAttribute('data-name')).toBe('x');

        script.dispatchEvent(new Event('load'));
        await expect(promise).resolves.toBe(script);
    });

    it('defaults to the head, without integrity, and rejects when the script fails', async () => {
        const promise = loadScript('/missing.js');
        const script = document.head.querySelector('script');
        expect(script.hasAttribute('integrity')).toBe(false);
        expect(script.hasAttribute('crossorigin')).toBe(false);

        script.dispatchEvent(new Event('error'));
        await expect(promise).rejects.toThrow('Failed to load /missing.js');
    });
});

describe('loadStylesheet', () => {
    afterEach(() => {
        document.head.innerHTML = '';
        vi.restoreAllMocks();
    });

    it('goes in just before styles.css, with its integrity hash, and resolves once it loads', async () => {
        document.head.innerHTML = '<link rel="stylesheet" href="/other.css"><link rel="stylesheet" href="/styles.css">';
        const promise = loadStylesheet('/lib.css', { integrity: 'sha256-abc' });

        const links = [...document.head.querySelectorAll('link')].map(l => l.getAttribute('href'));
        expect(links).toEqual(['/other.css', '/lib.css', '/styles.css']);
        const link = document.head.querySelector('link[href="/lib.css"]');
        expect(link.integrity).toBe('sha256-abc');
        expect(link.crossOrigin).toBe('anonymous');

        link.dispatchEvent(new Event('load'));
        await expect(promise).resolves.toBe(link);
    });

    it('falls back to the end of the head, and still resolves when the stylesheet fails', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const promise = loadStylesheet('/missing.css');
        const link = document.head.querySelector('link');
        expect(link.hasAttribute('integrity')).toBe(false);

        link.dispatchEvent(new Event('error'));
        await expect(promise).resolves.toBe(link);
        expect(warn).toHaveBeenCalledWith('Failed to load stylesheet /missing.css');
    });

    it('does not add a stylesheet that is already on the page', async () => {
        document.head.innerHTML = '<link rel="stylesheet" href="/lib.css">';
        const existing = document.head.querySelector('link');
        await expect(loadStylesheet('/lib.css')).resolves.toBe(existing);
        expect(document.head.querySelectorAll('link')).toHaveLength(1);
    });
});

describe('whenIdleAfterLoad', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        delete window.requestIdleCallback;
        vi.useRealTimers();
    });

    it('waits for the load event, then for an idle moment', () => {
        Object.defineProperty(document, 'readyState', { value: 'interactive', configurable: true });
        window.requestIdleCallback = vi.fn((callback) => callback());
        const task = vi.fn();

        whenIdleAfterLoad(task);
        expect(task).not.toHaveBeenCalled();

        window.dispatchEvent(new Event('load'));
        expect(window.requestIdleCallback).toHaveBeenCalledWith(expect.any(Function), { timeout: 3000 });
        expect(task).toHaveBeenCalledTimes(1);
    });

    it('runs soon after an already-loaded page, without requestIdleCallback', () => {
        vi.useFakeTimers();
        Object.defineProperty(document, 'readyState', { value: 'complete', configurable: true });
        const task = vi.fn();

        whenIdleAfterLoad(task);
        expect(task).not.toHaveBeenCalled();
        vi.runAllTimers();
        expect(task).toHaveBeenCalledTimes(1);
    });
});
