import { ref } from 'vue'
export const useAuth = () => ({ isSignedIn: ref(false), isLoaded: ref(true) })
export const UserButton = () => null
