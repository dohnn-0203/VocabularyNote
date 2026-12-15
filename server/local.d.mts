import type { Connect } from 'vite'
export function localMembers(root: string): { middleware: Connect.NextHandleFunction, close: () => void }
