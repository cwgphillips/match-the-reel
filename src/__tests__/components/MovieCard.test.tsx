import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import MovieCard from '../../components/movie/MovieCard';
import type { MovieSummary } from '../../types/models';

const SAMPLE_MOVIE: MovieSummary = {
  id: 'Q12345',
  wikidataId: 'Q12345',
  title: 'Brief Encounter',
  releaseYear: 1945,
  durationMinutes: 86,
  genres: ['Romance', 'Drama', 'Classic', 'British'],
  countries: ['United Kingdom'],
  actors: ['Celia Johnson', 'Trevor Howard'],
  ageRating: 'PG',
  imdbScore: 8.0,
  rottenTomatoesScore: 95,
};

describe('MovieCard', () => {
  it('renders movie metadata, poster fallback, streaming badges, and genre overflow', () => {
    render(
      <MemoryRouter>
        <MovieCard
          movie={SAMPLE_MOVIE}
          isSaved={false}
          onToggleSave={vi.fn()}
          streamingBadges={['BBC iPlayer', 'BFI Player']}
        />
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: 'Brief Encounter' })).toHaveAttribute(
      'href',
      '/movie/Q12345'
    );
    expect(screen.getByText('1945')).toBeInTheDocument();
    expect(screen.getByText('1h 26m')).toBeInTheDocument();
    expect(screen.getByText('PG')).toBeInTheDocument();
    expect(screen.getByText('8.0')).toBeInTheDocument();
    expect(screen.getByText('RT 95%')).toBeInTheDocument();
    expect(screen.getByText('+1')).toBeInTheDocument();
    expect(screen.getByText('Starring Celia Johnson, Trevor Howard')).toBeInTheDocument();
    expect(screen.getByText('BBC iPlayer')).toBeInTheDocument();
    expect(screen.getByText('BFI Player')).toBeInTheDocument();
    expect(
      screen.getByLabelText('Brief Encounter poster unavailable')
    ).toBeInTheDocument();
  });

  it('renders poster image when posterUrl is provided and toggles My List state', () => {
    const onToggleSave = vi.fn();

    render(
      <MemoryRouter>
        <MovieCard
          movie={{
            ...SAMPLE_MOVIE,
            posterUrl: 'https://image.tmdb.org/t/p/w500/poster.jpg',
          }}
          isSaved={true}
          onToggleSave={onToggleSave}
        />
      </MemoryRouter>
    );

    const poster = screen.getByAltText('Brief Encounter poster');
    expect(poster).toHaveAttribute(
      'src',
      'https://image.tmdb.org/t/p/w500/poster.jpg'
    );

    const button = screen.getByRole('button', { name: 'In My List' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button);
    expect(onToggleSave).toHaveBeenCalledTimes(1);
    expect(onToggleSave).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'Q12345', title: 'Brief Encounter' })
    );
  });
});