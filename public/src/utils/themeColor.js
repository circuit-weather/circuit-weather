/** Colour of the track outline and range circles in the current theme. */
export function getRangeCircleColor() {
    const style = getComputedStyle(document.documentElement);
    const color = style.getPropertyValue('--color-range-circle').trim();
    if (color) return color;

    // Fallback if CSS variables are not yet loaded (e.g. during early init)
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    return isDark ? '#ff6b5b' : '#e10600';
}
