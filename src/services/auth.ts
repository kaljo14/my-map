import { computed, ref } from 'vue'

export const isLoaded = ref(false)
export const isAuthenticated = ref(false)
export const userProfile = ref<{
  id?: string
  username: string
  email: string
  firstName: string
  lastName: string
} | null>(null)

export const accountId = computed(() => userProfile.value?.id || userProfile.value?.email || userProfile.value?.username || '')

// Called by App.vue via useAuth() watch — keeps refs in sync with Clerk state
export function syncAuthState(signedIn: boolean, user: any, loaded: boolean) {
  isLoaded.value = loaded
  isAuthenticated.value = signedIn
  if (user) {
    userProfile.value = {
      id: user.id,
      username: user.username ?? user.fullName ?? '',
      email: user.primaryEmailAddress?.emailAddress ?? '',
      firstName: user.firstName ?? '',
      lastName: user.lastName ?? '',
    }
  } else {
    userProfile.value = null
  }
}

export function login() {
  window.location.href = '/sign-in'
}

export function logout() {
  window.Clerk?.signOut()
}

export async function getToken(): Promise<string | null> {
  return (await window.Clerk?.session?.getToken()) ?? null
}

export default { isLoaded, isAuthenticated, userProfile, syncAuthState, login, logout, getToken }
