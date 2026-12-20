# match-the-reel

A modern movie discovery application that helps users find what to watch based on custom filters and real-time streaming availability across various platforms.

## Features

- **Advanced Discovery:** Filter movies using complex criteria including genres, release countries, actors, age ratings, and streaming service availability (Netflix, Prime Video, Disney+, etc.).
- **Smart Actor Search:** Integrated actor lookup with Wikidata and TMDB, featuring local caching for performance and immediate suggestions as you type.
- **Real-time Streaming Info:** Check current streaming availability based on your location using JustWatch and Watchmode data.
- **Rich Movie Insights:** View detailed metadata, multiple rating scores (IMDb, Rotten Tomatoes), related media, and embedded film trailers.
- **Cloud Sync & Privacy:** Securely sync your "My List", preferences, and API keys across devices using Firebase Authentication and Firestore.
- **Responsive Design:** A clean, dark-themed UI built with Tailwind CSS that works beautifully on desktop and mobile.

## Tech Stack

- **Framework:** React 19 (Functional Components, Hooks)
- **Language:** TypeScript
- **State Management:** Zustand
- **Styling:** Tailwind CSS
- **Routing:** React Router DOM 7
- **Backend:** Google Firebase (Auth, Hosting, Firestore)
- **Linting:** Oxlint
- **Testing:** Vitest & React Testing Library

## Data Sources

- **Semantic Data:** SPARQL endpoints (Wikidata / DBpedia) for advanced custom filtering.
- **Movie Databases:** TMDB and OMDb for metadata, posters, and ratings.
- **Streaming Availability:** JustWatch and Watchmode APIs.

## Getting Started

### Prerequisites

- Node.js (v18 or higher)
- A Firebase project (for Auth and Firestore features)
- API Keys for:
  - TMDB (The Movie Database)
  - OMDb (Open Movie Database)
  - JustWatch or Watchmode (for streaming data)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/cwgphillips/match-the-reel.git
   cd match-the-reel
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure Environment:**
   Update your API keys and Firebase configuration in the application settings page or via relevant configuration files.

   For example,

   ```
   VITE_FIREBASE_API_KEY=
   VITE_FIREBASE_AUTH_DOMAIN=
   VITE_FIREBASE_PROJECT_ID=
   VITE_FIREBASE_STORAGE_BUCKET=
   VITE_FIREBASE_MESSAGING_SENDER_ID=
   VITE_FIREBASE_APP_ID=
   VITE_FIREBASE_MEASUREMENT_ID=G-
   ```

4. **Start the development server:**
   ```bash
   npm run dev
   ```

   or to make available on a local network too,

   ```bash
   npm run dev -- --host
   ```

## Available Scripts

- `npm run dev`: Start the Vite development server.
- `npm run build`: Build the project for production.
- `npm run lint`: Run Oxlint to check for code issues.
- `npm run test`: Run the test suite using Vitest.
- `npm run preview`: Preview the production build locally.

## Deployment

### Prerequisites

- [Firebase CLI](https://firebase.google.com/docs/cli) installed (`npm install -g firebase-tools`).
- Logged in to Firebase (`firebase login`).

### Deployment Steps

1. **Build the application:**
   ```bash
   npm run build
   ```

2. **Deploy to Firebase Hosting:**
   ```bash
   firebase deploy --only hosting
   ```

To deploy specific targets or include Firestore rules:
```bash
firebase deploy
```

The application will be available at your Firebase project's URL (e.g., `https://match-the-reel.web.app`).

### Post-Deployment Verification

1. **Authorized Domains:** Ensure your production domain (e.g., `match-the-reel.web.app`) is added to the **Authentication > Settings > Authorized domains** list in the Firebase Console.
2. **Environment Variables:** Ensure all `VITE_FIREBASE_*` and other API keys are configured in your deployment environment if using a CI/CD pipeline, or available in your local `.env.production` when building manually.
3. **Routing:** Verify that direct navigation to `/discover` or refreshing the page works correctly (this is handled by the `rewrites` in `firebase.json`).

## Acknowledgements

- This product uses the TMDB API but is not endorsed or certified by TMDB.
- Streaming data provided by JustWatch / Watchmode.
- Semantic data provided by Wikidata and DBpedia.
- Ratings and additional metadata provided by OMDb.

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
