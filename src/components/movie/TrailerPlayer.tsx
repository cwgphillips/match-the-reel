import React from 'react';

interface TrailerPlayerProps {
  trailerUrl?: string;
  title: string;
}

const TrailerPlayer: React.FC<TrailerPlayerProps> = ({ trailerUrl, title }) => {
  if (!trailerUrl) {
    return (
      <div
        className="aspect-video bg-slate-100 rounded-lg flex items-center justify-center text-slate-500 border-2 border-dashed border-slate-200"
        aria-label="Trailer unavailable"
      >
        <div className="text-center">
          <svg
            className="w-12 h-12 mx-auto mb-2 opacity-50"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"
            />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <p className="font-medium">Trailer unavailable</p>
        </div>
      </div>
    );
  }

  // Ensure the URL is an embed URL
  let embedUrl = trailerUrl;
  if (trailerUrl.includes('youtube.com/watch?v=')) {
    const videoId = new URL(trailerUrl).searchParams.get('v');
    if (videoId) {
      embedUrl = `https://www.youtube.com/embed/${videoId}`;
    }
  } else if (trailerUrl.includes('youtu.be/')) {
    const videoId = trailerUrl.split('/').pop();
    if (videoId) {
      embedUrl = `https://www.youtube.com/embed/${videoId}`;
    }
  }

  return (
    <div className="aspect-video rounded-lg overflow-hidden shadow-sm bg-black">
      <iframe
        src={embedUrl}
        title={`${title} Trailer`}
        className="w-full h-full"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        loading="lazy"
      />
    </div>
  );
};

export default TrailerPlayer;
