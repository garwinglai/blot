"use client";

import { createContext, useContext, useRef, useCallback } from "react";

const HomeNavContext = createContext(null);

export function HomeNavProvider({ children }) {
  const fnRef = useRef(null);
  const goToNewConversation = useCallback(() => fnRef.current?.(), []);
  const register = useCallback((fn) => { fnRef.current = fn; }, []);
  return (
    <HomeNavContext.Provider value={{ goToNewConversation, register }}>
      {children}
    </HomeNavContext.Provider>
  );
}

export function useHomeNav() {
  return useContext(HomeNavContext);
}
