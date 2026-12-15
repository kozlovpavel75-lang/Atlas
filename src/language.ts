import { createContext, useContext } from 'react'
export const Language = createContext<'uk' | 'en'>('uk')
export const useText = () => {
  const language = useContext(Language)
  return (uk: string, en: string) => language === 'uk' ? uk : en
}
