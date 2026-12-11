import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppRoutes } from '../App';

describe('App Routing', () => {
  it('renders the Home page on /', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /Welcome to lets-watch/i })
    ).toBeInTheDocument();
  });

  it('renders the Discover page on /discover', () => {
    render(
      <MemoryRouter initialEntries={['/discover']}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /^Discover$/i })
    ).toBeInTheDocument();
  });

  it('renders the Movie Details page with route id parameter on /movie/:id', () => {
    render(
      <MemoryRouter initialEntries={['/movie/Q550']}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /Movie Details/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Q550/i)).toBeInTheDocument();
  });

  it('renders the My List page on /my-list', () => {
    render(
      <MemoryRouter initialEntries={['/my-list']}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /My List/i })
    ).toBeInTheDocument();
  });

  it('renders the Settings page on /settings', () => {
    render(
      <MemoryRouter initialEntries={['/settings']}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /^Settings$/i })
    ).toBeInTheDocument();
  });

  it('renders a 404 fallback on unknown routes', () => {
    render(
      <MemoryRouter initialEntries={['/non-existent-route']}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /Page Not Found/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Return Home/i })
    ).toBeInTheDocument();
  });
});