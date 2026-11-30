// Configuration publique de l'appli. Ces valeurs ne sont PAS secrètes :
// la clé "anon" de Supabase est faite pour être dans le navigateur (la sécurité
// est assurée par les règles RLS de la base), et la clé VAPID publique aussi.
// Laisser SUPABASE_URL vide fait tourner l'appli uniquement sur l'appareil.
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';
export const VAPID_PUBLIC_KEY = 'BJ1c035shRVUHy-g90LCRV09DL_OgRxBRcrL_5Q2VIAKXBRmudhOM016QKz3DiucSsvGg3lzPqKawtlzjATEsBI';
