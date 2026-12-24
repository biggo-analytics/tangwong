declare module 'virtual:spy-pieces' {
  export const pieces: Readonly<Record<string, readonly [x: number, y: number, width: number, height: number]>>;
  export const url: string;
}
