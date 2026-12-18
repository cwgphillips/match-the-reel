# Implementation Plan

## Proposed Repository Structure

```
match-the-reel/
├── .clinerules                 # Agent rules
├── .env.example                # Example environment variables (e.g. Firebase config)
├── .eslintrc.cjs               # ESLint configuration
├── .gitignore                  # Git ignore rules
├── firebase.json               # Firebase Hosting configuration
├── index.html                  # Vite entry point
├── package.json                # Dependencies and scripts
├── postcss.config.js           # Tailwind/PostCSS config
├── README.md                   # Project documentation
├── tailwind.config.js          # Tailwind CSS configuration
├── tsconfig.json               # TypeScript configuration
├── tsconfig.node.json
├── vite.config.ts              # Vite configuration (incl. Vitest)
│
├── docs/                       # Project documentation
│   ├── Agent.md
│   ├── spec.md
│   ├── implementation-plan.md  # This file
│   └── mockups/
│
├── public/                     # Static assets (favicon, etc.)
│   └── vite.svg
│
└── src/                        # Main source code
    ├── main.tsx                # App entry point (React DOM render)
    ├── App.tsx                 # Root component & routing setup
    ├── index.css               # Global styles & Tailwind imports
    │
    ├── assets/                 # Images, icons, etc.
    │
    ├── components/             # Reusable UI components
    │   ├── common/             # Generic components (Buttons, Inputs, Spinners)
    │   │   ├── Button.tsx
    │   │   ├── Slider.tsx
    │   │   └── MultiSelect.tsx
    │   ├── layout/             # Layout components (Header, Footer, Navigation)
    │   │   ├── Layout.tsx
    │   │   └── Navbar.tsx
    │   └── movie/              # Movie-specific components
    │       ├── MovieCard.tsx
    │       └── TrailerPlayer.tsx
    │
    ├── pages/                  # Page components for routing
    │   ├── Home.tsx            # Main page
    │   ├── Discover.tsx        # Advanced search/discovery with filters
    │   ├── MovieDetails.tsx    # Movie details view
    │   ├── MyList.tsx          # Saved movies page
    │   └── Settings.tsx        # API keys and preferences config
    │
    ├── store/                  # Zustand state management
    │   └── useAppStore.ts      # Global store with `persist` middleware (API keys, preferences, My List, cachedActors)
    │
    ├── services/               # API interaction layers
    │   ├── sparql/             # SPARQL endpoints (Wikidata/DBpedia)
    │   │   └── wikidata.ts
    │   └── rest/               # REST API endpoints
    │       ├── tmdb.ts         # TMDB client
    │       ├── omdb.ts         # OMDb client
    │       └── justwatch.ts    # Streaming availability client
    │
    ├── types/                  # TypeScript interface definitions
    │   ├── api.d.ts            # API request/response types
    │   └── models.d.ts         # Domain models (Movie, Filter, etc.)
    │
    ├── utils/                  # Helper functions
    │   ├── formatting.ts       # Date/time/score formatters
    │   └── queryBuilder.ts     # SPARQL query string builders
    │
    └── __tests__/              # Tests (Vitest & React Testing Library)
        ├── components/
        ├── services/
        └── store/
```

## Staged Implementation Plan

### Stage 1: Scaffolding & Setup
- Initialize the Vite + React + TypeScript project.
- Install and configure Tailwind CSS, React Router, Zustand, and Vitest.
- Create the base folder structure and empty files as outlined.
- Set up a basic layout (Navbar/Footer).

### Stage 2: Core State, Routing & Settings
- Implement the basic page routes (`Home`, `Discover`, `MovieDetails`, `MyList`, `Settings`).
- Build the **Settings Page**: Create the UI for users to input their API keys (TMDB, OMDb, JustWatch) and set their location preferences.
- Implement the **Zustand Store** with `persist` middleware to save these settings and API keys to `localStorage`.

### Stage 3: The Data Services Layer
- Build the **SPARQL query builder** and service. Start by ensuring we can construct and execute basic filter queries against Wikidata.
- Implement the **REST API clients** (TMDB, OMDb, JustWatch) to ensure we can fetch metadata and streaming availability using the stored API keys.
- Write basic tests for these services to ensure data mapping works.

### Stage 4: Discovery & Search UI
- Build the advanced **Discover Page** and `MovieCard` summary component.
- Create the custom filter components: Multi-select dropdowns (Genres, Countries, Key Actors, Streaming services, Age Ratings) and bounded Range Sliders (Years, Duration, Rotten Tomatoes & IMDb Scores supporting open-ended min/max bounds).
- Implement a locally persisted actor history cache (`cachedActors` in `useAppStore`) that proposes actor matches as the user types without external requests, offers an explicit **Search Actors** trigger (querying Wikidata with TMDB person search fallback when a TMDB API key is configured), and automatically caches actors returned in film discovery results.
- Wire the UI to the Wikidata SPARQL service so that clicking **Search** fetches matching films and handles loading, empty, error, and My List toggle states.

### Stage 5: Movie Details & Streaming
- Build the **Movie Details Page**.
- Wire up the TMDB/OMDb API calls to fetch rich metadata, posters, and YouTube trailer links.
- Wire up the JustWatch API to display real-time streaming availability based on the user's location.

### Stage 6: "My List" & Final Polish
- Implement the "Add to My List" functionality, saving favorite movies to the Zustand store.
- Build the **My List Page** to display saved movies.
- Final UI polish, responsiveness checks, error handling, and testing.

### Stage 7: Deployment
- Configure `firebase.json` for Firebase Hosting (SPA rewrites, cache headers).
- Configure `.firebaserc` with the target project.
- Verify manual build and deployment via Firebase CLI.
- Document deployment steps and post-deployment verification in `README.md`.
