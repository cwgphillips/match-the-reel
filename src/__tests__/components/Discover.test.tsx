import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Discover from '../../pages/Discover';
import { searchTmdbActors } from '../../services/rest/tmdb';
import { discoverFilms, searchActors } from '../../services/sparql/wikidata';
import { createInitialState, useAppStore } from '../../store/useAppStore';
import type { MovieSummary } from '../../types/models';

vi.mock('../../services/sparql/wikidata', () => ({
  discoverFilms: vi.fn(),
  searchActors: vi.fn(),
  sortMovieSummaries: vi.fn((movies) => movies),
}));

vi.mock('../../services/rest/tmdb', () => ({
  searchTmdbActors: vi.fn(),
}));

const mockedDiscoverFilms = vi.mocked(discoverFilms);
const mockedSearchActors = vi.mocked(searchActors);
const mockedSearchTmdbActors = vi.mocked(searchTmdbActors);

const SAMPLE_FILMS: MovieSummary[] = [
  {
    id: 'Q101',
    wikidataId: 'Q101',
    title: 'The Third Man',
    releaseYear: 1949,
    durationMinutes: 104,
    genres: ['Film noir', 'Mystery'],
    countries: ['United Kingdom'],
    actors: ['Joseph Cotten', 'Alida Valli'],
    ageRating: 'PG',
  },
];

describe('Discover', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useAppStore.setState(createInitialState());
    vi.clearAllMocks();
  });

  const renderDiscover = () =>
    render(
      <MemoryRouter>
        <Discover />
      </MemoryRouter>
    );

  it('does not query external sources on mount or when changing filters', () => {
    useAppStore.setState({
      ...createInitialState(),
        preferences: {
          country: 'GB',
          streamingServices: [],
          preferWikidataArtwork: true,
        },
    });

    renderDiscover();

    expect(mockedDiscoverFilms).not.toHaveBeenCalled();
    expect(mockedSearchActors).not.toHaveBeenCalled();
    expect(mockedSearchTmdbActors).not.toHaveBeenCalled();
    expect(screen.getByText('Ready to discover films')).toBeInTheDocument();

    // Select a genre and adjust release year minimum
    fireEvent.click(screen.getByRole('button', { name: 'Genres' }));
    fireEvent.click(screen.getByRole('option', { name: 'Drama' }));
    fireEvent.change(screen.getByLabelText('Release year minimum'), {
      target: { value: '1980' },
    });

    expect(mockedDiscoverFilms).not.toHaveBeenCalled();
  });

  it('proposes cached actors as the user types without querying external sources, and fetches matches only on Search Actors click', async () => {
    useAppStore.setState({
      ...createInitialState(),
      cachedActors: [
        {
          id: 'Q234567',
          wikidataId: 'Q234567',
          name: 'Celia Johnson',
          source: 'wikidata',
          lastUsedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'Q999',
          wikidataId: 'Q999',
          name: 'Trevor Howard',
          source: 'wikidata',
          lastUsedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    });

    mockedSearchActors.mockResolvedValueOnce({
      ok: true,
      data: [{ id: 'Q345678', name: 'Olivia Colman' }],
      cached: false,
      source: 'wikidata',
    });

    renderDiscover();

    fireEvent.click(screen.getByRole('button', { name: 'Key actors' }));

    const actorInput = screen.getByRole('textbox', {
      name: 'Filter Key actors',
    });
    fireEvent.change(actorInput, { target: { value: 'celia' } });

    expect(
      screen.getByRole('option', { name: /Celia Johnson/ })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('option', { name: /Trevor Howard/ })
    ).toBeNull();
    expect(mockedSearchActors).not.toHaveBeenCalled();

    // Now search for an actor not in local cache
    fireEvent.change(actorInput, { target: { value: 'Olivia Colman' } });
    expect(mockedSearchActors).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Search Actors' }));

    await waitFor(() => {
      expect(mockedSearchActors).toHaveBeenCalledWith(
        'Olivia Colman',
        10,
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    await waitFor(() => {
      expect(
        screen.getByRole('option', { name: /Olivia Colman/ })
      ).toBeInTheDocument();
    });

    expect(
      useAppStore
        .getState()
        .cachedActors.some((actor) => actor.name === 'Olivia Colman')
    ).toBe(true);
  });

  it('falls back to TMDB actor search when Wikidata finds no matches and a TMDB key is configured', async () => {
    useAppStore.setState({
      ...createInitialState(),
      apiKeys: {
        tmdb: 'tmdb-test-key',
        omdb: '',
        justWatch: '',
      },
    });

    mockedSearchActors.mockResolvedValueOnce({
      ok: true,
      data: [],
      cached: false,
      source: 'wikidata',
    });
    mockedSearchTmdbActors.mockResolvedValueOnce({
      ok: true,
      data: [{ id: 500, name: 'Dev Patel' }],
      cached: false,
      source: 'tmdb',
    });

    renderDiscover();

    fireEvent.click(screen.getByRole('button', { name: 'Key actors' }));
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Filter Key actors' }),
      { target: { value: 'Dev Patel' } }
    );
    fireEvent.click(screen.getByRole('button', { name: 'Search Actors' }));

    await waitFor(() => {
      expect(mockedSearchTmdbActors).toHaveBeenCalledWith(
        'Dev Patel',
        10,
        expect.objectContaining({ apiKey: 'tmdb-test-key' })
      );
    });

    await waitFor(() => {
      expect(
        screen.getByRole('option', { name: /Dev Patel/ })
      ).toBeInTheDocument();
    });
  });

  it('submits active DiscoveryFilters on Search, caches returned film actors, and toggles My List', async () => {
    useAppStore.setState({
      ...createInitialState(),
      preferences: {
          country: 'GB',
          streamingServices: ['mubi'],
          preferWikidataArtwork: true,
        },
    });

    mockedDiscoverFilms.mockResolvedValueOnce({
      ok: true,
      data: SAMPLE_FILMS,
      cached: false,
      source: 'wikidata',
    });

    renderDiscover();

    // Select Genre & Country & Year min
    fireEvent.click(screen.getByRole('button', { name: 'Genres' }));
    fireEvent.click(screen.getByRole('option', { name: 'Mystery' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Country of first release' })
    );
    fireEvent.click(screen.getByRole('option', { name: 'United Kingdom' }));
    fireEvent.change(screen.getByLabelText('Release year minimum'), {
      target: { value: '1940' },
    });
    fireEvent.change(screen.getByLabelText('Max results'), {
      target: { value: '10' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() => {
      expect(mockedDiscoverFilms).toHaveBeenCalledTimes(1);
    });

    expect(mockedDiscoverFilms).toHaveBeenCalledWith(
      expect.objectContaining({
        genres: ['Q1200678'],
        countries: ['Q145'],
        streamingServices: ['mubi'],
        releaseYear: { min: 1940 },
        durationMinutes: {},
        limit: 10,
      }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    expect(
      await screen.findByRole('heading', { name: 'The Third Man' })
    ).toBeInTheDocument();
    expect(screen.getByText('1 film found')).toBeInTheDocument();

    // Actors returned in the film summary should now be cached locally
    const cachedNames = useAppStore
      .getState()
      .cachedActors.map((actor) => actor.name);
    expect(cachedNames).toContain('Joseph Cotten');
    expect(cachedNames).toContain('Alida Valli');

    // Toggle My List
    const saveButton = screen.getByRole('button', { name: 'Add to My List' });
    fireEvent.click(saveButton);
    expect(useAppStore.getState().myList).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'In My List' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('displays empty and error states gracefully with retry support', async () => {
    mockedDiscoverFilms
      .mockResolvedValueOnce({
        ok: true,
        data: [],
        cached: false,
        source: 'wikidata',
      })
      .mockResolvedValueOnce({
        ok: false,
        error: {
          code: 'TIMEOUT',
          message: 'Wikidata SPARQL endpoint timed out.',
          service: 'wikidata',
          retryable: true,
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: SAMPLE_FILMS,
        cached: false,
        source: 'wikidata',
      });

    renderDiscover();

    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(
      await screen.findByText('No matching films found')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(
      await screen.findByText('Wikidata SPARQL endpoint timed out.')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { name: 'The Third Man' })
    ).toBeInTheDocument();
  });
});
