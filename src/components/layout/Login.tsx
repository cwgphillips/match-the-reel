import { useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { LogIn, LogOut, User as UserIcon, Loader2 } from 'lucide-react';
import { auth, db, googleProvider, microsoftProvider } from '../../services/firebase';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../common/Button';

export const Login = () => {
  const {
    user,
    isAuthLoading,
    myList,
    preferences,
    apiKeys,
    clearApiKeys,
    setMyList,
    resetPreferences,
    resetDiscoverState,
  } = useAppStore();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (provider: 'google' | 'microsoft') => {
    setError(null);
    try {
      const authProvider = provider === 'google' ? googleProvider : microsoftProvider;
      await signInWithPopup(auth, authProvider);
      setIsDropdownOpen(false);
    } catch (err: any) {
      console.error('Login error:', err);
      setError(err.message || 'Failed to sign in');
    }
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    setError(null);
    try {
      // Force a final sync before logging out to ensure debounced changes aren't lost.
      // We use a timeout to ensure a slow network doesn't hang the logout forever.
      if (user) {
        try {
          // Firestore does not accept 'undefined' fields. 
          // We strip them by JSON serialising/deserialising.
          const cleanMyList = JSON.parse(JSON.stringify(myList));
          const cleanPrefs = JSON.parse(JSON.stringify(preferences));
          const cleanKeys = JSON.parse(JSON.stringify(apiKeys));

          const syncPromise = Promise.all([
            setDoc(
              doc(db, 'users', user.uid),
              {
                myList: cleanMyList,
                preferences: cleanPrefs,
                updatedAt: new Date().toISOString(),
              },
              { merge: true }
            ),
            setDoc(doc(db, 'users', user.uid, 'private', 'keys'), cleanKeys, {
              merge: true,
            }),
          ]);

          const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Sync timeout')), 3000)
          );

          await Promise.race([syncPromise, timeoutPromise]);
        } catch (syncErr) {
          console.error('Final sync skipped or failed before logout:', syncErr);
        }
      }

      await signOut(auth);
      // Clear local state
      clearApiKeys();
      setMyList([]);
      resetPreferences();
      resetDiscoverState();
      setIsDropdownOpen(false);
    } catch (err: any) {
      console.error('Logout error:', err);
      setError(err.message || 'Failed to sign out');
    } finally {
      setIsLoggingOut(false);
    }
  };

  if (isAuthLoading) {
    return (
      <div className="flex items-center justify-center p-2">
        <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
      </div>
    );
  }

  if (user) {
    return (
      <div className="relative">
        <button
          onClick={() => setIsDropdownOpen(!isDropdownOpen)}
          className="flex items-center gap-2 p-1 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          title={user.displayName || 'User profile'}
        >
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'User'}
              className="w-8 h-8 rounded-full border border-gray-200 dark:border-gray-700"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900 flex items-center justify-center text-blue-600 dark:text-blue-300">
              <UserIcon className="w-5 h-5" />
            </div>
          )}
        </button>

        {isDropdownOpen && (
          <>
            <div
              className="fixed inset-0 z-10"
              onClick={() => setIsDropdownOpen(false)}
            />
            <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-gray-900 rounded-lg shadow-lg border border-gray-200 dark:border-gray-800 py-1 z-20">
              <div className="px-4 py-2 border-b border-gray-100 dark:border-gray-800">
                <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                  {user.displayName}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                  {user.email}
                </p>
              </div>
              <button
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="w-full flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoggingOut ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogOut className="w-4 h-4" />
                )}
                {isLoggingOut ? 'Signing out...' : 'Sign out'}
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="relative">
      <Button
        variant="outline"
        size="sm"
        className="flex items-center gap-2"
        onClick={() => setIsDropdownOpen(!isDropdownOpen)}
      >
        <LogIn className="w-4 h-4" />
        Sign In
      </Button>

      {isDropdownOpen && (
        <>
          <div
            className="fixed inset-0 z-10"
            onClick={() => setIsDropdownOpen(false)}
          />
          <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-gray-900 rounded-lg shadow-lg border border-gray-200 dark:border-gray-800 p-4 z-20">
            <h3 className="text-sm font-semibold mb-3 dark:text-gray-100">Sign in to sync your data</h3>
            <div className="space-y-2">
              <button
                onClick={() => handleLogin('google')}
                className="w-full flex items-center justify-center gap-3 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-sm font-medium text-gray-700 dark:text-gray-200 transition-colors"
              >
                <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="w-5 h-5" alt="" />
                Sign in with Google
              </button>
              <button
                onClick={() => handleLogin('microsoft')}
                className="w-full flex items-center justify-center gap-3 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-sm font-medium text-gray-700 dark:text-gray-200 transition-colors"
              >
                <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/microsoft.svg" className="w-5 h-5" alt="" />
                Sign in with Microsoft
              </button>
            </div>
            {error && (
              <p className="mt-3 text-xs text-red-500">{error}</p>
            )}
            <p className="mt-3 text-[10px] text-gray-400 leading-tight">
              Sign in to save your "My List", preferences, and API keys securely to the cloud.
            </p>
          </div>
        </>
      )}
    </div>
  );
};
