import { useEffect, useState } from 'react';
import { getHolidayPhase, msToNextPhase, type HolidayPhase } from '@/config/holidayHero2027';

/** Phase festive en cours ; change toute seule aux dates prévues, même page ouverte. */
export function useHolidayPhase(): HolidayPhase {
  const [phase, setPhase] = useState<HolidayPhase>(() => getHolidayPhase());

  useEffect(() => {
    let timer: number | undefined;
    const schedule = () => {
      setPhase(getHolidayPhase());
      const wait = msToNextPhase();
      // setTimeout est limité à environ 24 jours : on revérifie au moins une fois par jour.
      if (wait !== null) timer = window.setTimeout(schedule, Math.min(wait + 500, 86_400_000));
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, []);

  return phase;
}
