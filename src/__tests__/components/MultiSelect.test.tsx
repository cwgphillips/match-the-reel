import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import MultiSelect, {
  type MultiSelectOption,
} from '../../components/common/MultiSelect';

const GENRE_OPTIONS: MultiSelectOption[] = [
  { value: 'Q130232', label: 'Drama' },
  { value: 'Q157443', label: 'Comedy' },
  { value: 'Q471839', label: 'Science Fiction' },
];

describe('MultiSelect', () => {
  it('opens listbox with ARIA attributes and toggles option selection', () => {
    const onChange = vi.fn();

    render(
      <MultiSelect
        id="genres"
        label="Genres"
        options={GENRE_OPTIONS}
        selectedValues={[]}
        onChange={onChange}
      />
    );

    const trigger = screen.getByRole('button', { name: 'Genres' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    const listbox = screen.getByRole('listbox', { name: 'Genres' });
    expect(listbox).toHaveAttribute('aria-multiselectable', 'true');

    const dramaOption = screen.getByRole('option', { name: 'Drama' });
    expect(dramaOption).toHaveAttribute('aria-selected', 'false');

    fireEvent.click(dramaOption);
    expect(onChange).toHaveBeenCalledWith(['Q130232']);
  });

  it('filters options locally via search input and supports keyboard navigation', () => {
    const onChange = vi.fn();

    render(
      <MultiSelect
        id="genres"
        label="Genres"
        options={GENRE_OPTIONS}
        selectedValues={['Q130232']}
        onChange={onChange}
      />
    );

    const trigger = screen.getByRole('button', { name: 'Genres' });
    fireEvent.click(trigger);

    const filterInput = screen.getByRole('textbox', { name: 'Filter Genres' });
    fireEvent.change(filterInput, { target: { value: 'sci' } });

    expect(screen.queryByRole('option', { name: 'Comedy' })).toBeNull();
    const sciFiOption = screen.getByRole('option', {
      name: 'Science Fiction',
    });

    fireEvent.keyDown(filterInput, { key: 'ArrowDown' });
    expect(sciFiOption).toHaveFocus();

    fireEvent.keyDown(sciFiOption, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith(['Q130232', 'Q471839']);

    fireEvent.keyDown(sciFiOption, { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  it('renders selected tags, removes individual tags, and clears all selections', () => {
    const onChange = vi.fn();

    render(
      <MultiSelect
        id="genres"
        label="Genres"
        options={GENRE_OPTIONS}
        selectedValues={['Q130232', 'Q157443']}
        onChange={onChange}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Remove Drama' }));
    expect(onChange).toHaveBeenCalledWith(['Q157443']);

    fireEvent.click(screen.getByRole('button', { name: 'Clear (2)' }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('triggers explicit external search callback only when the button is clicked', () => {
    const onExternalSearch = vi.fn();

    render(
      <MultiSelect
        id="actors"
        label="Key actors"
        options={[]}
        selectedValues={[]}
        onChange={vi.fn()}
        onExternalSearch={onExternalSearch}
        externalSearchLabel="Search Actors"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Key actors' }));

    const searchButton = screen.getByRole('button', {
      name: 'Search Actors',
    });
    expect(searchButton).toBeDisabled();

    const filterInput = screen.getByRole('textbox', {
      name: 'Filter Key actors',
    });
    fireEvent.change(filterInput, { target: { value: 'Celia Johnson' } });

    expect(onExternalSearch).not.toHaveBeenCalled();
    expect(searchButton).toBeEnabled();

    fireEvent.click(searchButton);
    expect(onExternalSearch).toHaveBeenCalledWith('Celia Johnson');
  });
});