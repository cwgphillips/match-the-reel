import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import Layout from './components/layout/Layout';
import ErrorBoundary from './components/common/ErrorBoundary';
import { AuthSync } from './components/layout/AuthSync';
import Home from './pages/Home';
import Discover from './pages/Discover';
import MovieDetails from './pages/MovieDetails';
import MyList from './pages/MyList';
import Settings from './pages/Settings';

function NotFound() {
  return (
    <section className="max-w-xl mx-auto bg-white rounded-lg shadow-sm border border-slate-200 p-8 text-center">
      <h1 className="text-3xl font-bold text-slate-900 mb-2">Page Not Found</h1>
      <p className="text-slate-600 mb-6">
        The page you requested could not be found.
      </p>
      <Link
        to="/"
        className="inline-flex items-center px-4 py-2 rounded-md bg-blue-600 text-white font-medium hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        Return Home
      </Link>
    </section>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="discover" element={<Discover />} />
        <Route path="movie/:id" element={<MovieDetails />} />
        <Route path="my-list" element={<MyList />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

function App() {
  return (
    <BrowserRouter>
      <ErrorBoundary>
        <AuthSync />
        <AppRoutes />
      </ErrorBoundary>
    </BrowserRouter>
  );
}

export default App;