/** The two sizes every project image comes in, for the browser to pick from. */
export const imageSrcset = (src: string): string => `${src.replace(/\.webp$/, '-800.webp')} 800w, ${src} 1600w`
