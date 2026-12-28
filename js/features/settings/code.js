// Codes secrets des liens avec l'iPhone (Siri, widget) : le code reste sur l'appareil, seule son empreinte est enregistrée.
export const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
