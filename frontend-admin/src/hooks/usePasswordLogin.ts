import { getAuthPolicy } from "@/api/passkey"
import useSWR from "swr"

/**
 * Whether the account password is in use. The backend locks it as soon as the first Passkey is
 * bound; until then it is the only way in, and sensitive changes must be confirmed with it.
 */
export function usePasswordLogin() {
    const { data, mutate } = useSWR("/api/v1/auth/policy", getAuthPolicy)
    return { passwordLogin: data?.password_login_enabled ?? false, refreshPolicy: mutate }
}
