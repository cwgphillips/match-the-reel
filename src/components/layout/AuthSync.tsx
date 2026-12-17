import { useEffect, useRef } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../../services/firebase';
import { useAppStore } from '../../store/useAppStore';
import type { SavedMovie, UserPreferences } from '../../types/models';

export const AuthSync = () => {
  const { 
    user, 
    setUser, 
    setAuthLoading, 
    myList, 
    setMyList, 
    preferences, 
    setPreferences 
  } = useAppStore();
  
  const isInitialLoad = useRef(true);
  const syncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
        setUser(null);
      }
      setAuthLoading(false);
    });

    return () => unsubscribe();
  }, [setUser, setAuthLoading]);

  // Initial Data Load & Firestore Subscription
  useEffect(() => {
    if (!user) return;

    let unsubscribeFirestore: (() => void) | undefined;

    const loadUserData = async () => {
      const userDocRef = doc(db, 'users', user.uid);
      
      try {
        const userDoc = await getDoc(userDocRef);
        
        if (userDoc.exists()) {
          const data = userDoc.data();
          
          // Merge strategy: Local data is usually more recent if they just logged in, 
          // but for now we'll trust the remote data if it exists.
          if (data.myList) setMyList(data.myList as SavedMovie[]);
          if (data.preferences) setPreferences(data.preferences as UserPreferences);
        } else {
          // New user, initialize their doc with current local state
          await setDoc(userDocRef, {
            myList,
            preferences,
            updatedAt: new Date().toISOString()
          });
        }

        // Subscribe to remote changes (optional, but good for multi-device sync)
        unsubscribeFirestore = onSnapshot(userDocRef, (doc) => {
          if (doc.exists() && !isInitialLoad.current) {
            const data = doc.data();
            // Only update if remote is newer? For simplicity, just update.
            // In a real app we'd have timestamps.
          }
        });
        
        isInitialLoad.current = false;
      } catch (error) {
        console.error('Error loading user data from Firestore:', error);
      }
    };

    loadUserData();

    return () => {
      if (unsubscribeFirestore) unsubscribeFirestore();
    };
  }, [user]); // Only run when user logs in

  // Sync Local changes to Firestore (Debounced)
  useEffect(() => {
    if (!user || isInitialLoad.current) return;

    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
    }

    syncTimeoutRef.current = setTimeout(async () => {
      const userDocRef = doc(db, 'users', user.uid);
      try {
        await setDoc(userDocRef, {
          myList,
          preferences,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch (error) {
        console.error('Error syncing to Firestore:', error);
      }
    }, 2000); // 2 second debounce

    return () => {
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    };
  }, [user, myList, preferences]);

  return null; // This component doesn't render anything
};
