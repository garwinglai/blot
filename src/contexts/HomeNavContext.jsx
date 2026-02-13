"use client";

import { createContext, useContext, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";

const HomeNavContext = createContext(null);

export function HomeNavProvider({ children }) {
  const router = useRouter();
  const resetRef = useRef(null);

  const goHome = useCallback(() => {
    resetRef.current?.();
    router.replace("/home");
  }, [router]);

  const register = useCallback((fn) => {
    resetRef.current = fn;
    return () => { resetRef.current = null; };
  }, []);

  return (
    <HomeNavContext.Provider value={{ goHome, register }}>
      {children}
    </HomeNavContext.Provider>
  );
}

export function useHomeNav() {
  return useContext(HomeNavContext) || {};
}
