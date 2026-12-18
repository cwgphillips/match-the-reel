import { Link } from 'react-router-dom';
import { Film, Compass } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import MovieCard from '../components/movie/MovieCard';
import type { MovieSummary } from '../types/models';

export default function MyList() {
  const myList = useAppStore((state) => state.myList);
  const removeFromMyList = useAppStore((state) => state.removeFromMyList);

  return (
    <section className="max-w-7xl mx-auto py-6 space-y-6">
      <header className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
        <h1 className="text-3xl font-bold text-slate-900">My List</h1>
        <p className="mt-1 text-sm text-slate-600">
          Your personal collection of films to watch.
        </p>
      </header>

      {myList.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-4">
          <div className="mx-auto w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center">
            <Film className="w-8 h-8 text-slate-400" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h3 className="text-lg font-semibold text-slate-900">Your list is empty</h3>
            <p className="text-slate-600 max-w-md mx-auto">
              You have not saved any films yet. Explore films on the Discover page to build your watchlist.
            </p>
          </div>
          <Link
            to="/discover"
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 transition-colors shadow-sm shadow-indigo-100"
          >
            <Compass className="w-4 h-4" />
            <span>Browse Discover</span>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {myList.map((savedMovie) => {
            // Map SavedMovie to MovieSummary for the MovieCard component
            const movieSummary: MovieSummary = {
              id: savedMovie.id,
              title: savedMovie.title,
              releaseYear: savedMovie.releaseYear,
              posterUrl: savedMovie.posterUrl,
              imdbId: savedMovie.imdbId,
              tmdbId: savedMovie.tmdbId,
              genres: [],
              countries: [],
              actors: [],
            };

            return (
              <MovieCard
                key={savedMovie.id}
                movie={movieSummary}
                isSaved={true}
                onToggleSave={() => removeFromMyList(savedMovie.id)}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
