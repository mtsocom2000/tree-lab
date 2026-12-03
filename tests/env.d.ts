declare module 'three' {
  const THREE: any;
  export = THREE;
}

declare namespace THREE {
  type BufferGeometry = any;
}

declare module 'node:fs' {
  export function readFileSync(path: string | URL, encoding: BufferEncoding): string;
}

declare module '../scripts/coverage-util.mjs' {
  export function coverageOfGeos(geos: any[], H: number, R: number, S?: number): number;
}
