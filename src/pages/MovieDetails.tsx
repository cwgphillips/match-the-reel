import { Link, useParams } from 'react-router-dom';

export default function MovieDetails() {
  const { id } = useParams<{ id: string }>();

  return (
    <section className="max-w-4xl mx-auto py-6 space-y-4">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
        <h1 className="text-3xl font-bold text-slate-900 mb-2">
          Movie Details
        </h1>
        <p className="text-slate-600 mb-4">
          {id
            ? `Viewing film identifier: ${id}`
            : 'No film identifier was provided.'}
        </p>
        <Link
          to="/discover"
          className="text-blue-600 hover:underline font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
        >
          Back to Discover
        </Link>
      </div>
    </section>
  );
}