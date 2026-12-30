// Clubs affiches sur la carte interactive (pages Clubs et Regions) — SAISON 2027.
// Noms, regions et terrains : calendrier officiel MPL 2027 V4 (src/data/mpl2027.ts).
// Coordonnees : reperes publies repris de la carte 2026 (memes sites) ;
// Rêve Padel Club : lien Google Maps fourni le 07/11/2026 (Petit Raffray).
// Coordonnees en degres decimaux : latitude (negative, hemisphere sud) puis longitude.

import { MPL_CLUBS } from '@/data/mpl2027';

export type ClubMapRegion = 'NORD' | 'OUEST' | 'CENTRE' | 'EST';

export interface ClubMapEntry {
  id: number;
  name: string;
  region: ClubMapRegion;
  courts: number;
  lat: number;
  lng: number;
  /** Lien Google Maps fourni ; a defaut, un lien est construit depuis les coordonnees. */
  mapsUrl?: string;
  /** Precision affichee dans la fiche du club. */
  note?: string;
  /** Identifiant du club dans le calendrier 2027 (lien « calendrier du club »). */
  slug?: string;
  /** Nombre d'epreuves 2027 du club. */
  events?: number;
}

export const CLUB_MAP_REGIONS: Record<ClubMapRegion, { label: string; color: string; letter: string }> = {
  NORD:   { label: 'Nord',   color: '#3b82f6', letter: 'N' },
  OUEST:  { label: 'Ouest',  color: '#10b981', letter: 'O' },
  CENTRE: { label: 'Centre', color: '#8b5cf6', letter: 'C' },
  EST:    { label: 'Est',    color: '#f59e0b', letter: 'E' },
};

export const CLUB_MAP_REGION_ORDER: ClubMapRegion[] = ['NORD', 'OUEST', 'CENTRE', 'EST'];

// Position de chaque club 2027 (cle = nom officiel 2027)
const POSITIONS: Record<string, Pick<ClubMapEntry, 'lat' | 'lng' | 'mapsUrl' | 'note'>> = {
  'Caña Beau Plan':             { lat: -20.094933813, lng: 57.586667170 },
  'Urban Sport Grand Baie':     { lat: -20.0114278,   lng: 57.5984873 },
  'Urban Sport Black River':    { lat: -20.3644304,   lng: 57.382951, mapsUrl: 'https://maps.app.goo.gl/aZcirRnnTLJaACgS9' },
  'SPARC Cascavelle':           { lat: -20.277105349, lng: 57.396219004 },
  'RM Club Tamarin':            { lat: -20.331221151, lng: 57.382628011 },
  'Hennessy Park Hotel':         { lat: -20.242655243, lng: 57.489691475 },
  'RM Club Grand Baie':         { lat: -20.0568375,   lng: 57.614078125, note: 'Site de Forbach' },
  'Labourdonnais Sports Club':  { lat: -20.069947515, lng: 57.614905719 },
  'Port Chambly': { lat: -20.111056098, lng: 57.523839523 },
  'Oxygen Azuri':               { lat: -20.099010843, lng: 57.708325025 },
  'Isla Padel Grand Baie':      { lat: -20.021944964, lng: 57.577814573 },
  'Terres Brunes Tamarin':      { lat: -20.344728,    lng: 57.388136 },
  'Mont Choisy':                { lat: -20.027244078, lng: 57.560090823 },
  'Oxygen Dodo Club Curepipe':  { lat: -20.32839,     lng: 57.5101135, mapsUrl: 'https://maps.app.goo.gl/CE3VmzfT5uuoUN4d6', note: 'Emplacement fourni : Dodo Club, Curepipe' },
  'Club House Black River':     { lat: -20.3691879,   lng: 57.3791872 },
  'Energia Pte aux Canonniers': { lat: -20.002631350, lng: 57.554626855 },
  'Moka Rangers':               { lat: -20.228209421, lng: 57.520214030 },
  'Rêve Padel Club':            { lat: -20.0099296,   lng: 57.6175575, mapsUrl: 'https://maps.app.goo.gl/to9JEzaLNLfdEjhTA', note: 'Petit Raffray' },
};

export const CLUBS_MAP: ClubMapEntry[] = MPL_CLUBS
  .filter(club => POSITIONS[club.name])
  .map((club, i) => ({
    id: i + 1,
    name: club.name,
    region: club.region.toUpperCase() as ClubMapRegion,
    courts: club.courts,
    slug: club.slug,
    events: club.total_events,
    ...POSITIONS[club.name],
  }));

if (import.meta.env.DEV && CLUBS_MAP.length !== MPL_CLUBS.length) {
  console.warn('[clubsMap] clubs sans position :', MPL_CLUBS.filter(c => !POSITIONS[c.name]).map(c => c.name));
}

export function clubMapsUrl(club: ClubMapEntry): string {
  return club.mapsUrl ?? `https://www.google.com/maps/search/?api=1&query=${club.lat},${club.lng}`;
}
