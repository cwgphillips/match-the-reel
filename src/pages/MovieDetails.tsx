import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';
import { getTmdbMovieDetails } from '../services/rest/tmdb';
import { getOmdbMovieByImdbId } from '../services/rest/omdb';
import { getStreamingAvailability } from '../services/rest/justwatch';
import type { MovieDetails as MovieDetailsType, ServiceError } from '../types/models';
import TrailerPlayer from '../components/movie/TrailerPlayer';

const MovieDetails: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { apiKeys, preferences, myList, addToMyList, removeFromMyList } = useAppStore();
  
  const [movie, setMovie] = useState<MovieDetailsType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isSaved = movie ? myList.some((m) => m.id === movie.id) : false;

  useEffect(() => {
    const fetchMovieData = async () => {
      if (!id) {
        setError('No film identifier was provided.');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        let tmdbId: number | undefined;
        let imdbId: string | undefined;

        if (id.startsWith('tmdb:')) {
          tmdbId = parseInt(id.replace('tmdb:', ''), 10);
        } else if (id.startsWith('imdb:')) {
          imdbId = id.replace('imdb:', '');
        } else {
          // Fallback if no prefix, assume TMDB if numeric
          if (/^\d+$/.test(id)) {
            tmdbId = parseInt(id, 10);
          } else if (/^tt\d+$/i.test(id)) {
            imdbId = id;
          }
        }

        if (!tmdbId && !imdbId) {
          setError('Invalid film identifier format.');
          setLoading(false);
          return;
        }

        // 1. Fetch TMDB Details (Base Metadata)
        // If we only have IMDb ID, we'd need a find call first, but for this stage 
        // we'll assume we can get TMDB ID or we'll enhance getTmdbMovieDetails to handle IMDb if needed.
        // Actually, the services we have expect tmdbId for TMDB and imdbId for OMDb.
        
        let movieData: MovieDetailsType | null = null;

        if (tmdbId) {
          const tmdbResult = await getTmdbMovieDetails(tmdbId);
          if (tmdbResult.ok === false) {
            setError(tmdbResult.error.message);
            setLoading(false);
            return;
          }
          movieData = tmdbResult.data;
        }

        if (movieData) {
          // 2. Fetch OMDb Details for extra ratings/awards if IMDb ID exists
          const targetImdbId = imdbId || movieData.imdbId;
          if (targetImdbId && apiKeys.omdb) {
            const omdbResult = await getOmdbMovieByImdbId(targetImdbId);
            if (omdbResult.ok) {
              const omdbData = omdbResult.data;
              // Merge OMDb data
              movieData = {
                ...movieData,
                ratings: [...movieData.ratings, ...(omdbData.ratings || [])].filter(
                  (v, i, a) => a.findIndex((t) => t.source === v.source) === i
                ),
                awards: omdbData.awards || movieData.awards,
                boxOffice: omdbData.boxOffice || movieData.boxOffice,
                rottenTomatoesScore: omdbData.rottenTomatoesScore || movieData.rottenTomatoesScore,
              };
            }
          }

          // 3. Fetch Streaming Availability
          if (apiKeys.justWatch || apiKeys.tmdb) {
            const streamingResult = await getStreamingAvailability({
              movieId: movieData.id,
              tmdbId: movieData.tmdbId,
              imdbId: movieData.imdbId,
              title: movieData.title,
              country: preferences.country,
            });

            if (streamingResult.ok) {
              movieData.streaming = streamingResult.data;
            }
          }

          setMovie(movieData);
        } else {
          setError('Could not find movie details.');
        }
      } catch (err) {
        setError('An unexpected error occurred while fetching movie details.');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    fetchMovieData();
  }, [id, apiKeys.omdb, apiKeys.justWatch, apiKeys.tmdb, preferences.country]);

  const handleToggleMyList = () => {
    if (!movie) return;

    if (isSaved) {
      removeFromMyList(movie.id);
    } else {
      addToMyList({
        id: movie.id,
        title: movie.title,
        releaseYear: movie.releaseYear,
        posterUrl: movie.posterUrl,
        imdbId: movie.imdbId,
        tmdbId: movie.tmdbId,
      });
    }
  };

  if (loading) {
    return (
      <div data-testid="loading-skeleton" className="max-w-5xl mx-auto py-8 px-4 animate-pulse">
        <div className="h-8 bg-slate-200 rounded w-1/3 mb-6"></div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="md:col-span-1">
            <div className="aspect-[2/3] bg-slate-200 rounded-lg mb-4"></div>
            <div className="h-10 bg-slate-200 rounded"></div>
          </div>
          <div className="md:col-span-2 space-y-4">
            <div className="h-4 bg-slate-200 rounded w-1/4"></div>
            <div className="h-20 bg-slate-200 rounded"></div>
            <div className="h-40 bg-slate-200 rounded"></div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !movie) {
    return (
      <div className="max-w-2xl mx-auto py-12 px-4 text-center">
        <div className="bg-red-50 border border-red-200 rounded-xl p-8">
          <h2 className="text-xl font-bold text-red-800 mb-2">Error Loading Movie</h2>
          <p className="text-red-600 mb-6">{error || 'Movie not found.'}</p>
          <Link
            to="/discover"
            className="inline-flex items-center justify-center px-6 py-2 bg-red-600 text-white font-medium rounded-lg hover:bg-red-700 transition-colors"
          >
            Back to Discover
          </Link>
        </div>
      </div>
    );
  }

  const trailer = movie.trailers.find((t) => t.type === 'Trailer' && t.site === 'YouTube') || movie.trailers[0];

  return (
    <div className="max-w-6xl mx-auto py-8 px-4">
      {/* Back Link */}
      <Link
        to="/discover"
        className="inline-flex items-center text-slate-600 hover:text-slate-900 mb-6 font-medium group"
      >
        <svg className="w-5 h-5 mr-1 transform group-hover:-translate-x-1 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
        Back to Discover
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column: Poster & Actions */}
        <div className="lg:col-span-1 space-y-6">
          <div className="relative group">
            <img
              src={movie.posterUrl || '/placeholder-poster.png'}
              alt={movie.title}
              className="w-full rounded-xl shadow-lg border border-slate-200"
            />
            {movie.ageRating && (
              <span className="absolute top-4 right-4 bg-black/70 text-white px-2 py-1 rounded text-sm font-bold backdrop-blur-sm">
                {movie.ageRating}
              </span>
            )}
          </div>

          <button
            onClick={handleToggleMyList}
            className={`w-full py-3 px-6 rounded-xl font-bold transition-all flex items-center justify-center gap-2 ${
              isSaved
                ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                : 'bg-blue-600 text-white hover:bg-blue-700 shadow-md shadow-blue-200'
            }`}
          >
            <svg
              className={`w-5 h-5 ${isSaved ? 'fill-slate-700' : 'fill-none stroke-current'}`}
              viewBox="0 0 24 24"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
            </svg>
            {isSaved ? 'In My List' : 'Add to My List'}
          </button>

          {/* Ratings */}
          {movie.ratings.length > 0 && (
            <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm space-y-4">
              <h3 className="font-bold text-slate-900 border-b border-slate-100 pb-2">Ratings</h3>
              <div className="grid grid-cols-2 gap-4">
                {movie.ratings.map((rating) => (
                  <div key={rating.source} className="text-center p-2 rounded-lg bg-slate-50">
                    <p className="text-xs text-slate-500 uppercase tracking-wider font-semibold">
                      {rating.source.replace('_', ' ')}
                    </p>
                    <p className="text-lg font-bold text-slate-900">{rating.value}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Cast Preview */}
          {movie.cast && movie.cast.length > 0 && (
            <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm space-y-4">
              <h3 className="font-bold text-slate-900 border-b border-slate-100 pb-2">Top Cast</h3>
              <div className="space-y-3">
                {movie.cast.slice(0, 5).map((member) => (
                  <div key={member.id} className="flex items-center gap-3">
                    {member.profileUrl ? (
                      <img src={member.profileUrl} alt={member.name} className="w-10 h-10 rounded-full object-cover border border-slate-100" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 text-xs">
                        {member.name.charAt(0)}
                      </div>
                    )}
                    <div>
                      <p className="text-sm font-bold text-slate-900 leading-tight">{member.name}</p>
                      <p className="text-xs text-slate-500">{member.character}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Info & Trailer */}
        <div className="lg:col-span-2 space-y-8">
          <div>
            <h1 className="text-4xl font-black text-slate-900 mb-2 leading-tight">
              {movie.title} <span className="text-slate-400 font-normal">({movie.releaseYear})</span>
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-slate-600 font-medium text-sm">
              {movie.durationMinutes && <span>{Math.floor(movie.durationMinutes / 60)}h {movie.durationMinutes % 60}m</span>}
              <span>•</span>
              <div className="flex gap-2">
                {movie.genres.slice(0, 3).map(genre => (
                  <span key={genre} className="bg-slate-100 px-2 py-0.5 rounded text-xs">{genre}</span>
                ))}
              </div>
            </div>
          </div>

          {movie.tagline && (
            <p className="text-xl italic text-slate-500 border-l-4 border-slate-200 pl-4 py-1">
              "{movie.tagline}"
            </p>
          )}

          <div className="space-y-3">
            <h3 className="font-bold text-slate-900 text-lg">Overview</h3>
            <p className="text-slate-600 leading-relaxed text-lg">
              {movie.overview}
            </p>
          </div>

          {/* Trailer */}
          <div className="space-y-3">
            <h3 className="font-bold text-slate-900 text-lg">Trailer</h3>
            <TrailerPlayer
              trailerUrl={trailer?.embedUrl}
              title={movie.title}
            />
          </div>

          {/* Streaming Availability */}
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h3 className="font-bold text-slate-900 text-lg">Where to Watch</h3>
              <div className="flex items-center gap-2 text-sm text-slate-500 font-medium">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                {preferences.country}
              </div>
            </div>

            {movie.streaming && movie.streaming.offers.length > 0 ? (
              <div className="space-y-6">
                {/* Flatrate (Subscriptions) */}
                {movie.streaming.offers.some(o => o.offerType === 'flatrate') && (
                  <div className="space-y-3">
                    <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Stream</p>
                    <div className="flex flex-wrap gap-4">
                      {movie.streaming.offers
                        .filter(o => o.offerType === 'flatrate')
                        .map(offer => (
                          <div key={`${offer.providerId}-${offer.offerType}`} className="flex flex-col items-center gap-1">
                            {offer.logoUrl ? (
                              <img src={offer.logoUrl} alt={offer.providerName} title={offer.providerName} className="w-12 h-12 rounded-lg shadow-sm border border-slate-100" />
                            ) : (
                              <div className="w-12 h-12 rounded-lg bg-slate-100 flex items-center justify-center text-[10px] text-center font-bold text-slate-500 leading-tight p-1">
                                {offer.providerName}
                              </div>
                            )}
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {/* Rent/Buy */}
                {movie.streaming.offers.some(o => ['rent', 'buy'].includes(o.offerType)) && (
                  <div className="space-y-3">
                    <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Rent or Buy</p>
                    <div className="flex flex-wrap gap-4">
                      {Array.from(new Set(movie.streaming.offers
                        .filter(o => ['rent', 'buy'].includes(o.offerType))
                        .map(o => o.providerName)))
                        .map(providerName => {
                          const offer = movie.streaming?.offers.find(o => o.providerName === providerName);
                          return (
                            <div key={providerName} className="flex flex-col items-center gap-1">
                              {offer?.logoUrl ? (
                                <img src={offer.logoUrl} alt={providerName} title={providerName} className="w-12 h-12 rounded-lg shadow-sm border border-slate-100" />
                              ) : (
                                <div className="w-12 h-12 rounded-lg bg-slate-100 flex items-center justify-center text-[10px] text-center font-bold text-slate-500 leading-tight p-1">
                                  {providerName}
                                </div>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-8 bg-slate-50 rounded-xl border-2 border-dashed border-slate-200">
                <p className="text-slate-500 font-medium">No streaming information available for this region.</p>
                {!apiKeys.justWatch && (
                  <p className="text-xs text-slate-400 mt-2">Connect your Watchmode API key in Settings for more results.</p>
                )}
              </div>
            )}
            
            <p className="text-[10px] text-slate-400 text-center italic">
              Streaming data provided by {movie.streaming?.source === 'watchmode' ? 'Watchmode' : 'TMDB'}. 
              Availability can change.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MovieDetails;
