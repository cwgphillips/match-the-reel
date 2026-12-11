import type {
  CountryCode,
  CountryOption,
  StreamingProviderOption,
} from '../types/models';

export const DEFAULT_COUNTRY: CountryCode = 'GB';

export const COUNTRY_OPTIONS: readonly CountryOption[] = [
  { code: 'GB', name: 'United Kingdom (GB)' },
  { code: 'US', name: 'United States (US)' },
  { code: 'IE', name: 'Ireland (IE)' },
  { code: 'CA', name: 'Canada (CA)' },
  { code: 'AU', name: 'Australia (AU)' },
  { code: 'DE', name: 'Germany (DE)' },
  { code: 'FR', name: 'France (FR)' },
];

export const STREAMING_PROVIDERS: readonly StreamingProviderOption[] = [
  { id: 'netflix', name: 'Netflix' },
  { id: 'amazon_prime', name: 'Amazon Prime Video' },
  { id: 'disney_plus', name: 'Disney+' },
  { id: 'bbc_iplayer', name: 'BBC iPlayer' },
  { id: 'itvx', name: 'ITVX' },
  { id: 'channel_4', name: 'Channel 4' },
  { id: 'apple_tv_plus', name: 'Apple TV+' },
  { id: 'now_tv', name: 'NOW' },
  { id: 'mubi', name: 'MUBI' },
  { id: 'bfi_player', name: 'BFI Player' },
];