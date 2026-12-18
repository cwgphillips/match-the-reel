import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Slider from '../../components/common/Slider';

describe('Slider', () => {
  it('displays "Any" when neither min nor max is defined', () => {
    render(
      <Slider
        id="release-year"
        label="Release year"
        minBound={1900}
        maxBound={2027}
        value={{}}
        onChange={vi.fn()}
      />
    );

    expect(screen.getByText('Any')).toBeInTheDocument();
    expect(screen.getByLabelText('Release year minimum')).toHaveValue(null);
    expect(screen.getByLabelText('Release year maximum')).toHaveValue(null);
  });

  it('supports min-only, max-only, and dual-bound ranges while enforcing bounds', () => {
    const onChange = vi.fn();

    const { rerender } = render(
      <Slider
        id="release-year"
        label="Release year"
        minBound={1900}
        maxBound={2027}
        value={{}}
        onChange={onChange}
      />
    );

    const minInput = screen.getByLabelText('Release year minimum');
    fireEvent.change(minInput, { target: { value: '1995' } });
    expect(onChange).toHaveBeenLastCalledWith({ min: 1995 });

    // Clamping below minBound
    fireEvent.change(minInput, { target: { value: '1850' } });
    expect(onChange).toHaveBeenLastCalledWith({ min: 1900 });

    // Re-render with min set and ensure max cannot cross below min
    rerender(
      <Slider
        id="release-year"
        label="Release year"
        minBound={1900}
        maxBound={2027}
        value={{ min: 1995 }}
        onChange={onChange}
      />
    );

    expect(screen.getByText('From 1995')).toBeInTheDocument();

    const maxInput = screen.getByLabelText('Release year maximum');
    fireEvent.change(maxInput, { target: { value: '1980' } });
    expect(onChange).toHaveBeenLastCalledWith({ min: 1995, max: 1995 });

    // Clamping above maxBound
    fireEvent.change(maxInput, { target: { value: '2050' } });
    expect(onChange).toHaveBeenLastCalledWith({ min: 1995, max: 2027 });
  });

  it('clears individual bounds and resets both bounds cleanly', () => {
    const onChange = vi.fn();

    render(
      <Slider
        id="imdb-score"
        label="IMDb score"
        minBound={0}
        maxBound={10}
        step={0.1}
        value={{ min: 7.2, max: 9.0 }}
        onChange={onChange}
      />
    );

    expect(screen.getByText('7.2 – 9')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear IMDb score minimum' }));
    expect(onChange).toHaveBeenLastCalledWith({ max: 9 });

    fireEvent.click(screen.getByRole('button', { name: 'Clear IMDb score maximum' }));
    expect(onChange).toHaveBeenLastCalledWith({ min: 7.2 });

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(onChange).toHaveBeenLastCalledWith({});
  });
});