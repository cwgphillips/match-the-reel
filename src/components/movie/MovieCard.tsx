import { Link } from 'react-router-dom';
import { Bookmark, BookmarkCheck, Clock, Film, Star } from 'lucide-react';
import type { MovieSummary } from '../../types/models';

export interface MovieCardProps {
  movie: MovieSummary;
  isSaved: boolean;
  onToggleSave: (movie: MovieSummary) => void;
  streamingBadges?: readonly string[];
  detailsPath?: string;
}

const formatDuration = (minutes?: number): string | null => {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
    return null;
  }
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const remainingMinutes = rounded % 60;
  if (hours === 0) {
    return `${remainingMinutes}m`;
  }
  return remainingMinutes > 0 ? `${hours}h ${remainingMinutes}m` : `${hours}h`;
};

export default function MovieCard({
  movie,
  isSaved,
  onToggleSave,
  streamingBadges = [],
  detailsPath,
}: MovieCardProps) {
  const getIdentifier = () => {
    if (movie.tmdbId) {
      return `tmdb:${movie.tmdbId}`;
    }
    if (movie.imdbId) {
      return `imdb:${movie.imdbId}`;
    }
    return movie.id;
  };

  const targetPath =
    detailsPath ?? `/movie/${encodeURIComponent(getIdentifier())}`;
  const durationLabel = formatDuration(movie.durationMinutes);
  const visibleGenres = movie.genres.slice(0, 3);
  const extraGenresCount = Math.max(0, movie.genres.length - visibleGenres.length);
  const visibleActors = movie.actors.slice(0, 3);

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md">
      <Link
        to={targetPath}
        state={{ movieSummary: movie }}
        className="relative block aspect-[2/3] w-full overflow-hidden bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
      >
        {movie.posterUrl ? (
          <img
            src={movie.posterUrl}
            alt={`${movie.title} poster`}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div
            className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-100 to-slate-200 p-4 text-center text-slate-500"
            aria-label={`${movie.title} poster unavailable`}
          >
            <Film className="h-10 w-10 text-slate-400" aria-hidden="true" />
            <span className="line-clamp-2 text-xs font-medium text-slate-600">
              {movie.title}
            </span>
          </div>
        )}

        {movie.ageRating && (
          <span className="absolute left-2.5 top-2.5 rounded-md bg-slate-900/85 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
            {movie.ageRating}
          </span>
        )}

        <div className="absolute right-2.5 top-2.5 flex flex-col items-end gap-1.5">
          {typeof movie.rottenTomatoesScore === 'number' && (
            <span
              className="inline-flex items-center gap-1 rounded-md bg-rose-600/95 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm backdrop-blur-sm"
              title="Rotten Tomatoes Score"
            >
              <span>RT {Math.round(movie.rottenTomatoesScore)}%</span>
            </span>
          )}
          {typeof movie.imdbScore === 'number' && (
            <span
              className="inline-flex items-center gap-1 rounded-md bg-amber-400/95 px-2 py-0.5 text-xs font-bold text-slate-950 shadow-sm backdrop-blur-sm"
              title="IMDb Score"
            >
              <Star className="h-3 w-3 fill-slate-950" aria-hidden="true" />
              <span>{movie.imdbScore.toFixed(1)}</span>
            </span>
          )}
          {typeof movie.tmdbScore === 'number' && (
            <span
              className="inline-flex items-center gap-1 rounded-md bg-blue-600/90 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm backdrop-blur-sm"
              title="TMDB Score"
            >
              <span>TMDB</span>
              <span>{movie.tmdbScore.toFixed(1)}</span>
            </span>
          )}
        </div>
      </Link>

      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-base font-semibold leading-snug text-slate-900">
              <Link
                to={targetPath}
                state={{ movieSummary: movie }}
                className="hover:text-indigo-600 focus:outline-none focus-visible:underline"
              >
                {movie.title}
              </Link>
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
            <span>{movie.releaseYear ?? 'Year unknown'}</span>
            {durationLabel && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>{durationLabel}</span>
              </span>
            )}
          </div>

          {visibleGenres.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {visibleGenres.map((genre) => (
                <span
                  key={genre}
                  className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                >
                  {genre}
                </span>
              ))}
              {extraGenresCount > 0 && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                  +{extraGenresCount}
                </span>
              )}
            </div>
          )}

          {visibleActors.length > 0 && (
            <p className="line-clamp-1 text-xs text-slate-500">
              Starring {visibleActors.join(', ')}
            </p>
          )}

          {streamingBadges.length > 0 && (
            <div
              className="flex flex-wrap gap-1 pt-1"
              aria-label="Selected streaming services"
            >
              {streamingBadges.map((service) => (
                <span
                  key={service}
                  className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium text-emerald-800"
                >
                  {service}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <Link
            to={targetPath}
            state={{ movieSummary: movie }}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded px-1 py-0.5"
          >
            View details
          </Link>

          <button
            type="button"
            aria-pressed={isSaved}
            onClick={() => onToggleSave(movie)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
              isSaved
                ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {isSaved ? (
              <>
                <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>In My List</span>
              </>
            ) : (
              <>
                <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add to My List</span>
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}