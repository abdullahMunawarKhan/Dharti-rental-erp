import { createContext, useContext } from 'react';

// { lang, t, data, reload, toast, openBooking(prefill?), openField(field?) }
export const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);
