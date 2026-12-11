import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import TrailerPlayer from '../../components/movie/TrailerPlayer';

describe('TrailerPlayer', () => {
  it('renders a YouTube iframe when a valid trailer URL is provided', () => {
    render(
      <TrailerPlayer
        trailerUrl="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        title="Rick Roll"
      />
    );

    const iframe = screen.getByTitle('Rick Roll Trailer');
    expect(iframe).toBeInTheDocument();
    expect(iframe).toHaveAttribute('src', 'https://www.youtube.com/embed/dQw4w9WgXcQ');
  });

  it('renders an embed URL directly if provided', () => {
    render(
      <TrailerPlayer
        trailerUrl="https://www.youtube.com/embed/dQw4w9WgXcQ"
        title="Rick Roll"
      />
    );

    const iframe = screen.getByTitle('Rick Roll Trailer');
    expect(iframe).toHaveAttribute('src', 'https://www.youtube.com/embed/dQw4w9WgXcQ');
  });

  it('handles youtu.be short URLs', () => {
    render(
      <TrailerPlayer
        trailerUrl="https://youtu.be/dQw4w9WgXcQ"
        title="Rick Roll"
      />
    );

    const iframe = screen.getByTitle('Rick Roll Trailer');
    expect(iframe).toHaveAttribute('src', 'https://www.youtube.com/embed/dQw4w9WgXcQ');
  });

  it('renders fallback UI when trailerUrl is missing', () => {
    render(<TrailerPlayer title="Missing Trailer" />);

    expect(screen.getByLabelText('Trailer unavailable')).toBeInTheDocument();
    expect(screen.getByText('Trailer unavailable')).toBeInTheDocument();
    expect(screen.queryByRole('iframe')).not.toBeInTheDocument();
  });
});
