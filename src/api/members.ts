import { apiRequest, jsonRequest } from './client'

export type Account = {
  id: string; email: string; username?: string | null; organization?: string | null; detail?: string | null; profile_url?: string | null
}

export const getMe = () => apiRequest<Account>('/members/me')
export const updateMe = (id: string, body: FormData) => apiRequest<Account>('/members/' + encodeURIComponent(id), { method: 'PATCH', body })
export const findMemberByEmail = (email: string) => apiRequest<Account>('/members/search?' + new URLSearchParams({ email }))
export const requestSignupCode = (email: string) => apiRequest('/members/signup/verify/request', jsonRequest('POST', { email }))
export const verifySignupCode = (email: string, code: string) => apiRequest('/members/signup/verify/confirm', jsonRequest('POST', { email, code }))
export const register = (body: FormData) => apiRequest<Account>('/members/signup', { method: 'POST', body })
export const requestPasswordReset = (email: string) =>
  apiRequest<null>('/members/password/reset/request', jsonRequest('POST', { email }))
export const confirmPasswordReset = (email: string, code: string, newPassword: string) =>
  apiRequest<null>('/members/password/reset/confirm', jsonRequest('POST', { email, code, new_password: newPassword }))
