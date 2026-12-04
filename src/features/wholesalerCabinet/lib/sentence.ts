/** Rad sababi matni gap bilan tugasin: «… taqiqlangan.» */
export const sentence = (text: string) => (/[.!?…]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);
