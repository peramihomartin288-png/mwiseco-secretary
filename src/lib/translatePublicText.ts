import { supabase } from './supabase'

export type TranslationLanguage = 'sw' | 'en'

/**
 * Translate public-facing school content through the protected Supabase Edge Function.
 * Returns a translated string or throws a readable error.
 */
export async function translatePublicText(
  text: string,
  source: TranslationLanguage,
  target: TranslationLanguage,
): Promise<string> {
  const value = text.trim()
  if (!value) return ''
  if (source === target) return value
  if (value.length > 5000) throw new Error('Maandishi yanazidi herufi 5000.')

  const { data, error } = await supabase.functions.invoke('translate-public-content', {
    body: { text: value, source, target },
  })

  if (error) throw new Error(error.message || 'Tafsiri imeshindwa.')
  if (typeof data?.translatedText !== 'string' || !data.translatedText.trim()) {
    throw new Error('Huduma ya tafsiri haikurudisha maandishi.')
  }
  return data.translatedText.trim()
}
