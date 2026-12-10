import { create } from 'zustand'
import { dispatch } from './orchestrator'
import type { Event, State } from './model'
import { initialState, restore, save, type StoragePort } from './services/storage'
export function createOperationsStore(storage: StoragePort) {
  const {state,warning} = restore(storage)
  return create<{
    state: State; warning?: string; error?: string; send: (e:Event)=>boolean; reset:()=>void;
  }>((set,get)=>{
    const commit = (next:State) => {
      let warning: string | undefined
      try { save(storage,next) }
      catch { warning = 'Browser storage is unavailable. Changes will last for this session.' }
      set({state:next,warning,error:undefined})
    }
    return {
      state,warning,
      send(event) {
        try { commit(dispatch(get().state,event)); return true }
        catch (error) { set({error:error instanceof Error?error.message:'Operation failed.'}); return false }
      },
      reset() { commit(initialState()) },
    }
  })
}
export const useOperations = createOperationsStore({
  getItem: key => window.localStorage.getItem(key),
  setItem: (key,value) => window.localStorage.setItem(key,value),
})
