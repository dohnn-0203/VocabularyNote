import type { Connect } from 'vite'
export function localLogin(root: string): Connect.NextHandleFunction
export function publicSettings(raw: string): { region: string, apiId: string, emailClient: string, googleClient: string }
