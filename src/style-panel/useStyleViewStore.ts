import { create } from 'zustand'

export type StyleView = 'tokens' | 'css'

type StyleViewStore = {
  view: StyleView
  _setView: (v: StyleView) => void
  requestView: ((v: StyleView) => void) | null
  _setRequestView: (handler: ((v: StyleView) => void) | null) => void
}

export const useStyleViewStore = create<StyleViewStore>((set) => ({
  view: 'tokens',
  _setView: (view) => set({ view }),
  requestView: null,
  _setRequestView: (requestView) => set({ requestView }),
}))
