export type Properties = Record<string, string | number | boolean | null>;
export interface Options {
  key: string;
  endpoint: string;
  consent: boolean;
  userId?: string;
  country?: string;
  captureClicks?: boolean;
  autoPageview?: boolean;
  flushInterval?: number;
  onError?: (error: unknown) => void;
}
export interface Tracker {
  track(name: string, properties?: Properties): void;
  page(): void;
  identify(id: string): void;
  flush(): Promise<boolean>;
  setConsent(value: boolean): void;
  reset(): void;
  destroy(): void;
}
export function init(options: Options): Tracker;
