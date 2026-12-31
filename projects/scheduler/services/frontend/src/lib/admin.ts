import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { lang } from "next/root-params";
import { cache } from "react";
import {
  Configuration,
  ResponseError,
  TenantsApi,
  UsersApi,
} from "@/api/generated";
import { accessToken } from "@/auth";
import { API_URL } from "./api";
import type { Language } from "./languages";

/** The signed-in user and the companies they may manage. Asks the API once per request. */
export const getAdmin = cache(async () => {
  const token = await accessToken((await cookies()).toString());
  if (!token) return toLogin();
  const api = new Configuration({ basePath: API_URL, accessToken: token });
  try {
    const [user, companies] = await Promise.all([
      new UsersApi(api).me(),
      // shortcut: the first 100. Platform admins see every company, so add a search when there are more.
      new TenantsApi(api).listTenants({ size: 100 }),
    ]);
    return {
      api,
      email: user.email ?? "",
      companies: companies.items.map(({ id, name }) => ({ id, name })),
    };
  } catch (error) {
    if (error instanceof ResponseError && error.response.status === 401)
      return toLogin();
    throw error;
  }
});

/** Like getAdmin, for the pages of one company. Every one of them must call this. */
export async function getCompanyAdmin(tenantId: string) {
  const admin = await getAdmin();
  const company = admin.companies.find(({ id }) => id === tenantId);
  if (!company) notFound();
  return { ...admin, company };
}

async function toLogin(): Promise<never> {
  redirect(`/${(await lang()) as Language}/admin/login`);
}
