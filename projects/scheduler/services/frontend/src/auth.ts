import NextAuth, { customFetch } from "next-auth";
import { getToken, type JWT } from "next-auth/jwt";
import Keycloak from "next-auth/providers/keycloak";

declare module "next-auth/jwt" {
  interface JWT {
    accessToken?: string;
    refreshToken?: string;
    /** When the access token expires, in seconds since 1970. */
    expiresAt?: number;
  }
}

const secure = process.env.AUTH_URL?.startsWith("https:") ?? false;

/** Browsers and this server can need another address for Keycloak, such as in Docker. */
const keycloakFetch: typeof fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const internal = process.env.KEYCLOAK_INTERNAL_URL;
  if (
    internal &&
    url.origin === new URL(process.env.AUTH_KEYCLOAK_ISSUER!).origin
  )
    return fetch(new URL(url.pathname + url.search, internal), init);
  return fetch(input, init);
};

/** Calls one of Keycloak's own endpoints as this website. */
const keycloak = (endpoint: "token" | "logout", body: Record<string, string>) =>
  keycloakFetch(
    `${process.env.AUTH_KEYCLOAK_ISSUER}/protocol/openid-connect/${endpoint}`,
    {
      method: "POST",
      body: new URLSearchParams({
        client_id: process.env.AUTH_KEYCLOAK_ID!,
        client_secret: process.env.AUTH_KEYCLOAK_SECRET!,
        ...body,
      }),
      signal: AbortSignal.timeout(5000),
    },
  );

const now = () => Math.floor(Date.now() / 1000);

/** The access token lasts minutes. Without a new one the session ends. */
async function renew(token: JWT): Promise<JWT | null> {
  if (!token.refreshToken) return null;
  const response = await keycloak("token", {
    grant_type: "refresh_token",
    refresh_token: token.refreshToken,
  });
  if (response.status >= 500) throw new Error("Keycloak is unavailable");
  if (!response.ok) return null;
  const renewed = await response.json();
  return {
    ...token,
    accessToken: renewed.access_token,
    refreshToken: renewed.refresh_token ?? token.refreshToken,
    expiresAt: now() + renewed.expires_in,
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Keycloak({ [customFetch]: keycloakFetch })],
  pages: { signIn: "/admin/login", error: "/admin/login" },
  useSecureCookies: secure,
  callbacks: {
    // The tokens stay in the encrypted cookie. Never copy them to the session: browsers can read that.
    jwt({ token, account }) {
      if (account)
        return {
          ...token,
          accessToken: account.access_token,
          refreshToken: account.refresh_token,
          expiresAt: account.expires_at,
        };
      const expired = (token.expiresAt ?? 0) < now() + 30;
      return expired ? renew(token) : token;
    },
  },
  events: {
    // Otherwise the next sign-in would not ask for a password.
    async signOut(message) {
      if ("token" in message && message.token?.refreshToken)
        await keycloak("logout", { refresh_token: message.token.refreshToken });
    },
  },
});

/** The signed-in user's access token for the API. src/proxy.ts keeps it valid. */
export async function accessToken(cookie: string) {
  const token = await getToken({
    req: { headers: { cookie } },
    secret: process.env.AUTH_SECRET,
    secureCookie: secure,
  });
  return token?.accessToken;
}
