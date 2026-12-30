// Regle 2027 : M1000, M1500 et Juniors s'inscrivent via l'application Padel League.
// Toutes les autres categories passent par les clubs.
const APP_CATEGORIES = ['M1000', 'M1500', 'JUNIOR', 'U11', 'U13', 'U15'];

export function isAppRegistration(category: string): boolean {
  return APP_CATEGORIES.includes(category.toUpperCase());
}

// Liens vers l'application mobile Padel League
const APP_STORE_URL   = 'https://apps.apple.com/us/app/padel-league-mauritius/id6453941908';
const PLAY_STORE_URL  = 'https://play.google.com/store/apps/details?id=com.smartappmu.padelleague';

/** Détecte si l'appareil est iOS ou Android et retourne le bon lien store */
export function getAppStoreUrl(): string {
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua)) return APP_STORE_URL;
  if (/Android/.test(ua)) return PLAY_STORE_URL;
  // Desktop : ouvre le Play Store (ou une page intermédiaire selon préférence)
  return PLAY_STORE_URL;
}
