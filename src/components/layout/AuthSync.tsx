import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../../services/firebase';
import { useAppStore } from '../../store/useAppStore';
import type { SavedMovie, UserPreferences, ApiKeys } from '../../types/models';
import { Button } from '../common/Button';
import { AlertCircle } from 'lucide-react';

export const AuthSync = () => {
  const {
    user,
    setUser,
    setAuthLoading,
    myList,
    setMyList,
    preferences,
    setPreferences,
    apiKeys,
    setApiKeys,
  } = useAppStore();

  const isInitialLoad = useRef(true);
  const syncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [conflict, setConflict] = useState<{
    local: ApiKeys;
    remote: ApiKeys;
  } | null>(null);

  // Auth State Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        setUser({
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName,
          photoURL: firebaseUser.photoURL,
        });
      } else {
        isInitialLoad.current = true;
        setUser(null);
        setConflict(null);
      }
      setAuthLoading(false);
    });

    return () => unsubscribe();
  }, [setUser, setAuthLoading]);

  // Initial Data Load
  useEffect(() => {
    if (!user) return;

    const loadUserData = async () => {
      const userDocRef = doc(db, 'users', user.uid);
      const keysDocRef = doc(db, 'users', user.uid, 'private', 'keys');

      try {
        const [userDoc, keysDoc] = await Promise.all([
          getDoc(userDocRef),
          getDoc(keysDocRef),
        ]);

        let remoteMyList: SavedMovie[] = [];
        let remotePrefs: Partial<UserPreferences> = {};
        let remoteKeys: ApiKeys = { tmdb: '', omdb: '', justWatch: '' };

        if (userDoc.exists()) {
          const data = userDoc.data();
          remoteMyList = (data.myList as SavedMovie[]) || [];
          remotePrefs = (data.preferences as UserPreferences) || {};
        }

        if (keysDoc.exists()) {
          remoteKeys = keysDoc.data() as ApiKeys;
        }

        // --- MERGE LOGIC ---

        // 1. Merge My List (append local to remote, no duplicates)
        const mergedList = [...remoteMyList];
        myList.forEach((localMovie) => {
          if (!mergedList.some((m) => m.id === localMovie.id)) {
            mergedList.unshift(localMovie);
          }
        });
        setMyList(mergedList);

        // 2. Preferences (Local preferred if it's not default, otherwise remote)
        // For simplicity, we'll merge them preferring remote for now as it's the cloud account,
        // but if local was modified we might want it. Let's just use remote for prefs
        // unless they are empty.
        if (Object.keys(remotePrefs).length > 0) {
          setPreferences({ ...preferences, ...remotePrefs });
        }

        // 3. API Keys (Conflict detection)
        const hasLocalKeys = Object.values(apiKeys).some((k) => k.length > 0);
        const hasRemoteKeys = Object.values(remoteKeys).some((k) => k.length > 0);
        const keysDiffer = JSON.stringify(apiKeys) !== JSON.stringify(remoteKeys);

        if (hasLocalKeys && hasRemoteKeys && keysDiffer) {
          setConflict({ local: { ...apiKeys }, remote: { ...remoteKeys } });
        } else if (hasRemoteKeys && !hasLocalKeys) {
          setApiKeys(remoteKeys);
        } else if (hasLocalKeys && !hasRemoteKeys) {
          // Keep local, it will be synced to cloud in the other effect
        }

        // If user document didn't exist at all, create it with current state
        if (!userDoc.exists()) {
          await setDoc(userDocRef, {
            myList: mergedList,
            preferences,
            updatedAt: new Date().toISOString(),
          });
        }

        if (!keysDoc.exists() && hasLocalKeys) {
          await setDoc(keysDocRef, apiKeys);
        }

        // Safety check: if user signed out while we were fetching, don't set isInitialLoad to false
        if (auth.currentUser?.uid !== user.uid) return;

        isInitialLoad.current = false;
      } catch (error) {
        console.error('Error loading user data from Firestore:', error);
      }
    };

    loadUserData();
  }, [user]);

  // Sync Local changes to Firestore (Debounced)
  useEffect(() => {
    if (!user || isInitialLoad.current || conflict) return;

    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
    }

    syncTimeoutRef.current = setTimeout(async () => {
      const userDocRef = doc(db, 'users', user.uid);
      const keysDocRef = doc(db, 'users', user.uid, 'private', 'keys');
      try {
        // Firestore does not accept 'undefined' fields. 
        // We strip them by JSON serialising/deserialising.
        const cleanMyList = JSON.parse(JSON.stringify(myList));
        const cleanPrefs = JSON.parse(JSON.stringify(preferences));
        const cleanKeys = JSON.parse(JSON.stringify(apiKeys));

        await Promise.all([
          setDoc(
            userDocRef,
            {
              myList: cleanMyList,
              preferences: cleanPrefs,
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          ),
          setDoc(keysDocRef, cleanKeys, { merge: true }),
        ]);
      } catch (error) {
        console.error('Error syncing to Firestore:', error);
      }
    }, 2000);

    return () => {
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    };
  }, [user, myList, preferences, apiKeys, conflict]);

  const resolveConflict = (type: 'local' | 'remote') => {
    if (!conflict) return;
    if (type === 'remote') {
      setApiKeys(conflict.remote);
    }
    setConflict(null);
    // The sync effect will now run and update cloud if local was chosen,
    // or update local if remote was chosen.
  };

  if (conflict) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
        <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 p-6 max-w-md w-full animate-in fade-in zoom-in duration-200">
          <div className="flex items-center gap-3 mb-4 text-amber-600">
            <AlertCircle className="w-6 h-6" />
            <h2 className="text-xl font-bold dark:text-white">API Key Conflict</h2>
          </div>
          <p className="text-slate-600 dark:text-slate-400 mb-6 text-sm leading-relaxed">
            We found different API keys stored in your cloud account than what you have entered locally. 
            Which ones would you like to keep?
          </p>
          
          <div className="grid grid-cols-2 gap-4 mb-6">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500 block mb-1">Local Keys</span>
              <div className="text-xs space-y-1 dark:text-slate-300">
                <p>TMDB: {conflict.local.tmdb ? '••••' : 'None'}</p>
                <p>OMDb: {conflict.local.omdb ? '••••' : 'None'}</p>
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500 block mb-1">Cloud Keys</span>
              <div className="text-xs space-y-1 dark:text-slate-300">
                <p>TMDB: {conflict.remote.tmdb ? '••••' : 'None'}</p>
                <p>OMDb: {conflict.remote.omdb ? '••••' : 'None'}</p>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Button 
              variant="primary" 
              className="w-full"
              onClick={() => resolveConflict('local')}
            >
              Keep Local Keys (Update Cloud)
            </Button>
            <Button 
              variant="outline" 
              className="w-full"
              onClick={() => resolveConflict('remote')}
            >
              Keep Cloud Keys (Update Local)
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
