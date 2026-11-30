/** Vite turns `import x from 'file?url'` into the file's served address (used for the alumni map's boundary data). */
declare module '*?url' {
  const url: string;
  export default url;
}

/** Vite sets this at build time: true in the production build, false on the dev server (and in browser tests). */
interface ImportMeta {
  readonly env: {readonly PROD: boolean};
}
