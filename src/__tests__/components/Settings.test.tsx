import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import Settings from '../../pages/Settings';
import { createInitialState, useAppStore } from '../../store/useAppStore';

describe('Settings Page', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useAppStore.setState(createInitialState());
  });

  it('renders API credential inputs masked by default and toggles visibility', () => {
    render(<Settings />);

    const tmdbInput = screen.getByLabelText(
      /^TMDB API Key or Read Access Token$/i
    ) as HTMLInputElement;
    expect(tmdbInput.type).toBe('password');

    const toggleButton = screen.getByRole('button', {
      name: /Show TMDB API Key or Read Access Token/i,
    });
    fireEvent.click(toggleButton);

    expect(tmdbInput.type).toBe('text');
    expect(
      screen.getByRole('button', {
        name: /Hide TMDB API Key or Read Access Token/i,
      })
    ).toBeInTheDocument();
  });

  it('trims API keys, updates preferences, and persists on save', () => {
    render(<Settings />);

    fireEvent.change(
      screen.getByLabelText(/^TMDB API Key or Read Access Token$/i),
      { target: { value: '  tmdb-token-99  ' } }
    );
    fireEvent.change(screen.getByLabelText(/^OMDb API Key$/i), {
      target: { value: '  omdb-42 ' },
    });
    fireEvent.change(screen.getByLabelText(/Region \/ Country/i), {
      target: { value: 'US' },
    });
    fireEvent.click(screen.getByLabelText('Netflix'));
    fireEvent.click(screen.getByLabelText('BBC iPlayer'));

    fireEvent.click(screen.getByRole('button', { name: /Save Settings/i }));

    expect(
      screen.getByText(/Settings saved locally to your browser\./i)
    ).toBeInTheDocument();

    const state = useAppStore.getState();
    expect(state.apiKeys).toEqual({
      tmdb: 'tmdb-token-99',
      omdb: 'omdb-42',
      justWatch: '',
    });
      expect(state.preferences).toEqual({
        country: 'US',
        streamingServices: ['netflix', 'bbc_iplayer'],
        preferDbpediaArtwork: true,
      });
  });

  it('resets API keys and preferences to defaults', () => {
    useAppStore.setState({
      apiKeys: {
        tmdb: 'existing-tmdb',
        omdb: 'existing-omdb',
        justWatch: 'existing-jw',
      },
      preferences: {
        country: 'DE',
        streamingServices: ['mubi'],
        preferDbpediaArtwork: true,
      },
      myList: [],
    });

    render(<Settings />);

    fireEvent.click(screen.getByRole('button', { name: /Reset to Defaults/i }));

    expect(
      screen.getByText(/Settings reset to defaults\./i)
    ).toBeInTheDocument();

    const state = useAppStore.getState();
    expect(state.apiKeys).toEqual({
      tmdb: '',
      omdb: '',
      justWatch: '',
    });
      expect(state.preferences).toEqual({
        country: 'GB',
        streamingServices: [],
        preferDbpediaArtwork: true,
      });
  });
});