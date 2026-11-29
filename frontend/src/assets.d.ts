/** Vite turns `import x from 'file?url'` into the file's served address (used for the alumni map's boundary data). */
declare module '*?url' {
  const url: string;
  export default url;
}
