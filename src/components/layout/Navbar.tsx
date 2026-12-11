import { NavLink, Link } from 'react-router-dom';
import { Film } from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Home', end: true },
  { to: '/discover', label: 'Discover', end: false },
  { to: '/my-list', label: 'My List', end: false },
  { to: '/settings', label: 'Settings', end: false },
] as const;

export default function Navbar() {
  return (
    <header className="bg-slate-900 text-white shadow-sm">
      <nav
        aria-label="Primary navigation"
        className="container mx-auto flex flex-wrap items-center justify-between gap-4 p-4"
      >
        <Link
          to="/"
          className="flex items-center space-x-2 text-xl font-bold tracking-tight hover:text-blue-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded"
        >
          <Film className="w-6 h-6 text-blue-400" aria-hidden="true" />
          <span>lets-watch</span>
        </Link>
        <div className="flex flex-wrap items-center gap-2 sm:gap-4">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `px-3 py-1.5 rounded-md text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                  isActive
                    ? 'bg-slate-800 text-blue-400'
                    : 'text-slate-200 hover:text-blue-400 hover:bg-slate-800/60'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </header>
  );
}