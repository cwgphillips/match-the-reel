import { Link } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';

export default function MyList() {
  const myList = useAppStore((state) => state.myList);

  return (
    <section className="max-w-4xl mx-auto py-6 space-y-4">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
        <h1 className="text-3xl font-bold text-slate-900 mb-2">My List</h1>
        {myList.length === 0 ? (
          <div className="space-y-4">
            <p className="text-slate-600">
              You have not saved any films yet. Explore films on the Discover
              page to build your watchlist.
            </p>
            <Link
              to="/discover"
              className="inline-flex items-center px-4 py-2 rounded-md bg-blue-600 text-white font-medium hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              Browse Discover
            </Link>
          </div>
        ) : (
          <p className="text-slate-600">
            Saved films: {myList.length}
          </p>
        )}
      </div>
    </section>
  );
}