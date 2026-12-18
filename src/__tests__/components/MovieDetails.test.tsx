import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import MovieDetails from '../../pages/MovieDetails';
import { useAppStore } from '../../store/useAppStore';
import * as tmdbService from '../../services/rest/tmdb';
import * as omdbService from '../../services/rest/omdb';
import * as justWatchService from '../../services/rest/justwatch';
import type { MovieDetails as MovieDetailsType } from '../../types/models';

// Mock the services
vi.mock('../../services/rest/tmdb');
vi.mock('../../services/rest/omdb');
vi.mock('../../services/rest/justwatch');

const MOCK_MOVIE: MovieDetailsType = {
  id: 'tmdb:27205',
  tmdbId: 27205,
  imdbId: 'tt1375666',
  title: 'Inception',
  releaseYear: 2010,
  releaseDate: '2010-07-16',
  durationMinutes: 148,
  genres: ['Action', 'Sci-Fi'],
  countries: ['USA'],
  actors: ['Leonardo DiCaprio'],
  overview: 'A thief who steals corporate secrets through dream-sharing.',
  tagline: 'Your mind is the scene of the crime.',
  posterUrl: 'https://image.tmdb.org/t/p/w500/poster.jpg',
  ratings: [
    { source: 'tmdb', value: '8.4/10', normalisedScore: 84 }
  ],
  trailers: [
    {
      id: '1',
      key: 'officialKey',
      name: 'Official Trailer',
      site: 'YouTube',
      type: 'Trailer',
      official: true,
      embedUrl: 'https://www.youtube.com/embed/officialKey'
    }
  ],
  cast: [
    { id: '1', name: 'Leonardo DiCaprio', character: 'Cobb', profileUrl: 'leo.jpg', order: 0 }
  ]
};

describe('MovieDetails Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const state = useAppStore.getState();
    state.clearApiKeys();
    state.setCountry('GB');
    state.myList = [];
    
    // Set API keys so services are called
    state.updateApiKey('tmdb', 'fake-tmdb-key');
    state.updateApiKey('omdb', 'fake-omdb-key');
    state.updateApiKey('justWatch', 'fake-jw-key');
  });

  const renderPage = (id: string) => {
    return render(
      <MemoryRouter initialEntries={[`/movie/${id}`]}>
        <Routes>
          <Route path="/movie/:id" element={<MovieDetails />} />
        </Routes>
      </MemoryRouter>
    );
  };

  it('renders loading state initially', () => {
    vi.mocked(tmdbService.getTmdbMovieDetails).mockReturnValue(new Promise(() => {}));
    renderPage('tmdb:27205');
    expect(screen.getByTestId('loading-skeleton')).toHaveClass('animate-pulse');
  });

  it('renders movie details successfully when all services return data', async () => {
    vi.mocked(tmdbService.getTmdbMovieDetails).mockResolvedValue({
      ok: true,
      data: MOCK_MOVIE,
      cached: false,
      source: 'tmdb'
    });

    vi.mocked(omdbService.getOmdbMovieByImdbId).mockResolvedValue({
      ok: true,
      data: {
        ratings: [{ source: 'rotten_tomatoes', value: '91%', normalisedScore: 91 }],
        awards: 'Won 4 Oscars'
      },
      cached: false,
      source: 'omdb'
    });

    vi.mocked(justWatchService.getStreamingAvailability).mockResolvedValue({
      ok: true,
      data: {
        movieId: 'tmdb:27205',
        country: 'GB',
        offers: [
          { providerId: '8', providerName: 'Netflix', offerType: 'flatrate', country: 'GB', logoUrl: 'netflix.jpg' }
        ],
        fetchedAt: new Date().toISOString(),
        source: 'watchmode'
      },
      cached: false,
      source: 'watchmode'
    });

    renderPage('tmdb:27205');

    await waitFor(() => {
      expect(screen.getByText('Inception')).toBeInTheDocument();
    });

    expect(screen.getByText('(2010)')).toBeInTheDocument();
    expect(screen.getByText('A thief who steals corporate secrets through dream-sharing.')).toBeInTheDocument();
    expect(screen.getByText('8.4/10')).toBeInTheDocument();
    expect(screen.getByText('91%')).toBeInTheDocument();
    expect(screen.getByAltText('Netflix')).toBeInTheDocument();
    expect(screen.getByTitle('Inception Trailer')).toHaveAttribute('src', 'https://www.youtube.com/embed/officialKey');
  });

  it('handles TMDB fetch error gracefully', async () => {
    vi.mocked(tmdbService.getTmdbMovieDetails).mockResolvedValue({
      ok: false,
      error: {
        code: 'NOT_FOUND',
        message: 'Movie not found on TMDB.',
        service: 'tmdb',
        retryable: false
      }
    });

    renderPage('tmdb:27205');

    await waitFor(() => {
      expect(screen.getByText(/Could not find movie details/i)).toBeInTheDocument();
    });

    expect(screen.getByText('Back to Discover')).toBeInTheDocument();
  });

  it('degrades gracefully when OMDb or JustWatch fails', async () => {
    vi.mocked(tmdbService.getTmdbMovieDetails).mockResolvedValue({
      ok: true,
      data: MOCK_MOVIE,
      cached: false,
      source: 'tmdb'
    });

    vi.mocked(omdbService.getOmdbMovieByImdbId).mockResolvedValue({
      ok: false,
      error: { code: 'NETWORK_ERROR', message: 'OMDb down', service: 'omdb', retryable: true }
    });

    vi.mocked(justWatchService.getStreamingAvailability).mockResolvedValue({
      ok: false,
      error: { code: 'HTTP_ERROR', message: 'JustWatch error', service: 'justwatch', retryable: false }
    });

    renderPage('tmdb:27205');

    await waitFor(() => {
      expect(screen.getByText('Inception')).toBeInTheDocument();
    });

    // Should still show TMDB info
    expect(screen.getByText('8.4/10')).toBeInTheDocument();
    // Should show the "No streaming info" fallback
    expect(screen.getByText('No streaming information available for this region.')).toBeInTheDocument();
  });
});
