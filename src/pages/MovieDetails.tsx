import React, { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';
import { getTmdbMovieDetails, findTmdbMovieByExternalId } from '../services/rest/tmdb';
import { getOmdbMovieByImdbId } from '../services/rest/omdb';
import { getStreamingAvailability } from '../services/rest/justwatch';
import type { MovieDetails as MovieDetailsType, MovieSummary, ServiceError } from '../types/models';
import TrailerPlayer from '../components/movie/TrailerPlayer';
import { Film } from 'lucide-react';

const MovieDetails: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const movieSummary = location.state?.movieSummary as MovieSummary | undefined;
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
        let wikidataId: string | undefined;

        if (id.startsWith('tmdb:')) {
          tmdbId = parseInt(id.replace('tmdb:', ''), 10);
        } else if (id.startsWith('imdb:')) {
          imdbId = id.replace('imdb:', '');
        } else if (id.startsWith('wikidata:')) {
          wikidataId = id.replace('wikidata:', '');
        } else {
          // Fallback if no prefix
          if (/^\d+$/.test(id)) {
            tmdbId = parseInt(id, 10);
          } else if (/^tt\d+$/i.test(id)) {
            imdbId = id;
          } else if (/^Q\d+$/.test(id)) {
            wikidataId = id;
          }
        }

        if (!tmdbId && !imdbId && !wikidataId) {
          setError('Invalid film identifier format.');
          setLoading(false);
          return;
        }

        // 1. Resolve TMDB ID if we only have an external identifier and have a key
        if (!tmdbId && apiKeys.tmdb) {
          if (imdbId) {
            const findResult = await findTmdbMovieByExternalId(imdbId, 'imdb_id');
            if (findResult.ok && findResult.data?.tmdbId) {
              tmdbId = findResult.data.tmdbId;
            }
          } else if (wikidataId) {
            const findResult = await findTmdbMovieByExternalId(wikidataId, 'wikidata_id');
            if (findResult.ok && findResult.data?.tmdbId) {
              tmdbId = findResult.data.tmdbId;
            }
          }
        }

        // 2. Fetch TMDB Details (Base Metadata)
        let movieData: MovieDetailsType | null = null;

        if (tmdbId && apiKeys.tmdb) {
          const tmdbResult = await getTmdbMovieDetails(tmdbId);
          if (tmdbResult.ok) {
            movieData = tmdbResult.data;

            // Priority logic for artwork
            if (
              !preferences.preferWikidataArtwork &&
              movieSummary?.posterUrl &&
              movieData
            ) {
              movieData.posterUrl = movieSummary.posterUrl;
            }
          }
        }

        // 3. Fallback to passed movieSummary if TMDB fails or is skipped
        if (!movieData && movieSummary) {
          movieData = {
            id: movieSummary.id,
            tmdbId: movieSummary.tmdbId,
            imdbId: movieSummary.imdbId,
            wikidataId: movieSummary.wikidataId,
            title: movieSummary.title,
            releaseYear: movieSummary.releaseYear,
            releaseDate: movieSummary.releaseDate,
            durationMinutes: movieSummary.durationMinutes,
            genres: movieSummary.genres,
            countries: movieSummary.countries,
            actors: movieSummary.actors,
            posterUrl: movieSummary.posterUrl,
            ageRating: movieSummary.ageRating,
            overview: 'Detailed overview is only available with a TMDB API key.',
            cast: movieSummary.actors.map((name, index) => ({
              id: `actor-${index}`,
              name,
              order: index,
            })),
            ratings: typeof movieSummary.imdbScore === 'number' ? [
              {
                source: 'imdb',
                value: `${movieSummary.imdbScore}/10`,
                normalisedScore: Math.round(movieSummary.imdbScore * 10),
              },
            ] : [],
            trailers: [],
          };
        }

        if (!movieData) {
          if (!apiKeys.tmdb) {
            setError('TMDB API key is missing and no fallback data was found. Add your key in Settings.');
          } else {
            setError('Could not find movie details and no fallback data was available.');
          }
          setLoading(false);
          return;
        }

        // 4. Fetch OMDb Details for extra ratings/awards if IMDb ID exists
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

        // 5. Fetch Streaming Availability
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

        // 6. Merge fallback scores from movieSummary if they exist and are missing from results
        if (movieData && movieSummary) {
          const currentRatings = movieData.ratings || [];
          const updatedRatings = [...currentRatings];

          if (
            typeof movieSummary.imdbScore === 'number' &&
            !currentRatings.some((r) => r.source === 'imdb')
          ) {
            updatedRatings.push({
              source: 'imdb',
              value: `${movieSummary.imdbScore.toFixed(1)}/10`,
              normalisedScore: Math.round(movieSummary.imdbScore * 10),
            });
          }

          if (
            typeof movieSummary.rottenTomatoesScore === 'number' &&
            !currentRatings.some((r) => r.source === 'rotten_tomatoes')
          ) {
            updatedRatings.push({
              source: 'rotten_tomatoes',
              value: `${Math.round(movieSummary.rottenTomatoesScore)}%`,
              normalisedScore: Math.round(movieSummary.rottenTomatoesScore),
            });
          }

          if (
            typeof movieSummary.tmdbScore === 'number' &&
            !currentRatings.some((r) => r.source === 'tmdb')
          ) {
            updatedRatings.push({
              source: 'tmdb',
              value: `${movieSummary.tmdbScore.toFixed(1)}/10`,
              normalisedScore: Math.round(movieSummary.tmdbScore * 10),
            });
          }

          movieData = {
            ...movieData,
            ratings: updatedRatings,
            // Ensure scores are also set on the top-level properties
            imdbScore: movieData.imdbScore ?? movieSummary.imdbScore,
            rottenTomatoesScore: movieData.rottenTomatoesScore ?? movieSummary.rottenTomatoesScore,
            tmdbScore: movieData.tmdbScore ?? movieSummary.tmdbScore,
          };
        }

        setMovie(movieData);
      } catch (err) {
        setError('An unexpected error occurred while fetching movie details.');
      } finally {
        setLoading(false);
      }
    };

    fetchMovieData();
  }, [id, apiKeys.omdb, apiKeys.justWatch, apiKeys.tmdb, preferences.country, movieSummary]);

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
          <div className="relative group max-w-xs mx-auto lg:max-w-none lg:mx-0">
            {movie.posterUrl ? (
              <img
                src={movie.posterUrl}
                alt={movie.title}
                referrerPolicy="no-referrer"
                className="w-full aspect-[2/3] object-cover rounded-xl shadow-lg border border-slate-200"
              />
            ) : (
              <div className="aspect-[2/3] w-full rounded-xl bg-gradient-to-br from-slate-100 to-slate-200 border border-slate-200 shadow-lg flex flex-col items-center justify-center gap-4 p-8 text-center">
                <Film className="w-16 h-16 text-slate-400" />
                <span className="text-slate-600 font-medium">{movie.title}</span>
              </div>
            )}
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
            
            <div className="text-[10px] text-slate-400 text-center italic space-y-1">
              <p>
                Streaming data provided by {movie.streaming?.source === 'watchmode' ? 'Watchmode' : 'TMDB'}.
                Availability can change.
              </p>
              <p>
                This product uses the TMDB API but is not endorsed or certified by TMDB.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MovieDetails;
