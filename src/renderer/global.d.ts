import type { IslandBridgeApi } from '../preload';

interface EyeDropperResult {
  sRGBHex: string;
}

interface EyeDropperCtor {
  new (): {
    open(): Promise<EyeDropperResult>;
  };
}

declare global {
  interface Window {
    axiomIsland?: IslandBridgeApi;
    EyeDropper?: EyeDropperCtor;
  }
}

export {};
