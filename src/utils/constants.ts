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

export interface DiscoveryOption {
  value: string;
  label: string;
}

export const FILM_GENRE_OPTIONS: readonly DiscoveryOption[] = [
  { value: 'Q188473', label: 'Action' },
  { value: 'Q319221', label: 'Adventure' },
  { value: 'Q202866', label: 'Animation' },
  { value: 'Q645928', label: 'Biography' },
  { value: 'Q157443', label: 'Comedy' },
  { value: 'Q959790', label: 'Crime' },
  { value: 'Q93204', label: 'Documentary' },
  { value: 'Q130232', label: 'Drama' },
  { value: 'Q1361932', label: 'Family' },
  { value: 'Q157394', label: 'Fantasy' },
  { value: 'Q1257444', label: 'History' },
  { value: 'Q200092', label: 'Horror' },
  { value: 'Q842256', label: 'Musical' },
  { value: 'Q1200678', label: 'Mystery' },
  { value: 'Q1054574', label: 'Romance' },
  { value: 'Q471839', label: 'Science Fiction' },
  { value: 'Q2484376', label: 'Thriller' },
  { value: 'Q369747', label: 'War' },
  { value: 'Q172980', label: 'Western' },
];

export const FILM_COUNTRY_OPTIONS: readonly DiscoveryOption[] = [
  { value: 'Q145', label: 'United Kingdom' },
  { value: 'Q30', label: 'United States' },
  { value: 'Q16', label: 'Canada' },
  { value: 'Q408', label: 'Australia' },
  { value: 'Q27', label: 'Ireland' },
  { value: 'Q142', label: 'France' },
  { value: 'Q183', label: 'Germany' },
  { value: 'Q38', label: 'Italy' },
  { value: 'Q29', label: 'Spain' },
  { value: 'Q17', label: 'Japan' },
  { value: 'Q884', label: 'South Korea' },
  { value: 'Q668', label: 'India' },
  { value: 'Q34', label: 'Sweden' },
  { value: 'Q35', label: 'Denmark' },
];

export const AGE_RATING_OPTIONS: readonly DiscoveryOption[] = [
  { value: 'U', label: 'BBFC U' },
  { value: 'PG', label: 'PG' },
  { value: '12A', label: 'BBFC 12A' },
  { value: '15', label: 'BBFC 15' },
  { value: '18', label: 'BBFC 18' },
  { value: 'G', label: 'MPAA G' },
  { value: 'PG-13', label: 'MPAA PG-13' },
  { value: 'R', label: 'MPAA R' },
  { value: 'NC-17', label: 'MPAA NC-17' },
];

export const FILM_LANGUAGE_OPTIONS: readonly DiscoveryOption[] = [
  { value: 'Q1860', label: 'English' },
  { value: 'Q150', label: 'French' },
  { value: 'Q1321', label: 'Spanish' },
  { value: 'Q188', label: 'German' },
  { value: 'Q652', label: 'Italian' },
  { value: 'Q17473', label: 'Japanese' },
  { value: 'Q9176', label: 'Korean' },
  { value: 'Q7850', label: 'Chinese' },
  { value: 'Q7737', label: 'Russian' },
  { value: 'Q9027', label: 'Swedish' },
  { value: 'Q9035', label: 'Danish' },
  { value: 'Q9051', label: 'Dutch' },
  { value: 'Q9288', label: 'Hebrew' },
  { value: 'Q33328', label: 'Portuguese' },
  { value: 'Q9240', label: 'Indonesian' },
  { value: 'Q9168', label: 'Persian' },
  { value: 'Q9072', label: 'Estonian' },
];
