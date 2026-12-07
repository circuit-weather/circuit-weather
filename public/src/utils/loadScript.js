/**
 * Adds a classic script to the page and resolves once it has run.
 * Third-party libraries are loaded this way so they never block the first render.
 *
 * @param {string} src
 * @param {Object} [options]
 * @param {string} [options.integrity] - Subresource Integrity hash
 * @param {Object<string, string>} [options.attributes] - Extra attributes (e.g. data-*)
 * @param {Element} [options.parent] - Where to add it (default: document.head)
 * @returns {Promise<HTMLScriptElement>}
 */
export function loadScript(src, options = {}) {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        if (options.integrity) {
            script.integrity = options.integrity;
            script.crossOrigin = 'anonymous';
        }
        for (const [name, value] of Object.entries(options.attributes || {})) {
            script.setAttribute(name, value);
        }
        script.addEventListener('load', () => resolve(script), { once: true });
        script.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
        (options.parent || document.head).appendChild(script);
    });
}

/**
 * Adds a stylesheet without holding up the first render, and resolves once it
 * has loaded (or failed: a missing stylesheet leaves the map unstyled, which
 * is no worse than when it blocked the page, so it never stops the map).
 * It goes in just before the app's own styles.css, the place it had in the
 * HTML, so styles.css still wins any rule of equal specificity.
 *
 * @param {string} href
 * @param {Object} [options]
 * @param {string} [options.integrity] - Subresource Integrity hash
 * @returns {Promise<HTMLLinkElement>}
 */
export function loadStylesheet(href, options = {}) {
    const existing = document.querySelector(`link[rel="stylesheet"][href="${href}"]`);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        if (options.integrity) {
            link.integrity = options.integrity;
            link.crossOrigin = 'anonymous';
        }
        const done = () => resolve(link);
        link.addEventListener('load', done, { once: true });
        link.addEventListener('error', () => {
            console.warn(`Failed to load stylesheet ${href}`);
            done();
        }, { once: true });
        const appStyles = document.querySelector('link[rel="stylesheet"][href="/styles.css"]');
        if (appStyles) appStyles.before(link);
        else document.head.appendChild(link);
    });
}

/**
 * Runs `task` once the page has loaded and the main thread is idle, so
 * non-essential work never competes with the first render.
 * @param {Function} task
 */
export function whenIdleAfterLoad(task) {
    const schedule = () => {
        if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(() => task(), { timeout: 3000 });
        } else {
            setTimeout(task, 1);
        }
    };
    if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule, { once: true });
}
