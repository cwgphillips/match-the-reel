import { Link } from 'react-router-dom';
import { Film } from 'lucide-react';

export default function Navbar() {
  return (
    <nav className="bg-slate-900 text-white p-4">
      <div className="container mx-auto flex items-center justify-between">
        <Link to="/" className="flex items-center space-x-2 text-xl font-bold">
          <Film className="w-6 h-6" />
          <span>lets-watch</span>
        </Link>
        <div className="flex space-x-4">
          <Link to="/" className="hover:text-blue-400">Home</Link>
          <Link to="/discover" className="hover:text-blue-400">Discover</Link>
          <Link to="/my-list" className="hover:text-blue-400">My List</Link>
          <Link to="/settings" className="hover:text-blue-400">Settings</Link>
        </div>
      </div>
    </nav>
  );
}
