declare module '*/vendor/pdfkit.cjs';
declare module '*/vendor/bidi.mjs';
declare module '*/dist/export.js' {
  export function snapshot(destination:string,source:string,fixture?:unknown):void;
}
