import { Link } from 'react-router-dom';
import { Compass, Bookmark, Settings } from 'lucide-react';

export default function Home() {
  return (
    <section className="max-w-4xl mx-auto py-8 space-y-8">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-8">
        <h1 className="text-3xl font-bold text-slate-900 mb-3">
          Welcome to match-the-reel
        </h1>
        <p className="text-slate-600 text-lg mb-6">
          Discover films using semantic filters and check real-time streaming
          availability tailored to your region and services.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/discover"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Compass className="w-4 h-4" aria-hidden="true" />
            <span>Start Discovering</span>
          </Link>
          <Link
            to="/settings"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-100 text-slate-800 font-medium hover:bg-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Settings className="w-4 h-4" aria-hidden="true" />
            <span>Configure Settings</span>
          </Link>
          <Link
            to="/my-list"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-100 text-slate-800 font-medium hover:bg-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Bookmark className="w-4 h-4" aria-hidden="true" />
            <span>View My List</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
